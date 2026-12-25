/**
 * Item 6 batch 6-1-ب (owner 1/12): the fast registration (3 screens) on top of the family booking engine.
 *  - suggest(): the ready cards for one child (age → suitable courses → their first level → groups with seats / online /
 *    recorded), ranked by the owner's order (lib/register/rules.ts).
 *  - register(): a signed-in family or staff at the branch desk (a new family made there never sees a password link,
 *    owner security rule 1/12). Each choice is a normal booking (lib/bookings/engine.ts book()), so codes, holds, seat
 *    locks, waiting list, invoices and the wallet all apply. «Pay at the branch» holds the seat 48 working hours.
 *  - د4 (owner 6/12): visitors never reach here (no groups / prices without an account); cards carry a reason, real seat
 *    numbers, the instructor's first name (S426), installments (S432); «someone recommended us?» (S419).
 */
import { prisma } from '@/lib/prisma'
import { bookableGroupPlaces, partnerOnlyFor } from '@/lib/partners/join'
import { cairoToday } from '@/lib/dates/cairo'
import { packageOffers } from '@/lib/family-packages/engine'
import { publicCatalog, type PublicCourse } from '@/lib/site/courses-store'
import { cyclePrice } from '@/lib/pricing/group-price'
import { effectiveModes } from '@/lib/delivery/modes'
import { groupSeats } from '@/lib/groups/capacity'
import { accountByPhone, addMember, coursesFor, familyOf, staffCreateAccount } from '@/lib/accounts/engine'
import { ageOn, canBook, courseFit } from '@/lib/accounts/rules'
import { canonPhone } from '@/lib/forms/rules'
import { BookingError, book, courseLevels } from '@/lib/bookings/engine'
import { OPEN_STATUSES } from '@/lib/bookings/rules'
import { branchesFor, cityKeyFromText, cityLabel, cityOf } from '@/lib/places/egypt'
import { groupInstructors } from './instructors'
import { branchHoldHours, nextSessionOf, payChoices, rankCards, topCards, withReasons, type Card, type RegisterInput, type Slot } from './rules'

export class RegisterError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

/** Owner 6/12: a partner place switched «open to the public» is offered like a branch (by city); others only by their link. */
const OPEN_PARTNER_PLACE = { kind: 'PARTNER', openToPublic: true }

/** d4 (owner 6/12): only a signed-in family or the branch desk registers — a visitor makes an account first or asks for a call. */
type Actor = { kind: 'FAMILY'; guardianId: string } | { kind: 'STAFF'; userId: string; role?: string }

// ── screen 2: the cards ──────────────────────────────────────────────────────

