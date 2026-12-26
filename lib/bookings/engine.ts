import { endedUnpaid, FAMILY_CANCELLED, REPEAT_REASON } from './repeat'
import { refreshSiblingBookings } from './siblings'
import { joinQueue, leaveQueue, placeEntry } from '@/lib/waiting/engine'
import { quietly } from '@/lib/errors/quiet'
import { offerGroup } from '@/lib/waiting/rules'
import { withNamedLock } from '@/lib/db/named-lock'
/**
 * Six phases 1-B (2026-11-13): a family books a course from its account (server only).
 *
 * book()     checks the child, the course (age / opened / code), the way (live online / recorded / branch) and the group,
 *            takes the code, then by the confirm rule (lib/bookings/rules.ts resolveRule):
 *              AUTO  → place() at once: real Student (TN/YYYY/NNNN) the first time, code → approved discount, join the group
 *                      (full → waiting list) or the recorded course, first invoice; seat HELD until it is paid;
 *              STAFF → REVIEW until staff approve (decide()).
 * syncBookings() HOLD → CONFIRMED when the first invoice is paid; past the hold with nothing paid → EXPIRED
 *            (enrolment withdrawn, invoice cancelled, seat freed). Runs lazily (30 s) + in the daily job.
 * Every rule of the existing flows applies because they are called as they are (enrolment, invoices, discounts, waiting list).
 */

import { hash } from '@node-rs/argon2'
import { startAt } from '@/lib/tests/pair'
import { prisma } from '@/lib/prisma'
import { bookableGroupPlaces, partnerOnlyFor } from '@/lib/partners/join'
import { cairoToday } from '@/lib/dates/cairo'
import { publicCatalog, type PublicCourse } from '@/lib/site/courses-store'
import { packageOffers, subscribe, type PackageOffer } from '@/lib/family-packages/engine'
import { cyclePrice } from '@/lib/pricing/group-price'
import { forgetQuote, heldUntil, priceHoldDays, priceToBill } from './quote'
import { effectiveModes } from '@/lib/delivery/modes'
import { groupSeats, notifySeatFreed, waitForGroup, withSeatLock } from '@/lib/groups/capacity'
import { resolveBatchId } from '@/lib/batches/default-batch'
import { nextRegistrationNumber } from '@/lib/ids/sequence'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { createYearEnrollmentForStudent } from '@/lib/academic/enrollment'
import { notifyUsers } from '@/lib/notifications/events'
import { allowsCampus, loadPlaces } from '@/lib/places/server'
import { applyCodeToStudent, lookupCode, useCode } from '@/lib/site/codes-store'
import { normalizeCode, PROBLEM_TEXT } from '@/lib/site/codes'
import { coursesFor, familyOf, getAccountsSettings, type FamilyPerson } from '@/lib/accounts/engine'
import { canBook } from '@/lib/accounts/rules'
import { holdExpired, invoicePaid, OPEN_STATUSES, resolveRule, STATUS_TEXT, type BookInput, type BookingStatus, type CodeTarget } from './rules'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }

export class BookingError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

type Guardian = { id: string; userId: string; firstName: string; lastName: string; phoneNumber: string; city: string | null; partnerId?: string | null }

// ── what can be booked ───────────────────────────────────────────────────────

export async function courseLevels(c: PublicCourse) {
  const rows = await prisma.level.findMany({
    where: { subjectId: { in: c.courseIds }, isActive: true },
    select: { id: true, name: true, order: true, subjectId: true, pricingType: true, monthlyPrice: true, fullLevelPrice: true, allowedModes: true, subject: { select: { name: true, allowedModes: true, track: { select: { allowedModes: true } } } } },
  })
  return rows.sort((a, b) => c.courseIds.indexOf(a.subjectId) - c.courseIds.indexOf(b.subjectId) || a.order - b.order)
}

async function codeFor(raw: string | null | undefined, c: PublicCourse, phone: string, extra: Omit<CodeTarget, 'listing' | 'trackId' | 'courseIds'> = {}) {
  if (!raw?.trim()) return null
  const target: CodeTarget = { listing: c.slug, trackId: c.trackId, courseIds: c.courseIds, ...extra }
  return lookupCode(raw, c.slug, phone, target)
}

/**
 * S844 (owner 15/12): will this child get the siblings discount? Shown in the booking window before confirming (the invoice
 * still decides — lib/discounts/engine.ts computeForInvoice). A child already a student uses the same rule as the invoice;
 * a new child (not a student yet) is registered after the others, so «second and later» is true when a sibling is learning now.
 */
export async function siblingPreview(guardianId: string, studentId: string | null) {
  const type = await prisma.discountType.findFirst({ where: { kind: 'SIBLING', isActive: true, autoApply: true }, select: { name: true, valueType: true, value: true } })
  if (!type) return null
  const { getDiscountRules, siblingDiscountApplies } = await import('@/lib/discounts/engine')
  const rules = await getDiscountRules()
  let applies: boolean
  if (studentId) applies = await siblingDiscountApplies(prisma as never, studentId, rules.siblingAppliesTo)
  else applies = (await prisma.studentEnrollment.count({ where: { status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { status: 'ACTIVE' }, student: { isActive: true, guardians: { some: { id: guardianId } } } } })) > 0
  return applies ? { name: type.name, kind: type.valueType === 'PERCENT' ? ('PERCENT' as const) : ('AMOUNT' as const), value: Number(type.value) } : null
}