async function cardsForCourse(c: PublicCourse, partnerId: string | null, today: string, partnerOnly: string | null = null): Promise<Card[]> {
  const level = (await courseLevels(c))[0]
  if (!level) return []
  const modes = effectiveModes({ level: level.allowedModes, course: level.subject?.allowedModes, track: level.subject?.track?.allowedModes }).modes
  const base = { slug: c.slug, title: c.title, levelId: level.id, levelName: level.name, course: level.subject?.name ?? '', perMonth: level.pricingType === 'MONTHLY', ...(c.minAge == null && c.maxAge == null && { ageUnknown: true }) }
  const out: Card[] = []
  if (modes.includes('BRANCH') || modes.includes('ONLINE')) {
    const groups = await prisma.classSection.findMany({
      where: {
        levelId: level.id, status: 'ACTIVE', isActive: true, kind: 'GROUP',
        OR: bookableGroupPlaces(partnerId, partnerOnly), // W20 (owner 15/12): a partner-link family sees only its partner's places
      },
      select: { id: true, className: true, sectionName: true, scheduleSlots: true, startDate: true, priceOverride: true, installmentsAllowed: true, campus: { select: { id: true, name: true, kind: true } } },
      take: 40,
    })
    for (const g of groups) {
      const online = g.campus.kind === 'ONLINE'
      if (online ? !modes.includes('ONLINE') : !modes.includes('BRANCH')) continue
      const seats = await groupSeats(g.id)
      const slots: Slot[] = Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as Slot[]).filter((x) => typeof x?.dayOfWeek === 'number' && typeof x?.time === 'string').map((x) => ({ dayOfWeek: x.dayOfWeek, time: x.time })) : []
      const startDate = g.startDate ? g.startDate.toISOString().slice(0, 10) : null
      out.push({
        ...base, key: `${c.slug}:${g.id}`, mode: online ? 'ONLINE' : 'BRANCH', groupId: g.id, groupName: [g.className, g.sectionName].filter(Boolean).join(' '),
        campusId: g.campus.id, campusName: g.campus.name, ...(g.campus.kind === 'PARTNER' ? { partnerPlace: true } : {}), slots, startDate, nextSession: nextSessionOf(slots, startDate, today, new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())),
        free: seats.free, full: seats.full, price: await cyclePrice(level, g.campus.id, g.priceOverride), installments: g.installmentsAllowed, packages: await packageOffers(g.id),
      })
    }
  }
  if (modes.includes('RECORDED')) {
    const r = await prisma.recordedCourse.findFirst({ where: { levelId: level.id, isActive: true } })
    if (r?.oneTimePrice != null || (r?.subscriptionPrice != null && r?.subscriptionDays)) {
      const sub = r!.subscriptionPrice != null && r!.subscriptionDays
      out.push({
        ...base, key: `${c.slug}:rec`, mode: 'RECORDED', groupId: null, groupName: null, campusId: null, campusName: null, slots: [], startDate: null, nextSession: null,
        free: null, full: false, price: Number(sub ? r!.subscriptionPrice : r!.oneTimePrice), plan: sub ? 'SUBSCRIPTION' : 'ONE_TIME', days: sub ? r!.subscriptionDays : null,
      })
    }
  }
  // nothing with a seat (and no recorded way): offer the waiting list of the soonest full group
  if (out.length && out.every((x) => x.mode !== 'RECORDED' && (x.full || (x.free != null && x.free <= 0)))) {
    const soonest = rankCards(out)[0]
    out.push({ ...soonest, key: `${soonest.key}:wait`, waiting: true })
  }
  return out
}