/** Everything a family needs to choose: the starting level, the online / branch groups with details, the recorded plans. */
export async function bookingOptions(guardian: Guardian, personKey: string, slug: string, rawCode?: string | null, linkGroupId?: string | null) {
  const person = (await familyOf(guardian.id)).find((p) => p.key === personKey)
  if (!person) throw new BookingError('NOT_FOUND', 'Not in your family · مش في عيلتك', 404)
  const { courses } = await coursesFor(guardian.id, person)
  const c = courses.find((x) => x.slug === slug) ?? (await publicCatalog({ slug }))[0]
  if (!c) throw new BookingError('NOT_FOUND', 'This course is not open for booking · الكورس ده مش متاح للحجز', 404)
  // 13/12: the owner closed the booking button of this course; a group's own link still works (staff sent it on purpose)
  if (c.control.button !== 'BOOK' && !linkGroupId) throw new BookingError('CLOSED', 'Booking for this course is closed right now · الحجز في الكورس ده مقفول دلوقتي', 409)
  const fit = 'fit' in c ? (c as { fit: Parameters<typeof canBook>[0] }).fit : 'TOO_YOUNG'
  // a code for chosen levels / groups is checked against this course's levels / groups (the group is chosen later)
  const peek = rawCode?.trim() ? await prisma.enrolmentCode.findUnique({ where: { code: normalizeCode(rawCode) }, select: { scope: true, scopeIds: true } }) : null
  const peekIds = Array.isArray(peek?.scopeIds) ? (peek!.scopeIds as unknown[]).map(String) : []
  const codeGroups = peek?.scope === 'GROUP'
    ? await prisma.classSection.findMany({ where: { id: { in: peekIds }, status: 'ACTIVE', isActive: true, level: { subjectId: { in: c.courseIds } } }, select: { id: true, levelId: true } })
    : []
  const codeLevel = peek?.scope === 'LEVEL' ? (await prisma.level.findFirst({ where: { id: { in: peekIds }, subjectId: { in: c.courseIds } }, select: { id: true } }))?.id ?? null : null
  const code = await codeFor(rawCode, c, guardian.phoneNumber, { groupId: codeGroups[0]?.id ?? null, levelId: codeLevel ?? codeGroups[0]?.levelId ?? null })
  if (code && !code.res.ok) throw new BookingError('BAD_CODE', `${PROBLEM_TEXT[code.res.problem!].en} · ${PROBLEM_TEXT[code.res.problem!].ar}`)
  if (fit === 'ENROLLED') throw new BookingError('ENROLLED', 'Already learning this course · بيتعلم الكورس ده بالفعل', 409)
  if (!canBook(fit) && !code?.row?.unlocks) throw new BookingError('NOT_SUITABLE', 'This course does not suit the age. Ask TechNova to open it · الكورس ده مش مناسب للسن. اطلب من TechNova تفتحه', 403)

  const levels = await courseLevels(c)
  // a group's booking link / QR: that group (and its level), even in a partner's place
  const linkGroup = linkGroupId ? await prisma.classSection.findFirst({ where: { id: linkGroupId, status: 'ACTIVE', isActive: true, kind: 'GROUP', levelId: { in: levels.map((l) => l.id) } }, select: { id: true, levelId: true, campusId: true } }) : null
  const level = levels.find((l) => l.id === (linkGroup?.levelId ?? codeGroups[0]?.levelId ?? codeLevel ?? code?.row?.startLevelId)) ?? levels[0]
  if (!level) throw new BookingError('NOT_FOUND', 'This course has no level yet · الكورس ده لسه مالوش مستوى', 404)
  const modes = effectiveModes({ level: level.allowedModes, course: level.subject?.allowedModes, track: level.subject?.track?.allowedModes }).modes

  const partnerOnly = await partnerOnlyFor(guardian.partnerId)
  const groups = await prisma.classSection.findMany({
    where: {
      levelId: level.id, status: 'ACTIVE', isActive: true, kind: 'GROUP',
      // owner 6/12: open partner places too; W20 (owner 15/12): a partner-link family sees only its partner's places
      OR: [...bookableGroupPlaces(guardian.partnerId ?? null, partnerOnly), ...(linkGroup ? [{ id: linkGroup.id }] : [])],
    },
    select: { id: true, className: true, sectionName: true, scheduleSlots: true, startDate: true, priceOverride: true, installmentsAllowed: true, campus: { select: { id: true, name: true, kind: true } } },
    take: 60,
  })
  const shaped = await Promise.all(groups.filter((g) => !codeGroups.length || codeGroups.some((x) => x.id === g.id)).map(async (g) => {
    const seats = await groupSeats(g.id)
    const slots = Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as { dayOfWeek: number; time: string }[]).filter((x) => typeof x?.dayOfWeek === 'number' && typeof x?.time === 'string').map((x) => ({ dayOfWeek: x.dayOfWeek, time: x.time })) : []
    return {
      id: g.id, name: [g.className, g.sectionName].filter(Boolean).join(' '), campusId: g.campus.id, campusName: g.campus.name, online: g.campus.kind === 'ONLINE',
      slots, startDate: g.startDate ? g.startDate.toISOString().slice(0, 10) : null, free: seats.free, full: seats.full,
      price: await cyclePrice(level, g.campus.id, g.priceOverride), installments: g.installmentsAllowed, packages: await packageOffers(g.id),
    }
  }))
  const branches = await prisma.campus.findMany({
    where: { isActive: true, OR: [...(partnerOnly ? [{ kind: 'PARTNER', partnerId: partnerOnly }] : [{ kind: 'MAIN' }, { kind: 'PARTNER', openToPublic: true }, ...(guardian.partnerId ? [{ kind: 'PARTNER', partnerId: guardian.partnerId }] : [])]), ...(linkGroup ? [{ id: linkGroup.campusId }] : [])], NOT: { kind: 'ONLINE' }, classSections: { some: { isActive: true } } }, // S879 (owner 12/12): a place with no group at all (e.g. the company record) is not a branch families can pick
    select: { id: true, name: true }, orderBy: { name: 'asc' },
  })
  const { isLevelOfferedIn } = await import('@/lib/delivery/catalog')
  const given = await Promise.all(branches.map(async (b) => linkGroup?.campusId === b.id || shaped.some((g) => g.campusId === b.id) || isLevelOfferedIn(level.id, b.id)))
  const settings = await (await import('@/lib/accounts/engine')).getAccountsSettings()
  // 13/12: the level test was taken before choosing → its answer replaces «learned before?»
  const result = (await (await import('@/lib/tests/path')).familyPaths(guardian.id, [person])).get(person.key)?.level ?? null
  const tested = startAt(result?.levelId, levels.map((l) => l.id))
  const recorded = modes.includes('RECORDED') ? await prisma.recordedCourse.findFirst({ where: { levelId: level.id, isActive: true } }) : null
  const sibling = await siblingPreview(guardian.id, person.studentId).catch(() => null)
  return {
    /** fix batch 22/12 (S844): the brothers / sisters discount the invoice will take, shown BEFORE «confirm» */
    sibling,
    person: { key: person.key, firstName: person.firstName, age: person.age },
    course: { slug: c.slug, title: c.title, trackId: c.trackId, refType: c.refType },
    /** a full track for a child who may have learned before: ask, and let TechNova set the level */
    askExperience: c.refType === 'TRACK' && settings.askExperience && levels.length > 1 && !linkGroup && !code?.row?.startLevelId && !codeGroups.length && !codeLevel,
    tested: tested ? { at: tested, name: levels[tested - 1].name } : null,
    link: linkGroup ? { groupId: linkGroup.id, online: shaped.find((g) => g.id === linkGroup.id)?.online ?? false, campusId: linkGroup.campusId } : null,
    level: { id: level.id, name: level.name, course: level.subject?.name ?? '', perMonth: level.pricingType === 'MONTHLY' },
    code: code?.row ? { code: code.code, kind: code.row.kind, value: code.row.value } : null,
    online: modes.includes('ONLINE') ? shaped.filter((g) => g.online) : null,
    branch: modes.includes('BRANCH') ? branches.filter((_, i) => given[i]).map((b) => ({ ...b, groups: shaped.filter((g) => !g.online && g.campusId === b.id) })) : null,
    recorded: recorded ? {
      plans: [
        ...(recorded.oneTimePrice != null ? [{ plan: 'ONE_TIME' as const, price: Number(recorded.oneTimePrice), days: null as number | null }] : []),
        ...(recorded.subscriptionPrice != null && recorded.subscriptionDays ? [{ plan: 'SUBSCRIPTION' as const, price: Number(recorded.subscriptionPrice), days: recorded.subscriptionDays }] : []),
      ],
    } : null,
  }
}

// ── booking ──────────────────────────────────────────────────────────────────

export async function onlineCampusId() {
  return (await prisma.campus.findFirst({ where: { kind: 'ONLINE', isActive: true }, select: { id: true } }))?.id ?? null
}

/**
 * night hunt 7/12: a double tap on «confirm» ran two bookings at once — both passed «is there an open booking?» and the
 * family got two held seats and two invoices. One booking at a time per family.
 */
export async function book(guardian: Guardian, v: BookInput, extra: { holdHours?: number; source?: string; campaign?: string | null } = {}) {
  return withNamedLock(`tn-book:${guardian.id}`, () => bookOnce(guardian, v, extra), () => {
    throw new BookingError('BUSY', 'One moment — the last booking is still being saved · لحظة، الحجز اللي قبله لسه بيتسجّل', 409)
  })
}