/** The cards for one child: by age (a visitor) or by the family's own rules (a known child: opened courses, already learning). */
export async function suggest(q: { dob?: string | null; age?: number | null; guardianId?: string | null; person?: string | null; campusId?: string | null; slug?: string | null; partnerId?: string | null; byCity?: boolean; showAll?: boolean }) {
  // W20: only the family itself is held to its partner's places (the desk books anywhere, owner 12/12)
  const partnerOnly = q.byCity ? await partnerOnlyFor(q.partnerId) : null
  const today = cairoToday()
  let courses: PublicCourse[]
  let age: number | null = null
  let enrolled: PublicCourse[] = [] // the courses this child learns in now
  let waiting: PublicCourse[] = [] // booked already, waiting for TechNova / the payment (final test 14/12: the screen said «no course is open for this age»)
  if (q.guardianId && q.person) {
    const person = (await familyOf(q.guardianId)).find((p) => p.key === q.person)
    if (!person) throw new RegisterError('NOT_FOUND', 'Not in the family · مش في العيلة', 404)
    age = person.age
    const mine = (await coursesFor(q.guardianId, person)).courses
    courses = mine.filter((c) => canBook(c.fit))
    enrolled = mine.filter((c) => c.fit === 'ENROLLED')
    // S901 (owner 12/12): a course this child already has an open booking for is not offered again (book() would refuse it at the end)
    const openSlugs = new Set((await prisma.courseBooking.findMany({
      where: { guardianId: q.guardianId, status: { in: OPEN_STATUSES }, OR: [...(person.memberId ? [{ memberId: person.memberId }] : []), ...(person.studentId ? [{ studentId: person.studentId }] : [])] },
      select: { listingSlug: true },
    })).map((b) => b.listingSlug))
    if (person.memberId || person.studentId) { waiting = courses.filter((c) => openSlugs.has(c.slug)); courses = courses.filter((c) => !openSlugs.has(c.slug)) }
  } else {
    if (!q.dob && q.age == null) throw new RegisterError('INVALID', 'Choose the date of birth · اختار تاريخ الميلاد')
    age = q.dob ? ageOn(q.dob, today) : q.age!
    if (age < 2 || age > 90) throw new RegisterError('INVALID', 'Check the date of birth · راجع تاريخ الميلاد')
    courses = (await publicCatalog()).filter((c) => canBook(courseFit(c, age, [])))
  }
  // 13/12: the owner closed the booking button, or keeps the course off the website (a visitor has no account yet)
  courses = courses.filter((c) => c.control.button === 'BOOK' && (c.control.website || !q.byCity || !!q.guardianId))
  if (q.slug) courses = courses.filter((c) => c.slug === q.slug)
  // TechNova branches first, then partner places open to the public (owner 6/12)
  // S879 (owner 12/12): a place with no group at all (the «TechNova Company» record) is not offered as a branch
  const branches = await prisma.campus.findMany({ where: { isActive: true, OR: partnerOnly ? [{ kind: 'PARTNER', partnerId: partnerOnly }] : [{ kind: 'MAIN' }, OPEN_PARTNER_PLACE], classSections: { some: { isActive: true } } }, select: { id: true, name: true, kind: true, governorate: true, city: true }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] })
  // Registration د1 (owner 6/12): a family sees the branches of its city; no branch there = online / recorded only
  // (+ «tell me when you open here»). A partner-link family keeps its partner's places; staff at the desk see everything.
  let area: { city: string | null; covered: boolean; branchIds: string[] } | null = null
  // (no branch has its city set yet = the feature is not set up: every branch shows, as before)
  if (q.byCity && q.guardianId && !q.partnerId && branches.some((b) => b.city)) {
    const g = await prisma.guardian.findUnique({ where: { id: q.guardianId }, select: { city: true } })
    // an old account with no city (or a city not in the list) sees every branch, as before
    const key = cityOf(g?.city) ? g!.city! : cityKeyFromText(g?.city)
    if (key) {
      const { inCity, covered } = branchesFor(branches, key)
      area = { city: key, covered, branchIds: inCity.map((b) => b.id) }
    }
  }
  let all = rankCards((await Promise.all(courses.map((c) => cardsForCourse(c, q.partnerId ?? null, today, partnerOnly)))).flat(), { campusId: q.campusId || area?.branchIds[0] || null })
  if (area && !q.showAll) all = all.filter((c) => c.mode !== 'BRANCH' || (area!.covered && area!.branchIds.includes(c.campusId ?? '')))
  all = withReasons(all, { siblingGroupIds: q.guardianId ? await siblingGroups(q.guardianId, q.person ?? null) : [], campusId: q.campusId || area?.branchIds[0] || null })
  // S426: the instructor's first name (+ photo when allowed) — suggest() is only reached signed in (family / desk / a family's test result)
  const teachers = await groupInstructors([...new Set(all.map((c) => c.groupId).filter(Boolean) as string[])])
  all = all.map((c) => ({ ...c, instructor: c.groupId ? teachers.get(c.groupId) ?? null : null }))
  return {
    age,
    top: topCards(all),
    all,
    courses: courses.map((c) => ({ slug: c.slug, title: c.title, minAge: c.minAge, maxAge: c.maxAge })),
    enrolled: enrolled.map((c) => ({ slug: c.slug, title: c.title })),
    waiting: waiting.map((c) => ({ slug: c.slug, title: c.title })),
    branches: area && !q.showAll ? branches.filter((b) => area!.branchIds.includes(b.id)) : branches,
    area,
  }
}