async function bookOnce(guardian: Guardian, v: BookInput, extra: { holdHours?: number; source?: string; campaign?: string | null }) {
  const opts = await bookingOptions(guardian, v.person, v.slug, v.code, v.link)
  const person = (await familyOf(guardian.id)).find((p) => p.key === v.person)!
  let campusId: string | null = null
  let groupId: string | null = null
  let pkg: PackageOffer | null = null
  let quotedPrice: number | null = null // S2501: what the family saw
  const placement = v.experience === 'BEFORE' && opts.askExperience
  if (v.mode === 'RECORDED') {
    if (!opts.recorded) throw new BookingError('NO_WAY', 'This course is not offered recorded · الكورس ده مش متاح مسجل')
    if (!placement && !opts.recorded.plans.some((p) => p.plan === v.plan)) throw new BookingError('NO_PLAN', 'Choose a plan · اختار النظام')
    quotedPrice = opts.recorded.plans.find((p) => p.plan === v.plan)?.price ?? null
    campusId = await onlineCampusId()
    if (!campusId) throw new BookingError('NO_WAY', 'Online learning is not set up yet · التعلم أونلاين لسه مش جاهز')
  } else {
    const list = v.mode === 'ONLINE' ? opts.online : opts.branch?.flatMap((b) => b.groups) ?? null
    if (!list) throw new BookingError('NO_WAY', v.mode === 'ONLINE' ? 'Live online is not offered for this course · اللايف أونلاين مش متاح للكورس ده' : 'Branches do not offer this course · الفروع مش بتقدم الكورس ده')
    if (v.groupId && !placement) {
      const g = list.find((x) => x.id === v.groupId)
      if (!g) throw new BookingError('NO_GROUP', 'This group is not available · الجروب ده مش متاح')
      groupId = g.id
      campusId = g.campusId
      quotedPrice = g.price
      if (v.packageId) {
        pkg = g.packages.find((p) => p.id === v.packageId) ?? null
        if (!pkg) throw new BookingError('NO_PACKAGE', 'This package is not offered in this group · الباقة دي مش متاحة في الجروب ده')
        if (v.packagePlan === 'LEVEL' && pkg.level === null) throw new BookingError('NO_PACKAGE', 'The whole level at once is not offered here · الدفع للمستوى كله مش متاح هنا')
        quotedPrice = pkg.base // S2501: the monthly price he saw
      } else if (g.packages.length && !g.full) throw new BookingError('PACKAGE_NEEDED', 'Choose a package first · اختار الباقة الأول')
    } else {
      campusId = v.mode === 'ONLINE' ? await onlineCampusId() : opts.branch?.find((b) => b.id === v.campusId)?.id ?? null
      if (!campusId) throw new BookingError('NO_PLACE', 'Choose a branch · اختار الفرع')
    }
  }
  // 20/12: waiting for the course never stops the family from taking a real group (the wait then closes, W11); a child both
  // parents follow has one booking, whoever made it (X01)
  const open = await prisma.courseBooking.findFirst({
    where: { listingSlug: v.slug, status: { in: groupId ? OPEN_STATUSES.filter((x) => x !== 'WAITING') : OPEN_STATUSES }, OR: [...(person.memberId ? [{ guardianId: guardian.id, memberId: person.memberId }] : []), ...(person.studentId ? [{ studentId: person.studentId }] : [])] },
    select: { id: true },
  })
  if (open) throw new BookingError('ALREADY', 'There is already a booking for this course · فيه حجز للكورس ده بالفعل', 409)
  if (person.studentId && groupId && (await prisma.studentEnrollment.count({ where: { studentId: person.studentId, classSectionId: groupId, status: 'ACTIVE' } }))) {
    throw new BookingError('ALREADY', 'Already in this group · موجود في الجروب ده بالفعل', 409)
  }

  // S2671: no booking on top of a session the child already has (a manager may still add him from the group page)
  const clash = person.studentId && groupId ? (await (await import('@/lib/schedule/clash')).childClash(person.studentId, groupId))[0] : null
  if (clash) throw new BookingError('TIME_CLASH', clash.text, 409)

  // the code: checked again for this group, one use taken now
  let code: string | null = null
  if (v.code?.trim()) {
    const c = (await publicCatalog({ slug: v.slug }))[0]!
    const chk = await codeFor(v.code, c, guardian.phoneNumber, { levelId: opts.level.id, groupId })
    if (!chk?.res.ok) throw new BookingError('BAD_CODE', chk ? `${PROBLEM_TEXT[chk.res.problem!].en} · ${PROBLEM_TEXT[chk.res.problem!].ar}` : 'Bad code')
    code = chk.code
  }

  const level = await prisma.level.findUnique({ where: { id: opts.level.id }, select: { subjectId: true } })
  // owner 7/12: a website account whose mobile nobody confirmed yet → the branch calls before the seat is given
  const phoneCheck = !!(await prisma.guardian.findUnique({ where: { id: guardian.id }, select: { phoneCheckNeeded: true } }))?.phoneCheckNeeded && (await getAccountsSettings()).phoneCheck
  const found = resolveRule(await prisma.bookingRule.findMany(), { campusId, trackId: opts.course.trackId, courseId: level?.subjectId, levelId: opts.level.id, groupId })
  // S2612: the desk books with the family in front of it, so its own bookings do not wait
  const repeat = !!groupId && extra.source !== 'BRANCH_DESK' && await endedUnpaid({ guardianId: guardian.id, studentId: person.studentId, groupId, days: (await getAccountsSettings()).repeatDays })
  const rule = phoneCheck || repeat ? { ...found, confirm: 'STAFF' as const } : found
  const row = await prisma.courseBooking.create({
    data: {
      guardianId: guardian.id, memberId: person.memberId, studentId: person.studentId, listingSlug: v.slug, levelId: opts.level.id, mode: v.mode, plan: v.plan ?? null,
      campusId, classSectionId: groupId, quotedPrice, familyPackageId: pkg?.id ?? null, packagePlan: pkg ? v.packagePlan ?? 'MONTH' : null, code, status: placement ? 'PLACEMENT' : rule.confirm === 'STAFF' ? 'REVIEW' : 'HOLD', createdById: guardian.userId,
      ...(phoneCheck && !placement ? { reason: PHONE_CHECK_REASON } : repeat && !placement ? { reason: REPEAT_REASON } : {}),
      source: extra.source ?? (v.link && groupId === v.link ? 'GROUP_LINK' : guardian.partnerId ? 'PARTNER' : null),
      campaign: extra.campaign?.trim().slice(0, 40) || null,
    },
  })
  if (code) {
    const codeRow = await prisma.enrolmentCode.findUnique({ where: { code }, select: { id: true } })
    if (codeRow && !(await useCode(codeRow.id, guardian.phoneNumber, null))) {
      await prisma.courseBooking.update({ where: { id: row.id }, data: { status: 'CANCELLED', reason: 'code ran out' } })
      throw new BookingError('BAD_CODE', `${PROBLEM_TEXT.USED_UP.en} · ${PROBLEM_TEXT.USED_UP.ar}`)
    }
  }
  await tellStaff(row.id, guardian, person, opts.course.title, v.mode, rule.confirm === 'STAFF' || placement, phoneCheck, repeat)
  if (rule.confirm === 'STAFF' || placement) return bookingView(row.id)
  await place(row.id, guardian.userId, extra.holdHours ?? rule.holdHours)
  return bookingView(row.id)
}

/** Makes the real student the first time a child is booked (same fields an approved admission makes). */
export async function studentFor(person: FamilyPerson, guardian: Guardian, campusId: string, online: boolean): Promise<string> {
  if (person.studentId) return person.studentId
  const r = await withNamedLock('tn-new-student', () => makeStudent(person, guardian, campusId, online), () => { throw new BookingError('BUSY', 'Being saved right now, try again · بيتسجّل دلوقتي، جرّب تاني', 409) })
  if (!r.made) return r.id
  const { m, student } = r.made
  // د2 (owner 5/12): the child's sign-in name, shown to the family
  await (await import('@/lib/accounts/username-engine')).ensureUsername(student.userId, student.firstName).catch((e) => console.warn('[BOOKING] username', e))
  // X02: the other parent of this family account follows the new child too
  await (await import('@/lib/family/co-parents')).linkCoParents(student.id)
  // X01 (owner 15/12): the first booking of a child who may already be a student (the other parent's account, or the branch
  // registered him before) → the front desk hears about it at once, so the two records are merged before the first invoice
  await warnPossibleDuplicate(student.id, m, guardian.phoneNumber, campusId).catch((e) => console.warn('[BOOKING] duplicate check', e))
  // the friend's invite code typed at sign-up: linked to the first student (before the first invoice → the welcome discount applies)
  const ref = await prisma.guardian.findUnique({ where: { id: guardian.id }, select: { referredBy: true } })
  if (ref?.referredBy) {
    const { linkReferral } = await import('@/lib/referrals/engine')
    await linkReferral({ studentId: student.id, codeOrPhone: ref.referredBy, userId: guardian.userId }).catch((e) => console.warn('[BOOKING] referral', e))
  }
  return student.id
}

/**
 * One new student at a time in the whole system (S2628): two parents signing up one child, or two families at the same moment, took the
 * same registration number and one of them got an error. The second one reads the family again and finds the student.
 */
async function makeStudent(person: FamilyPerson, guardian: Guardian, campusId: string, online: boolean) {
  const m = await prisma.familyMember.findUnique({ where: { id: person.memberId! } })
  if (!m) throw new BookingError('NOT_FOUND', 'Child not found', 404)
  if (m.studentId) return { id: m.studentId, made: null }
  // X01 (20/12): the other parent already registered this child → the same student, never a second file
  const known = await (await import('@/lib/family/twins')).childOfPair(guardian.id, m)
  if (known) return { id: known, made: null }
  const reg = await nextRegistrationNumber()
  const passwordHash = await hash(reg.replace(/\//g, ''), ARGON2_OPTIONS)
  const year = Number(cairoToday().slice(0, 4))
  const batchId = await resolveBatchId(campusId, null)
  const student = await prisma.$transaction(async (tx) => {
    let email = `${reg.replace(/\//g, '').toLowerCase()}@students.technova.local`
    if (await tx.user.findUnique({ where: { email } })) email = `${reg.replace(/\//g, '').toLowerCase()}.${Date.now()}@students.technova.local`
    const user = await tx.user.create({ data: { email, passwordHash, role: 'STUDENT', isActive: true } })
    const s = await tx.student.create({
      data: {
        userId: user.id, registrationNumber: reg, admissionNumber: reg, firstName: m.firstName, lastName: m.lastName,
        fatherName: m.isSelf ? m.lastName : guardian.firstName, dateOfBirth: m.dateOfBirth, gender: m.gender === 'FEMALE' ? 'FEMALE' : 'MALE',
        address: guardian.city ?? '-', city: guardian.city ?? '-', phoneNumber: guardian.phoneNumber, emergencyContact: guardian.phoneNumber,
        schoolName: m.school, priorProgrammingExperience: m.experience, medicalNotes: m.health, fullNameEn: m.nameEn ?? null, campusId, batchId, rollNumber: reg.replace(/\//g, '-'),
        deliveryMode: online ? 'ONLINE' : 'PHYSICAL', academicYear: `${year}-${year + 1}`, sourceOfInfo: 'WEBSITE',
        idCardQRCode: `TN-QR-${reg.replace(/\//g, '-')}`, guardians: { connect: { id: guardian.id } },
      },
    })
    await tx.familyMember.update({ where: { id: m.id }, data: { studentId: s.id } })
    return s
  })
  return { id: student.id, made: { m, student } }
}

/** Places a booking. X07: into a group → one family at a time per group (the last seat goes to one family only). */
export async function place(bookingId: string, actorId: string, holdHours?: number) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { classSectionId: true, mode: true } })
  if (b?.classSectionId && b.mode !== 'RECORDED') return withSeatLock(b.classSectionId, () => placeUnlocked(bookingId, actorId, holdHours))
  return placeUnlocked(bookingId, actorId, holdHours)
}