/** d4: the groups the person's brothers and sisters learn in now (for the «same group as his brother» reason). */
async function siblingGroups(guardianId: string, /** null = a new child typed in now: everybody in the family is a brother / sister (B45, 14/12) */ personKey: string | null): Promise<string[]> {
  const others = (await familyOf(guardianId)).filter((p) => p.key !== personKey)
  const ids = others.filter((p) => p.studentId).map((p) => p.studentId!)
  const memberIds = others.filter((p) => p.memberId).map((p) => p.memberId!)
  if (!ids.length && !memberIds.length) return []
  // B45 (12/12): a brother booked a minute ago (waiting for confirmation / payment) counts too, not only ACTIVE enrolments
  const [rows, booked] = await Promise.all([
    ids.length ? prisma.studentEnrollment.findMany({ where: { studentId: { in: ids }, status: 'ACTIVE' }, select: { classSectionId: true } }) : [],
    prisma.courseBooking.findMany({
      where: { guardianId, status: { in: [...OPEN_STATUSES, 'CONFIRMED'] }, classSectionId: { not: null }, OR: [...(ids.length ? [{ studentId: { in: ids } }] : []), ...(memberIds.length ? [{ memberId: { in: memberIds } }] : [])] },
      select: { classSectionId: true },
    }),
  ])
  return [...new Set([...rows, ...booked].map((r) => r.classSectionId).filter(Boolean) as string[])]
}

// ── screen 3: register ───────────────────────────────────────────────────────

const guardianRow = (id: string) => prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })

/** Staff at the desk: the family of a mobile (children listed) — never for visitors. */
export async function familyByPhone(phone: string) {
  const p = canonPhone(phone)
  if (!p) return null
  const g = await accountByPhone(p)
  if (!g) return null
  const people = await familyOf(g.id)
  return { guardianId: g.id, name: `${g.firstName} ${g.lastName}`, people: people.map((x) => ({ key: x.key, firstName: x.firstName, lastName: x.lastName, age: x.age, registrationNumber: x.registrationNumber })) }
}

/** S419: the referrer (code or mobile) must exist and not be this family; an existing referrer is never replaced. */
async function keepReferrer(guardianId: string, codeOrPhone: string) {
  const { findReferrer } = await import('@/lib/referrals/engine')
  const ref = await findReferrer(codeOrPhone)
  if (!ref) throw new RegisterError('BAD_REFERRAL', 'No family with this referral code or mobile — check it or leave it empty · مالقيناش عيلة بالكود أو الموبايل ده — راجعه أو سيبه فاضي')
  if (ref.id === guardianId) throw new RegisterError('BAD_REFERRAL', 'You cannot recommend yourself · ماينفعش ترشّح نفسك')
  await prisma.guardian.updateMany({ where: { id: guardianId, OR: [{ referredBy: null }, { referredBy: '' }] }, data: { referredBy: ref.referralCode ?? codeOrPhone.trim() } })
}

export async function register(actor: Actor, v: RegisterInput) {
  // 1. the family
  let guardianId: string
  let made = false
  if (actor.kind === 'FAMILY') guardianId = actor.guardianId
  else if (actor.kind === 'STAFF' && v.guardianId) guardianId = v.guardianId
  else {
    if (!v.parent) throw new RegisterError('INVALID', 'Write the parent\'s name and mobile · اكتب اسم ولي الأمر والموبايل')
    const phone = canonPhone(v.parent.phone)
    if (!phone) throw new RegisterError('BAD_PHONE', 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
    const old = await accountByPhone(phone)
    if (old) guardianId = old.id
    else {
      const acc = await staffCreateAccount(actor.kind === 'STAFF' ? actor.userId : null, {
        who: v.parent.who, firstName: v.parent.firstName, lastName: v.parent.lastName, phone, email: v.parent.email || null, city: v.parent.city || null, members: [],
      } as never, 'STAFF')
      guardianId = acc.guardianId
      made = true
      // owner 7/12: a visitor's new account (not the branch desk) waits for the branch to call the mobile before its first booking
      if (actor.kind !== 'STAFF') await prisma.guardian.update({ where: { id: guardianId }, data: { phoneCheckNeeded: true } })
    }
  }
  const g = await guardianRow(guardianId)
  if (!g) throw new RegisterError('NOT_FOUND', 'Family not found', 404)

  // 2. the children: an existing one, or a new member of the family
  const { sameChild, askBirthDate } = await import('@/lib/accounts/same-child')
  const family = await familyOf(guardianId)
  const keys: string[] = []
  for (const c of v.children) {
    if (c.person) {
      // a child picked before it became a student keeps working (m:<member> → its s:<student> key)
      const p = family.find((x) => x.key === c.person || (c.person!.startsWith('m:') && x.memberId === c.person!.slice(2)))
      if (!p) throw new RegisterError('NOT_FOUND', 'Not in the family · مش في العيلة', 404)
      keys.push(p.key)
      continue
    }
    // S1391: the same first name in this family = the same child; another birth date is checked by the office
    const same = sameChild(family, { firstName: c.firstName!, dob: c.dob! })
    if (same) {
      keys.push(same.person.key)
      if (same.doubt) await askBirthDate(guardianId, same.person, c.dob!, v.choices.find((x) => x.campusId)?.campusId ?? null)
      continue
    }
    const m = await addMember(guardianId, { firstName: c.firstName!, lastName: c.lastName?.trim() || g.lastName, dob: c.dob!, gender: c.gender!, school: null, experience: null, health: c.health })
    keys.push(`m:${m.id}`)
  }

  // S419: «someone recommended us?» — kept on the family (the first referrer stays); studentFor() links it when a child becomes a student
  if (v.referredBy) await keepReferrer(guardianId, v.referredBy)

  // S432: a family pays at the branch only when every choice is a branch group (the desk is always at the branch)
  if (v.pay === 'BRANCH' && !payChoices(actor.kind, v.choices.map((c) => ({ mode: c.mode! }))).includes('BRANCH')) throw new RegisterError('INVALID', 'Online / recorded courses are paid from the account · الأونلاين والمسجّل بيتدفعوا من الحساب')

  // 3. one normal booking per choice
  const holdHours = v.pay === 'BRANCH' ? branchHoldHours(new Date(), (await registerSettings()).holdWorkingHours, (await (await import('@/lib/crm/engine')).crmSettings()).workHours) : undefined
  const source = actor.kind === 'STAFF' ? 'BRANCH_DESK' : 'REGISTER'
  const results: { child: number; ok: boolean; bookingId?: string; studentId?: string | null; status?: string; error?: string }[] = []
  for (const ch of v.choices) {
    try {
      const b = await book(g, { person: keys[ch.child], slug: ch.slug, mode: ch.mode, groupId: ch.groupId ?? null, campusId: ch.campusId ?? null, plan: ch.plan ?? null, packageId: ch.packageId ?? null, packagePlan: ch.packagePlan ?? null, code: v.code ?? null, experience: ch.experience ?? null, link: null, agree: true }, { holdHours, source, campaign: v.source ?? null })
      let row = b as unknown as { id?: string; status?: string; studentId?: string | null }
      // training note 2 (16/12): the front desk is WITH the family — a desk booking that would wait for «TechNova confirms»
      // is approved at once when the person at the desk may approve bookings (no second trip to Family accounts → Bookings)
      if (actor.kind === 'STAFF' && actor.role && row?.id && row.status === 'REVIEW') {
        const { checkPermission } = await import('@/lib/rbac')
        if (checkPermission(actor.role as never, 'family_accounts' as never, 'update')) {
          const { decide } = await import('@/lib/bookings/engine')
          row = ((await decide({ id: actor.userId, role: actor.role }, row.id, 'APPROVE').catch((e) => { console.warn('[REGISTER] desk approve', e); return null })) as unknown as typeof row) ?? row
        }
      }
      results.push({ child: ch.child, ok: true, bookingId: row?.id, status: row?.status, ...(actor.kind === 'STAFF' ? { studentId: row?.studentId ?? null } : {}) })
    } catch (e) {
      results.push({ child: ch.child, ok: false, error: e instanceof BookingError || e instanceof Error ? e.message : 'Error' })
    }
  }

  // S1106 (owner 16/12): One-to-One children (desk only) become students at the desk's own place; the desk then opens the
  // One-to-One booking screen for them (instructor + weekly time are chosen there)
  const oneToOne: { child: number; studentId: string }[] = []
  if (v.oneToOne?.length) {
    if (actor.kind !== 'STAFF') throw new RegisterError('INVALID', 'One-to-One is booked at the branch · الـOne-to-One بيتحجز من الفرع', 403)
    const { loadPlaces } = await import('@/lib/places/server')
    const pl = await loadPlaces({ id: actor.userId, role: actor.role ?? 'SECRETARY' } as never)
    const campusId = pl.primary ?? pl.campusIds[0] ?? (await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, select: { id: true } }))?.id
    if (!campusId) throw new RegisterError('INVALID', 'No branch for this account · مفيش فرع للحساب ده', 409)
    const { studentFor } = await import('@/lib/bookings/engine')
    const fam = await familyOf(guardianId)
    for (const c of [...new Set(v.oneToOne)]) {
      const person = fam.find((p) => p.key === keys[c] || (keys[c].startsWith('m:') && p.memberId === keys[c].slice(2)))
      if (person) oneToOne.push({ child: c, studentId: await studentFor(person, g as never, campusId, false) })
    }
  }

  // nothing booked: the account stays (registration د1, owner 6/12 — «الحساب مايتمسحش»); the CRM file below follows it up
  const none = !results.some((r) => r.ok) && !oneToOne.length

  // 4. the CRM file of this mobile (6-4) — the journey follows the bookings by itself
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    await touchContact({ kind: v.parent?.who === 'SELF' ? 'STUDENT' : 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, source: v.source || source, children: v.children.map((c) => ({ firstName: c.firstName })), event: { kind: 'FORM', refType: 'REGISTER', refId: guardianId, note: none ? results.map((r) => r.error).filter(Boolean).join(' / ').slice(0, 500) : undefined }, byUserId: actor.kind === 'STAFF' ? actor.userId : null })
  } catch (e) { console.warn('[REGISTER_CRM]', e) }

  if (!none) await (await import('./funnel')).markFinished(v.sid).catch(() => null)
  if (none) throw new RegisterError('NOT_BOOKED', results[0]?.error ?? 'Nothing was booked · محصلش حجز')
  // S427 «register with a friend»: the family's referral code to share (only while referrals give something)
  const refCode = actor.kind === 'FAMILY' ? await (await import('@/lib/referrals/engine')).shareableReferralCode(guardianId) : null
  return { guardianId, newAccount: made, pay: v.pay, holdHours: holdHours ?? null, results, people: keys, refCode, oneToOne }
}