/**
 * د6 S421: the family takes the seat offered to it from the queue. Inside the group's seat lock: the offer is checked and
 * closed, the waiting booking becomes a normal held booking, and it is placed (invoice + time to pay) like any booking.
 */
export async function takeQueueOffer(guardianId: string, bookingId: string, actorId: string) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId } })
  if (!b || b.guardianId !== guardianId) throw new BookingError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const e = b.waitingEntryId ? await prisma.waitingListEntry.findUnique({ where: { id: b.waitingEntryId }, select: { id: true, status: true, classSectionId: true, offerGroupId: true, offerUntil: true } }) : null
  const groupId = e && offerGroup(e)
  if (b.status !== 'WAITING' || !e || !groupId || e.status !== 'WAITING' || !e.offerUntil || e.offerUntil <= new Date()) throw new BookingError('NO_OFFER', 'This seat offer has ended · عرض المكان ده خلص', 409)
  await withSeatLock(groupId, async () => {
    if (!(await placeEntry(e.id, groupId, actorId, { offered: true }))) throw new BookingError('NO_OFFER', 'This seat offer has ended · عرض المكان ده خلص', 409)
    await forgetQuote({ id: b.id }, groupId)
    await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'HOLD', waitingEntryId: null, classSectionId: groupId } })
    await placeUnlocked(b.id, actorId)
  })
  return bookingView(b.id)
}

/** Places a booking: the student, the code, the group (or waiting list / recorded course), the first invoice, the hold. */
async function placeUnlocked(bookingId: string, actorId: string, holdHours?: number) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId } })
  if (!b || !['HOLD', 'REVIEW'].includes(b.status)) return
  const guardian = await prisma.guardian.findUnique({ where: { id: b.guardianId }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true } })
  if (!guardian) return
  const person = (await familyOf(guardian.id)).find((p) => (b.studentId && p.studentId === b.studentId) || (b.memberId && p.memberId === b.memberId))
    ?? (b.memberId ? { key: `m:${b.memberId}`, memberId: b.memberId, studentId: null } as FamilyPerson : null)
  if (!person) throw new BookingError('NOT_FOUND', 'Child not found', 404)
  const studentId = await studentFor(person, guardian, b.campusId!, b.mode !== 'BRANCH')
  await prisma.courseBooking.update({ where: { id: b.id }, data: { studentId } })
  if (b.code) await applyCodeToStudent(b.code, studentId, b.classSectionId, actorId).catch((e) => console.warn('[BOOKING] code not applied', e))
  const hours = holdHours ?? resolveRule(await prisma.bookingRule.findMany(), { campusId: b.campusId, levelId: b.levelId, groupId: b.classSectionId }).holdHours

  let groupId = b.classSectionId
  // hunt 18/12: a booking approved after its group finished / was cancelled goes to the course queue, never into the closed group
  if (groupId && b.mode !== 'RECORDED') {
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { status: true, isActive: true, cancelledAt: true } })
    if (!g || g.status !== 'ACTIVE' || !g.isActive || g.cancelledAt) groupId = null
  }
  if (b.mode === 'RECORDED') {
    const { enrol } = await import('@/lib/recorded/engine')
    // the family books its own child: the staff place checks of enrol() are passed as the company
    const r = await enrol({ id: actorId, role: 'SUPER_ADMIN' } as never, { studentId, campusId: b.campusId!, levelId: b.levelId!, plan: (b.plan as 'ONE_TIME' | 'SUBSCRIPTION') ?? 'ONE_TIME' }, { price: (now) => bookedOr(b, now) })
    groupId = r.groupId
    // S845 (owner 15/12): the recorded course's rules are accepted at booking too (the family saw them in the booking dialog)
    await rulesAcceptedAtBooking(b.guardianId, studentId, r.groupId).catch((e) => console.error('[BOOKING] rules acceptance (recorded)', e))
  } else if (!groupId) {
    const level = await prisma.level.findUnique({ where: { id: b.levelId! }, select: { subjectId: true } })
    const w = await joinQueue({ studentId, subjectId: level!.subjectId, levelId: b.levelId, campusId: b.campusId!, source: 'BOOKING', userId: actorId })
    await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'WAITING', waitingEntryId: w.id, decidedAt: b.status === 'REVIEW' ? new Date() : undefined } })
    return
  } else if ((await groupSeats(groupId)).full) {
    const w = await waitForGroup(studentId, groupId, actorId)
    await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'WAITING', waitingEntryId: w.id } })
    return
  } else {
    const year = await getActiveAcademicYear()
    if (!year) throw new BookingError('NO_YEAR', 'No active academic year · مفيش سنة دراسية', 409)
    const reg = (await prisma.student.findUnique({ where: { id: studentId }, select: { registrationNumber: true } }))!.registrationNumber
    const old = await prisma.studentEnrollment.findFirst({ where: { studentId, classSectionId: groupId }, select: { id: true } })
    if (old) await prisma.studentEnrollment.update({ where: { id: old.id }, data: { status: 'ACTIVE', withdrawalReason: null } })
    else await createYearEnrollmentForStudent({ studentId, academicYearId: year.id, classSectionId: groupId, rollNumber: reg.replace(/\//g, '-'), deliveryMode: b.mode === 'ONLINE' ? 'ONLINE' : 'PHYSICAL' })
    // S2735: on his package before the first invoice; closed or full meanwhile → the group's normal price, and the desk is told by the log
    if (b.familyPackageId) await subscribe({ studentId, groupId, packageId: b.familyPackageId, plan: b.packagePlan === 'LEVEL' ? 'LEVEL' : 'MONTH', userId: actorId, monthly: b.quotedPrice === null ? undefined : await bookedPackagePrice(b, b.familyPackageId) }).catch((e) => console.error('[BOOKING] package', e))
    const { generateMissingCycleInvoices } = await import('@/lib/groups/generate-invoices')
    await generateMissingCycleInvoices(groupId, actorId, studentId).catch((e) => console.error('[BOOKING] first invoice', e))
    // six phases E: an "after payment" group keeps the seat but the child joins only when paid (the booking tells the family)
    await (await import('@/lib/groups/entry')).holdUntilPaid(studentId, groupId, { tellFamily: false }).catch((e) => console.error('[BOOKING] hold until paid', e))
    await (await import('@/lib/groups/start')).checkReady(groupId).catch(quietly('booking → ready to start', false))
    // W11 (final test, 15/12): the family booked a group itself → the child's other waits for this course (same level, or
    // level not decided) are answered, the same as when the desk adds him (it never blocks the booking)
    try {
      const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { levelId: true, level: { select: { subjectId: true } } } })
      if (g?.level) await (await import('@/lib/waiting/engine')).placeInQueue({ studentId, subjectId: g.level.subjectId, levelId: g.levelId, groupId, userId: actorId ?? null })
    } catch (e) { console.error('[BOOKING] close waits', e) }
    // final test 14/11 (L02): the family already ticked "I agree to the course rules" in the booking — record it as the
    // group-rules acceptance so the rules window does not pop up again right after booking.
    await rulesAcceptedAtBooking(b.guardianId, studentId, groupId).catch((e) => console.error('[BOOKING] rules acceptance', e))
  }
  const inv = await prisma.feeInvoice.findFirst({ where: { studentId, classSectionId: groupId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, select: { id: true, totalAmount: true, paidAmount: true, refundedAmount: true, status: true } })
  // no invoice yet (the group bills later): the seat stays held without a deadline; syncBookings attaches the invoice when it exists
  const paid = !!inv && invoicePaid({ totalAmount: Number(inv.totalAmount), paidAmount: Number(inv.paidAmount), refundedAmount: Number(inv.refundedAmount ?? 0), status: inv.status })
  const holdUntil = paid || !inv ? null : new Date(Date.now() + hours * 3_600_000)
  await prisma.courseBooking.update({
    where: { id: b.id },
    data: { classSectionId: groupId, invoiceId: inv?.id ?? null, status: paid ? 'CONFIRMED' : 'HOLD', confirmedAt: paid ? new Date() : null, holdUntil, ...(b.status === 'REVIEW' ? { decidedAt: new Date() } : {}) },
  })
  if (inv && holdUntil) await dueByHold(inv.id, holdUntil)
  await refreshSiblingBookings(studentId, actorId).catch((e) => console.error('[BOOKING] siblings discount', e)) // S2591
  await tellFamily(b.id)
}

const bookedOr = async (b: { quotedPrice: unknown; createdAt: Date }, now: number) => priceToBill(now, b.quotedPrice === null ? null : Number(b.quotedPrice), b.createdAt, await priceHoldDays())

async function bookedPackagePrice(b: { quotedPrice: unknown; createdAt: Date }, packageId: string) {
  const p = await prisma.familyPackage.findUnique({ where: { id: packageId }, select: { monthly: true } })
  return p ? bookedOr(b, Number(p.monthly)) : undefined
}

async function rulesAcceptedAtBooking(guardianId: string | null, studentId: string, groupId: string) {
  if (!guardianId) return
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { userId: true } })
  const r = await (await import('@/lib/rules/group-rules-engine')).rulesForGroup(groupId)
  if (!g?.userId || !r) return
  await prisma.groupRulesAcceptance.upsert({
    where: { classSectionId_studentId_userId_rulesHash: { classSectionId: groupId, studentId, userId: g.userId, rulesHash: r.hash } },
    create: { classSectionId: groupId, studentId, userId: g.userId, rulesHash: r.hash, userAgent: 'booking' },
    update: {},
  })
}