// ── the editable sentences + hold hours (owner 1/12) ─────────────────────────

const SETTINGS_KEY = 'register.settings'
export async function registerSettings() {
  const { getSetting } = await import('@/lib/settings/app-settings')
  const { mergeSettings, DEFAULT_REGISTER_SETTINGS } = await import('./settings')
  return mergeSettings(await getSetting(SETTINGS_KEY, DEFAULT_REGISTER_SETTINGS))
}
export async function saveRegisterSettings(userId: string, patch: { holdWorkingHours?: number; offerHours?: number; priceHoldDays?: number; texts?: Partial<Record<string, { en: string; ar: string }>> }) {
  const { setSetting } = await import('@/lib/settings/app-settings')
  const { mergeSettings } = await import('./settings')
  const cur = await registerSettings()
  const next = mergeSettings({ holdWorkingHours: patch.holdWorkingHours ?? cur.holdWorkingHours, offerHours: patch.offerHours ?? cur.offerHours, priceHoldDays: patch.priceHoldDays ?? cur.priceHoldDays, texts: { ...cur.texts, ...(patch.texts ?? {}) } as never })
  await setSetting(SETTINGS_KEY, next, userId)
  return next
}


// ── Registration د1 (owner 6/12): «tell me when you open here» + the quick «we call you» ─────────────

/** Add a tag to the CRM file (kept as a set). */
async function tagContact(contactId: string | null, tag: string) {
  if (!contactId) return
  const c = await prisma.crmContact.findUnique({ where: { id: contactId }, select: { tags: true } })
  const tags = Array.from(new Set([...(Array.isArray(c?.tags) ? (c!.tags as string[]) : []), tag]))
  await prisma.crmContact.update({ where: { id: contactId }, data: { tags } })
}

/** A family whose city has no branch asks to be told when one opens: tag WAIT_CITY:<city> (counted per city in the CRM). */
export async function notifyWhenOpen(guardianId: string) {
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { firstName: true, lastName: true, phoneNumber: true, city: true } })
  if (!g) throw new RegisterError('NOT_FOUND', 'Family not found', 404)
  if (!g.city) throw new RegisterError('NO_CITY', 'Add your city first · اكتب مدينتك الأول')
  const { touchContact } = await import('@/lib/crm/engine')
  const id = await touchContact({ name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, source: 'REGISTER', event: { kind: 'NOTE', refType: 'WAIT_CITY', note: `Wants a branch in ${cityLabel(g.city, false)} · عايز فرع في ${cityLabel(g.city, true)}` } })
  await tagContact(id, `WAIT_CITY:${g.city}`)
  return { ok: true, city: g.city }
}

/** The quick registration: name + mobile + city (+ child's age) → CRM file + a call from the secretary in working hours. */
export async function quickCallback(v: QuickInput) {
  const phone = canonPhone(v.phone)
  if (!phone) throw new RegisterError('BAD_PHONE', 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  const { touchContact, crmSettings } = await import('@/lib/crm/engine')
  const before = await prisma.crmContact.findUnique({ where: { phone }, select: { id: true, ownerId: true, firstDueAt: true } })
  const branches = await prisma.campus.findMany({ where: { isActive: true, kind: 'MAIN' }, select: { id: true, governorate: true, city: true } })
  // final test 12/12: no branch has its city set yet = the city feature is not set up (same rule as suggest()):
  // never tell the family «no branch in your city» or tag WAIT_CITY then
  const cityReady = branches.some((b) => b.city)
  const found = branchesFor(branches, v.city)
  const inCity = found.inCity
  const covered = cityReady ? found.covered : true
  const where = cityLabel(v.city, true) || v.city
  const note = [`طلب مكالمة · Call-back request`, `${where}${v.childAge ? ` · سن الطفل ${v.childAge}` : ''}`, v.note?.trim() || null].filter(Boolean).join(' — ').slice(0, 500)
  const id = await touchContact({ kind: v.who === 'SELF' ? 'STUDENT' : 'FAMILY', name: v.name.trim(), phone, campusId: inCity[0]?.id ?? null, source: v.source || 'CALLBACK', event: { kind: 'FORM', refType: 'CALLBACK', note } })
  if (!covered) await tagContact(id, `WAIT_CITY:${v.city}`)
  // an old file gets the request too: the owner of the file is told now and must call within the first-contact time
  if (before && id) {
    const s = await crmSettings()
    const { addWorkingHours } = await import('@/lib/crm/journey')
    await prisma.crmContact.update({ where: { id }, data: { firstDueAt: addWorkingHours(new Date(), s.firstContactHours, s.workHours) } }).catch(() => null)
    if (before.ownerId) {
      const { notifyUsers } = await import('@/lib/notifications/events')
      await notifyUsers([before.ownerId], 'CRM_LEAD', { title: `Call-back request: ${v.name}`, message: 'They asked us to call them', titleAr: `طلب مكالمة: ${v.name}`, messageAr: 'طلبوا إننا نكلمهم', relatedId: id }).catch(() => null)
    }
  }
  return { ok: true, covered }
}
export type QuickInput = { name: string; phone: string; governorate: string; city: string; childAge?: number | null; who?: 'PARENT' | 'SELF'; note?: string | null; source?: string | null }