/** L02 (final test 14/11): the family saw "pay before Mon 10:37 pm" (seat hold) and "due 21 Nov" (invoice) — one date: the earlier. */
async function dueByHold(invoiceId: string, holdUntil: Date) {
  try {
    await prisma.feeInvoice.updateMany({ where: { id: invoiceId, dueDate: { gt: holdUntil }, status: { in: ['ISSUED', 'OVERDUE'] } }, data: { dueDate: holdUntil } })
    // S2550: the first instalment is what confirms the seat, so it cannot be later than the hold («instalment 1: 1 Jan», seat gone on 27 Dec)
    const day = new Date(`${cairoToday(holdUntil)}T00:00:00Z`)
    await prisma.invoiceInstallment.updateMany({ where: { invoiceId, n: 1, dueDate: { gt: day } }, data: { dueDate: day } })
  } catch (e) { console.error('[BOOKING] due by hold', e) } // never breaks the booking
}

// ── keeping bookings up to date ──────────────────────────────────────────────

/** What the first instalment asks for (null = no schedule). */
async function firstPart(invoiceId: string | null): Promise<number | null> {
  if (!invoiceId) return null
  const p = await prisma.invoiceInstallment.findFirst({ where: { invoiceId, n: 1 }, select: { amount: true } })
  return p ? Number(p.amount) : null
}

let lastSync = 0
/** `guardianId`: only that family, at once (its own page). Without: everyone, at most every 30 s (or `force`, the daily job). */
export async function syncBookings(force: boolean | { guardianId: string } = false) {
  const one = typeof force === 'object' ? force.guardianId : null
  if (!one && !force && Date.now() - lastSync < 30_000) return { confirmed: 0, expired: 0 }
  if (!one) lastSync = Date.now()
  let confirmed = 0
  let expired = 0
  const holds = await prisma.courseBooking.findMany({ where: { status: { in: ['HOLD', 'WAITING'] }, ...(one ? { guardianId: one } : {}) }, take: 500 })
  for (const b of holds) {
    if (b.status === 'HOLD' && !b.invoiceId && b.studentId && b.classSectionId) {
      const found = await prisma.feeInvoice.findFirst({ where: { studentId: b.studentId, classSectionId: b.classSectionId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, select: { id: true } })
      if (found) {
        const hours = resolveRule(await prisma.bookingRule.findMany(), { campusId: b.campusId, levelId: b.levelId, groupId: b.classSectionId }).holdHours
        await prisma.courseBooking.update({ where: { id: b.id }, data: { invoiceId: found.id, holdUntil: new Date(Date.now() + hours * 3_600_000) } })
        await dueByHold(found.id, new Date(Date.now() + hours * 3_600_000))
        b.invoiceId = found.id
        b.holdUntil = new Date(Date.now() + hours * 3_600_000)
      }
    }
    if (b.status === 'WAITING') {
      const w = b.waitingEntryId ? await prisma.waitingListEntry.findUnique({ where: { id: b.waitingEntryId }, select: { status: true, placedClassSectionId: true } }) : null
      if (w?.status === 'PLACED') {
        // W11: the child already has a booking in that group (the family booked it, also before paying) → this wait is answered, not a second booking
        const twin = w.placedClassSectionId && b.studentId ? await prisma.courseBooking.findFirst({ where: { id: { not: b.id }, studentId: b.studentId, classSectionId: w.placedClassSectionId, status: { in: ['REVIEW', 'HOLD', 'CONFIRMED'] } }, select: { id: true } }) : null
        if (twin) await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'CANCELLED', reason: 'booked another group of this course' } })
        else await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), classSectionId: w.placedClassSectionId ?? b.classSectionId } })
      }
      if (w?.status === 'CANCELLED') await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'CANCELLED', reason: 'removed from the waiting list' } })
      continue
    }
    const inv = b.invoiceId ? await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { totalAmount: true, paidAmount: true, refundedAmount: true, status: true, proofStatus: true, classSection: { select: { installmentsAllowed: true } } } }) : null
    // hunt 18/12: an online payment opened in the last 2 hours keeps the seat like a receipt waiting to be checked
    // (the parent may be on the Paymob page when the hold ends; the webhook would then find a cancelled invoice)
    const paying = inv && b.invoiceId ? await prisma.onlinePayment.count({ where: { invoiceId: b.invoiceId, status: 'PENDING', createdAt: { gte: new Date(Date.now() - 2 * 3600_000) } } }) : 0
    const state = inv ? { totalAmount: Number(inv.totalAmount), paidAmount: Number(inv.paidAmount), refundedAmount: Number(inv.refundedAmount ?? 0), status: inv.status, proofStatus: paying ? 'PENDING' : inv.proofStatus } : null
    const parts = !!inv?.classSection?.installmentsAllowed
    if (invoicePaid(state, parts, parts ? await firstPart(b.invoiceId) : null)) {
      await prisma.courseBooking.update({ where: { id: b.id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), holdUntil: null } })
      await tellFamily(b.id)
      confirmed++
    } else if (holdExpired(b.holdUntil, state, new Date())) {
      if (await attendedGroup(b.studentId, b.classSectionId)) {
        // owner 23/11: a child who already attends is never removed by the system — the office decides (Exclude / more time).
        // remindersSent 3 = "the office was told"; the booking stays in "your work today" (held seats past their time).
        if (b.remindersSent < 3) {
          await prisma.courseBooking.update({ where: { id: b.id }, data: { remindersSent: 3 } })
          await tellStaffUnpaidAttending(b.id)
        }
        continue
      }
      await release(b.id, 'EXPIRED', 'Not paid in time · مادفعش في الميعاد')
      expired++
    } else if (b.holdUntil && b.holdUntil <= new Date() && state && state.paidAmount > 0 && state.proofStatus !== 'PENDING') {
      // night 25/12: a part smaller than the first instalment and the time is over: there is money, so a person decides
      if (b.remindersSent < 3) {
        await prisma.courseBooking.update({ where: { id: b.id }, data: { remindersSent: 3 } })
        await tellStaffUnpaidAttending(b.id, state.paidAmount)
      }
    } else if (b.holdUntil && !(state && state.paidAmount > 0)) {
      // six phases E: remind the family a day and 3 hours before the seat is let go
      const left = (new Date(b.holdUntil).getTime() - Date.now()) / 3_600_000
      const due = left <= 3 ? 2 : left <= 24 ? 1 : 0
      if (due > b.remindersSent) {
        await prisma.courseBooking.update({ where: { id: b.id }, data: { remindersSent: due } })
        await remindFamily(b.id, left)
      }
    }
  }
  return { confirmed, expired }
}

/** Ends a held / waiting booking: enrolment withdrawn, unpaid invoice cancelled, seat freed, code given back (nothing paid). */
async function release(bookingId: string, status: BookingStatus, reason: string, deciderId?: string | null) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId } })
  if (!b) return
  // hunt 18/12: a payment that landed after the sweep read the invoice keeps the seat (never expire a paid booking)
  if (status === 'EXPIRED' && b.invoiceId && Number((await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { paidAmount: true } }))?.paidAmount ?? 0) > 0) return
  // C05 (23/11): claim the change first — two runs at the same moment (daily job + family page) act once only
  const claimed = await prisma.courseBooking.updateMany({ where: { id: b.id, status: b.status }, data: { status, reason, holdUntil: null, decidedById: deciderId ?? undefined, decidedAt: new Date() } })
  if (!claimed.count) return
  const paidSomething = b.invoiceId ? Number((await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { paidAmount: true } }))?.paidAmount ?? 0) > 0 : false
  if (b.studentId && b.classSectionId && b.status === 'HOLD') {
    await prisma.studentEnrollment.updateMany({ where: { studentId: b.studentId, classSectionId: b.classSectionId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, data: { status: 'WITHDRAWN', withdrawalReason: status === 'EXPIRED' ? 'BOOKING_EXPIRED' : 'BOOKING_CANCELLED' } })
    if (b.invoiceId) await prisma.feeInvoice.updateMany({ where: { id: b.invoiceId, paidAmount: 0 }, data: { status: 'CANCELLED', notes: `Booking ${status.toLowerCase()} · الحجز ${status === 'EXPIRED' ? 'انتهى' : 'اتلغى'}` } })
    await notifySeatFreed(b.classSectionId).catch(quietly('booking → seat freed', null))
    // events session note (22/12): the group may have gone on to next month while the booking was still unpaid — the child
    // was carried into the new group with a new invoice. Follow «continue next month» and take him out there too, as long
    // as nothing was paid there (a paid month is the family's choice and stays).
    let next = (await prisma.classSection.findUnique({ where: { id: b.classSectionId }, select: { advancedToId: true } }))?.advancedToId ?? null
    for (let hop = 0; next && hop < 6; hop++) {
      const paid = await prisma.feeInvoice.count({ where: { studentId: b.studentId, classSectionId: next, paidAmount: { gt: 0 } } })
      if (paid) break
      const out = await prisma.studentEnrollment.updateMany({ where: { studentId: b.studentId, classSectionId: next, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, data: { status: 'WITHDRAWN', withdrawalReason: status === 'EXPIRED' ? 'BOOKING_EXPIRED' : 'BOOKING_CANCELLED' } })
      if (!out.count) break
      await prisma.feeInvoice.updateMany({ where: { studentId: b.studentId, classSectionId: next, paidAmount: 0, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', notes: `Booking ${status.toLowerCase()} · الحجز ${status === 'EXPIRED' ? 'انتهى' : 'اتلغى'}` } })
      await notifySeatFreed(next).catch(quietly('booking → seat freed', null))
      next = (await prisma.classSection.findUnique({ where: { id: next }, select: { advancedToId: true } }))?.advancedToId ?? null
    }
  }
  if (b.studentId && b.status === 'HOLD' && !paidSomething) await refreshSiblingBookings(b.studentId, deciderId ?? b.createdById ?? b.guardianId).catch((e) => console.error('[BOOKING] siblings discount', e)) // S2591
  if (b.waitingEntryId) await leaveQueue({ id: b.waitingEntryId }, 'BOOKING_ENDED', deciderId)
  if (b.code && !paidSomething) await giveBackCode(b).catch((e) => console.warn('[BOOKING] code not given back', e))
  await tellFamily(b.id)
}

/**
 * C05 (owner 23/11): a booking that ends with nothing paid gives its enrolment code back — the use is removed (the family
 * can type it again) and the discount made from it for this child is ended. Called once per booking (release claims first).
 */
async function giveBackCode(b: { code: string | null; guardianId: string; studentId: string | null }) {
  if (!b.code) return
  const row = await prisma.enrolmentCode.findUnique({ where: { code: b.code }, select: { id: true, code: true, discountTypeId: true } })
  const g = await prisma.guardian.findUnique({ where: { id: b.guardianId }, select: { phoneNumber: true } })
  if (!row || !g) return
  const use = await prisma.enrolmentCodeUse.findFirst({ where: { codeId: row.id, phone: g.phoneNumber }, orderBy: { createdAt: 'desc' }, select: { id: true } })
  if (!use) return
  const gone = await prisma.enrolmentCodeUse.deleteMany({ where: { id: use.id } })
  if (gone.count) await prisma.enrolmentCode.updateMany({ where: { id: row.id, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } })
  if (b.studentId && row.discountTypeId) {
    await prisma.discountAssignment.updateMany({ where: { studentId: b.studentId, discountTypeId: row.discountTypeId, status: 'ACTIVE', reason: { contains: row.code } }, data: { status: 'ENDED' } })
  }
}

/**
 * C05/D08 (owner 23/11): a receipt cancelled by mistake makes the invoice due again — a booking confirmed by that invoice
 * goes back to "held until paid" with a new deadline (same rule as a new booking), the family is told, and the staff who
 * asked / approved hear that the seat is held again. An "after payment" group puts the child back to waiting for payment.
 */
export async function reopenAfterVoid(invoiceId: string, staffIds: string[], receipt: string | null) {
  const rows = await prisma.courseBooking.findMany({ where: { invoiceId, status: 'CONFIRMED' } })
  if (!rows.length) return 0
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { totalAmount: true, paidAmount: true, refundedAmount: true, status: true, proofStatus: true, classSection: { select: { installmentsAllowed: true } } } })
  if (!inv) return 0
  // still paid enough (installments / another payment): the booking stays confirmed
  if (invoicePaid({ totalAmount: Number(inv.totalAmount), paidAmount: Number(inv.paidAmount), refundedAmount: Number(inv.refundedAmount ?? 0), status: inv.status, proofStatus: inv.proofStatus }, !!inv.classSection?.installmentsAllowed, await firstPart(invoiceId))) return 0
  const rules = await prisma.bookingRule.findMany()
  let n = 0
  for (const b of rows) {
    const holdUntil = new Date(Date.now() + resolveRule(rules, { campusId: b.campusId, levelId: b.levelId, groupId: b.classSectionId }).holdHours * 3_600_000)
    const why = `Receipt ${receipt ?? ''} was cancelled — the seat is held until the invoice is paid · الإيصال ${receipt ?? ''} اتلغى — المكان محجوز لحد ما الفاتورة تتدفع`
    const done = await prisma.courseBooking.updateMany({ where: { id: b.id, status: 'CONFIRMED' }, data: { status: 'HOLD', confirmedAt: null, holdUntil, remindersSent: 0, reason: why } })
    if (!done.count) continue
    n++
    await dueByHold(invoiceId, holdUntil)
    if (b.studentId && b.classSectionId) await (await import('@/lib/groups/entry')).holdUntilPaid(b.studentId, b.classSectionId, { tellFamily: false }).catch((e) => console.error('[BOOKING] hold after void', e))
    await tellFamily(b.id)
    try {
      const v = await bookingView(b.id)
      const en = holdUntil.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      const ar = holdUntil.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      await notifyUsers(staffIds, 'PAYMENT_VOID_REQUEST', {
        title: `Booking held again: ${v?.who ?? ''} — ${v?.course.en ?? ''}`, message: `Receipt ${receipt ?? ''} was cancelled, so the seat waits for payment again until ${en}.`,
        titleAr: `الحجز رجع محجوز: ${v?.who ?? ''} — ${v?.course.ar ?? ''}`, messageAr: `الإيصال ${receipt ?? ''} اتلغى، فالمكان مستني الدفع تاني لحد ${ar}.`, relatedId: b.id,
      })
    } catch (e) { console.warn('[BOOKING_NOTIFY]', e) }
  }
  return n
}

/** C05: the student already came to sessions of this group (present or late) — staff decide, the seat is never let go by itself. */
async function attendedGroup(studentId: string | null, groupId: string | null) {
  if (!studentId || !groupId) return false
  return (await prisma.enrollmentAttendanceRecord.count({ where: { status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { studentId, classSectionId: groupId } } })) > 0
}

export async function cancelByFamily(guardianId: string, bookingId: string) {
  const b = await prisma.courseBooking.findFirst({ where: { id: bookingId, guardianId } })
  if (!b) throw new BookingError('NOT_FOUND', 'Booking not found', 404)
  if (!['REVIEW', 'PLACEMENT', 'HOLD', 'WAITING'].includes(b.status)) throw new BookingError('CLOSED', 'This booking cannot be cancelled here. Ask TechNova · الحجز ده مايتلغيش من هنا. كلّم TechNova', 409)
  if (b.status === 'HOLD' && b.invoiceId && Number((await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { paidAmount: true } }))?.paidAmount ?? 0) > 0) {
    throw new BookingError('PAID', 'Something was already paid: ask TechNova (refund rules) · فيه فلوس اتدفعت: كلّم TechNova', 409)
  }
  await release(b.id, 'CANCELLED', FAMILY_CANCELLED)
}

/** The family left the waiting list: the bookings that waited there are closed too (their enrolment code goes back). */
export async function closeWaitingBookings(entryIds: string[]) {
  const rows = await prisma.courseBooking.findMany({ where: { waitingEntryId: { in: entryIds }, status: 'WAITING' }, select: { id: true } })
  for (const b of rows) await release(b.id, 'CANCELLED', 'The family left the waiting list · العيلة سابت قايمة الانتظار')
}

/** Staff approve / reject a booking that waits for them (their places only). */
/** For a booking waiting for its level: the course's levels and the groups that fit the booking's way / place. */
export async function placementOptions(bookingId: string) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId } })
  if (!b) throw new BookingError('NOT_FOUND', 'Booking not found', 404)
  const c = (await publicCatalog({ slug: b.listingSlug }))[0]
  if (!c) throw new BookingError('NOT_FOUND', 'The course page is closed · صفحة الكورس مقفولة', 404)
  const levels = await courseLevels(c)
  const groups = b.mode === 'RECORDED' ? [] : await prisma.classSection.findMany({
    where: { levelId: { in: levels.map((l) => l.id) }, status: 'ACTIVE', isActive: true, kind: 'GROUP', ...(b.campusId ? { campusId: b.campusId } : {}) },
    select: { id: true, className: true, sectionName: true, levelId: true, scheduleSlots: true },
  })
  const recorded = b.mode === 'RECORDED' ? await prisma.recordedCourse.findMany({ where: { levelId: { in: levels.map((l) => l.id) }, isActive: true }, select: { levelId: true } }) : []
  // 13/12: the level the child's test gave (the form opens on it; the branch may choose another)
  const child = (await familyOf(b.guardianId)).find((p) => (b.memberId && p.memberId === b.memberId) || (b.studentId && p.studentId === b.studentId))
  const result = child ? (await (await import('@/lib/tests/path')).familyPaths(b.guardianId, [child])).get(child.key)?.level ?? null : null
  return {
    tested: startAt(result?.levelId, levels.map((l) => l.id)) ? result!.levelId : null,
    levels: levels.filter((l) => b.mode !== 'RECORDED' || recorded.some((r) => r.levelId === l.id)).map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })),
    groups: await Promise.all(groups.map(async (g) => ({ id: g.id, name: [g.className, g.sectionName].filter(Boolean).join(' '), levelId: g.levelId, slots: g.scheduleSlots, full: (await groupSeats(g.id)).full }))),
  }
}

export async function decide(staff: { id: string; role: string }, bookingId: string, action: 'APPROVE' | 'REJECT' | 'CANCEL' | 'PLACE', reason?: string | null, place2?: { levelId?: string | null; groupId?: string | null; plan?: string | null }) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId } })
  if (!b) throw new BookingError('NOT_FOUND', 'Booking not found', 404)
  if (b.campusId && !allowsCampus(await loadPlaces(staff), b.campusId)) throw new BookingError('NOT_YOURS', 'This booking is in another place · الحجز ده في مكان تاني', 403)
  if (action === 'PLACE') {
    if (b.status !== 'PLACEMENT') throw new BookingError('CLOSED', 'This booking is not waiting for a level · الحجز ده مش مستني مستوى', 409)
    const opts = await placementOptions(b.id)
    if (!place2?.levelId || !opts.levels.some((l) => l.id === place2.levelId)) throw new BookingError('NO_LEVEL', 'Choose the level · اختار المستوى')
    if (place2.groupId && !opts.groups.some((g) => g.id === place2.groupId && g.levelId === place2.levelId)) throw new BookingError('NO_GROUP', 'Choose a group of this level · اختار جروب من المستوى ده')
    await prisma.courseBooking.update({ where: { id: b.id }, data: { levelId: place2.levelId, classSectionId: place2.groupId || null, plan: b.mode === 'RECORDED' ? place2.plan || b.plan || 'ONE_TIME' : b.plan, quotedPrice: null, status: 'REVIEW', decidedById: staff.id } })
    await place(b.id, staff.id)
  } else if (action === 'APPROVE') {
    if (b.status !== 'REVIEW') throw new BookingError('CLOSED', 'Already decided · اتقرر قبل كده', 409)
    await prisma.courseBooking.update({ where: { id: b.id }, data: { decidedById: staff.id, ...(b.reason === PHONE_CHECK_REASON || b.reason === REPEAT_REASON ? { reason: null } : {}) } })
    // owner 7/12: approving = the branch reached the family on this mobile
    await prisma.guardian.updateMany({ where: { id: b.guardianId, phoneCheckNeeded: true }, data: { phoneCheckNeeded: false } })
    await place(b.id, staff.id)
  } else if (action === 'REJECT') {
    if (!['REVIEW', 'PLACEMENT'].includes(b.status)) throw new BookingError('CLOSED', 'Already decided · اتقرر قبل كده', 409)
    await release(b.id, 'REJECTED', reason || 'Not accepted · ماتقبلش', staff.id)
  } else {
    if (!['HOLD', 'WAITING', 'REVIEW', 'PLACEMENT'].includes(b.status)) throw new BookingError('CLOSED', 'Already closed · اتقفل قبل كده', 409)
    await release(b.id, 'CANCELLED', reason || 'Cancelled by TechNova · TechNova لغت الحجز', staff.id)
  }
  // training note 20 (16/12): the booking is decided → its «new booking / to approve» notice is done for the whole team
  await prisma.notification.updateMany({ where: { type: 'BOOKING_NEW', relatedId: b.id, isRead: false }, data: { isRead: true } }).catch(() => 0)
  return bookingView(b.id)
}

// ── views + messages ─────────────────────────────────────────────────────────

export async function bookingView(id: string) {
  const b = await prisma.courseBooking.findUnique({ where: { id } })
  if (!b) return null
  return (await shape([b]))[0]
}

export async function shape(rows: Awaited<ReturnType<typeof prisma.courseBooking.findMany>>) {
  const [listings, groups, invoices, students, members, guardians, levels] = await Promise.all([
    prisma.courseListing.findMany({ where: { slug: { in: rows.map((r) => r.listingSlug) } }, select: { slug: true, titleEn: true, titleAr: true } }),
    prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId).filter(Boolean) as string[] } }, select: { id: true, className: true, sectionName: true, scheduleSlots: true, campus: { select: { name: true } } } }),
    prisma.feeInvoice.findMany({ where: { id: { in: rows.map((r) => r.invoiceId).filter(Boolean) as string[] } }, select: { id: true, challanNumber: true, totalAmount: true, paidAmount: true, status: true, proofStatus: true } }),
    prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId).filter(Boolean) as string[] } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } }),
    prisma.familyMember.findMany({ where: { id: { in: rows.map((r) => r.memberId).filter(Boolean) as string[] } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.guardian.findMany({ where: { id: { in: rows.map((r) => r.guardianId) } }, select: { id: true, firstName: true, lastName: true, phoneNumber: true, phoneCheckNeeded: true } }),
    prisma.level.findMany({ where: { id: { in: rows.map((r) => r.levelId).filter(Boolean) as string[] } }, select: { id: true, name: true, subject: { select: { name: true } } } }),
  ])
  // six phases E2: the group's start (waiting for its minimum / complete) for the family's view
  const { groupStart } = await import('@/lib/groups/start')
  const starts = new Map<string, { state: string; expectedStartDate: string | null; firstSession: string | null }>()
  for (const id of [...new Set(rows.map((r) => r.classSectionId).filter(Boolean) as string[])]) {
    const s = await groupStart(id).catch(() => null)
    if (s) starts.set(id, { state: s.state, expectedStartDate: s.expectedStartDate, firstSession: s.firstSession })
  }
  const waitingIds = rows.map((r) => r.waitingEntryId).filter(Boolean) as string[]
  // S8: sessions attended in the booked group (staff spot «not paid but attending»)
  const pairs = rows.filter((r) => r.studentId && r.classSectionId)
  const enrols = pairs.length ? await prisma.studentEnrollment.findMany({ where: { studentId: { in: pairs.map((r) => r.studentId!) }, classSectionId: { in: pairs.map((r) => r.classSectionId!) } }, select: { id: true, studentId: true, classSectionId: true } }) : []
  const present = enrols.length ? await prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId'], where: { studentEnrollmentId: { in: enrols.map((e) => e.id) }, status: { in: ['PRESENT', 'LATE'] } }, _count: { _all: true } }) : []
  const attended = new Map<string, number>()
  for (const e of enrols) {
    const n = present.find((x) => x.studentEnrollmentId === e.id)?._count._all ?? 0
    attended.set(`${e.studentId}|${e.classSectionId}`, (attended.get(`${e.studentId}|${e.classSectionId}`) ?? 0) + n)
  }
  const offers = new Map((waitingIds.length ? await prisma.waitingListEntry.findMany({ where: { id: { in: waitingIds }, status: 'WAITING', offerUntil: { gt: new Date() } }, select: { id: true, offerUntil: true } }) : []).map((e) => [e.id, e.offerUntil]))
  const days = rows.some((b) => b.quotedPrice !== null) ? await priceHoldDays() : 0
  return rows.map((b) => {
    const kept = b.quotedPrice !== null && !b.invoiceId && ['REVIEW', 'HOLD', 'WAITING'].includes(b.status) ? heldUntil(b.createdAt, days) : null
    const l = listings.find((x) => x.slug === b.listingSlug)
    const g = groups.find((x) => x.id === b.classSectionId)
    const inv = invoices.find((x) => x.id === b.invoiceId)
    const who = students.find((x) => x.id === b.studentId) ?? members.find((x) => x.id === b.memberId)
    const lv = levels.find((x) => x.id === b.levelId)
    return {
      id: b.id, keptPrice: kept && kept > new Date() ? { amount: Number(b.quotedPrice), until: kept } : null, status: b.status as BookingStatus, statusText: STATUS_TEXT[b.status as BookingStatus], mode: b.mode, plan: b.plan, code: b.code,
      // C05: never the link name (nova-explorer) — the course title, else the course of the level
      course: { slug: b.listingSlug, en: l?.titleEn || lv?.subject?.name || b.listingSlug, ar: l?.titleAr || l?.titleEn || lv?.subject?.name || b.listingSlug }, level: lv ? `${lv.subject?.name ?? ''} — ${lv.name}` : null,
      who: who ? `${who.firstName} ${who.lastName}` : '—', registrationNumber: (who as { registrationNumber?: string } | undefined)?.registrationNumber ?? null,
      family: guardians.find((x) => x.id === b.guardianId) ?? null,
      group: g ? { id: g.id, name: [g.className, g.sectionName].filter(Boolean).join(' '), campus: g.campus.name, slots: g.scheduleSlots } : null,
      invoice: inv ? { id: inv.id, number: inv.challanNumber, total: Number(inv.totalAmount), paid: Number(inv.paidAmount), status: inv.status, proofStatus: inv.proofStatus } : null,
      holdUntil: b.holdUntil, reason: b.reason, createdAt: b.createdAt, confirmedAt: b.confirmedAt, campusId: b.campusId,
      start: b.classSectionId ? starts.get(b.classSectionId) ?? null : null,
      // د6 S421: a freed seat waiting for this family (until)
      offerUntil: offers.get(b.waitingEntryId ?? '') ?? null,
      attended: attended.get(`${b.studentId}|${b.classSectionId}`) ?? 0,
    }
  })
}

/** C17 (11/12): staff told about a booking = only those whose places include its branch (they used to be every
 * secretary of every branch — the family's phone went to branches that cannot even open the booking). */
async function staffForBooking(bookingId: string, roles: string[]): Promise<string[]> {
  const [b, users] = await Promise.all([
    prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { campusId: true } }),
    prisma.user.findMany({ where: { isActive: true, role: { in: roles as never[] } }, select: { id: true, role: true } }),
  ])
  if (!b?.campusId) return users.map((u) => u.id)
  const out: string[] = []
  for (const u of users) if (u.role === 'SUPER_ADMIN' || allowsCampus(await loadPlaces(u), b.campusId)) out.push(u.id)
  return out
}

async function tellStaff(bookingId: string, guardian: Guardian, person: FamilyPerson, title: { en: string; ar: string }, mode: string, review: boolean, phoneCheck = false, repeat = false) {
  try {
    const call = phoneCheck ? [' — call the mobile first, it is not confirmed yet', ' — كلّم الموبايل الأول، لسه ماتأكدش'] : repeat ? [' — booked this group before and did not pay', ' — حجز الجروب ده قبل كده ومادفعش'] : ['', '']
    const staff = await staffForBooking(bookingId, ['SUPER_ADMIN', 'ADMIN', 'SECRETARY'])
    const way = mode === 'ONLINE' ? ['live online', 'لايف أونلاين'] : mode === 'RECORDED' ? ['recorded', 'مسجل'] : ['at a branch', 'في الفرع']
    await notifyUsers(staff, 'BOOKING_NEW', {
      title: `${review ? 'Booking to approve' : 'New booking'}: ${title.en} (${way[0]})`, message: `${person.firstName} · ${guardian.firstName} ${guardian.lastName} · ${guardian.phoneNumber}${call[0]}`,
      titleAr: `${review ? 'حجز مستني موافقتك' : 'حجز جديد'}: ${title.ar} (${way[1]})`, messageAr: `${person.firstName} · ${guardian.firstName} ${guardian.lastName} · ${guardian.phoneNumber}${call[1]}`, relatedId: bookingId,
    })
  } catch (e) { console.warn('[BOOKING_NOTIFY]', e) }
}

async function tellStaffUnpaidAttending(bookingId: string, partPaid?: number) {
  try {
    const v = await bookingView(bookingId)
    const staff = await staffForBooking(bookingId, ['SUPER_ADMIN', 'ADMIN', 'SECRETARY', 'BRANCH_MANAGER'])
    await notifyUsers(staff, 'BOOKING_NEW', partPaid ? {
      title: `Paid less than the first instalment: ${v?.who ?? ''} — ${v?.course.en ?? ''}`, message: `The seat time ended and only ${partPaid} EGP came in. Decide: collect the rest, more time, or let the seat go.`,
      titleAr: `دفع أقل من أول قسط: ${v?.who ?? ''} — ${v?.course.ar ?? ''}`, messageAr: `مهلة المكان خلصت واللي وصل ${partPaid} ج.م بس. قرّر: تحصيل الباقي، مهلة تانية، أو المكان يفضى.`, relatedId: bookingId,
    } : {
      title: `Unpaid but attending: ${v?.who ?? ''} — ${v?.course.en ?? ''}`, message: 'The seat time ended unpaid, but the student already attends. Decide: Exclude, or give more time.',
      titleAr: `مادفعش وبيحضر: ${v?.who ?? ''} — ${v?.course.ar ?? ''}`, messageAr: 'مهلة المكان خلصت من غير دفع، بس الطالب بيحضر فعلًا. قرّر: استبعاد أو مهلة تانية.', relatedId: bookingId,
    })
  } catch (e) { console.warn('[BOOKING_NOTIFY]', e) }
}

/** "Pay before …": the seat is let go when the hold ends. */
async function remindFamily(bookingId: string, hoursLeft: number) {
  try {
    const v = await bookingView(bookingId)
    const b = await prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { guardianId: true, holdUntil: true } })
    const g = b ? await prisma.guardian.findUnique({ where: { id: b.guardianId }, select: { userId: true } }) : null
    if (!v || !g || !b?.holdUntil) return
    const amount = v.invoice ? v.invoice.total - v.invoice.paid : null
    const when = new Date(b.holdUntil)
    const en = when.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    const ar = when.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    await notifyUsers([g.userId], 'BOOKING_UPDATE', {
      title: `${hoursLeft <= 3 ? 'Last hours' : 'Reminder'}: pay for ${v.who}'s seat in ${v.course.en} before ${en}`,
      message: `${amount != null ? `${amount} EGP. ` : ''}After that time the seat is given to someone else. Pay from My children → Fees.`,
      titleAr: `${hoursLeft <= 3 ? 'آخر ساعات' : 'تذكير'}: ادفع لمكان ${v.who} في ${v.course.ar} قبل ${ar}`,
      messageAr: `${amount != null ? `${amount} ج.م. ` : ''}بعد الميعاد ده المكان بيروح لحد تاني. ادفع من أولادي ← الفواتير.`, relatedId: bookingId,
    })
  } catch (e) { console.warn('[BOOKING_REMIND]', e) }
}

/** C05: reasons are stored "English · عربي" — each message gets its own language only. */
export function half(text: string | null | undefined, lang: 'en' | 'ar'): string | null {
  if (!text) return null
  const i = text.indexOf(' · ')
  if (i < 0) return text
  return (lang === 'en' ? text.slice(0, i) : text.slice(i + 3)).trim() || text
}

async function tellFamily(bookingId: string) {
  try {
    const v = await bookingView(bookingId)
    const b = await prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { guardianId: true } })
    const g = b ? await prisma.guardian.findUnique({ where: { id: b.guardianId }, select: { userId: true } }) : null
    if (!v || !g) return
    await notifyUsers([g.userId], 'BOOKING_UPDATE', {
      title: `${v.course.en} — ${v.who}: ${v.statusText.en}`, message: v.status === 'HOLD' ? 'Pay the first invoice to confirm the seat.' : half(v.reason, 'en') ?? v.statusText.en,
      titleAr: `${v.course.ar} — ${v.who}: ${v.statusText.ar}`, messageAr: v.status === 'HOLD' ? 'ادفع أول فاتورة علشان المكان يتأكد.' : half(v.reason, 'ar') ?? v.statusText.ar, relatedId: bookingId,
    })
  } catch (e) { console.warn('[BOOKING_NOTIFY]', e) }
  // registration د5: confirmed → the passport's first stamp + the welcome card (once; never throws)
  await (await import('@/lib/register/welcome-engine')).onConfirmed(bookingId)
}

/** owner 7/12: the reason a booking of a website account waits (cleared on approval) */
export const PHONE_CHECK_REASON = 'PHONE_CHECK'


/** X01: a SURE / LIKELY match (same name + birth date, or same first name + a family phone) → the merge team of the branch is told. */
async function warnPossibleDuplicate(studentId: string, m: { firstName: string; lastName: string; dateOfBirth: Date }, phone: string, campusId: string) {
  const { findDuplicateStudents } = await import('@/lib/students/duplicates-server')
  const found = (await findDuplicateStudents({ firstName: m.firstName, lastName: m.lastName, dateOfBirth: m.dateOfBirth.toISOString().slice(0, 10), phones: [phone] }, { exceptId: studentId }))
    .filter((c) => c.level === 'SURE' || c.level === 'LIKELY')
  if (!found.length) return 0
  const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
  const list = found.map((c) => `${c.name} (${c.registrationNumber})`).join(', ')
  const name = `${m.firstName} ${m.lastName}`
  return notifyUsers(await usersWithPermission('student_merge', 'create', campusId), 'STUDENT_MERGE', {
    title: 'Booked child may already be registered',
    titleAr: 'طفل اتحجز وممكن يكون متسجل قبل كده',
    message: `A family booked ${name} for the first time; it looks like ${list}. Check the duplicate students page before the first payment.`,
    messageAr: `عيلة حجزت لـ ${name} أول مرة، وشكله نفس ${list}. راجع صفحة «الطلاب المكررين» قبل أول دفع.`,
    relatedId: studentId,
  })
}
