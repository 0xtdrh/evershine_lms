/**
 * Item 6 batch 6-7-أ (owner 1/12): the gift course for NEW families (server). Rules: ./gift.ts. Built on 9-ب (open recorded
 * course): the same enrolment (free, no invoice), lessons, protected videos, progress, report.
 *  - A family with an account, child not booked yet: «gift for <child>» card → the child becomes a student and opens it (S72).
 *  - A website visitor: a small form → a family account (no password link on the page) + a CRM file + a task (S87).
 *  - Seats for new families + countdown (S88); finishing → a one-time discount code (S85) + the placement test link (S89).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday, arDay } from '@/lib/dates/cairo'
import { ageOn } from '@/lib/accounts/rules'
import { forChild, notifyFamilies } from '@/lib/notifications/events'
import { canonPhone } from '@/lib/forms/rules'
import { enrol, progressOf, RecordedError } from './engine'
import { KIND_RECORDED } from './rules'
import { GIFT_PROBLEM_TEXT, giftEndsAt, giftProblem, rewardFor, seatsLeft } from './gift'

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
type Course = Awaited<ReturnType<typeof prisma.recordedCourse.findMany>>[number]
const facts = (c: Course) => ({ openToAll: c.openToAll, isActive: c.isActive, giftForProspects: c.giftForProspects, oneTimePrice: num(c.oneTimePrice), subscriptionPrice: num(c.subscriptionPrice), openMinAge: c.openMinAge, openMaxAge: c.openMaxAge, openFrom: c.openFrom, openUntil: c.openUntil, giftSeats: c.giftSeats })
const err = (p: keyof typeof GIFT_PROBLEM_TEXT, status = 409) => new RecordedError(`${GIFT_PROBLEM_TEXT[p].en} · ${GIFT_PROBLEM_TEXT[p].ar}`, status, p)

async function giftCourses() {
  const cs = await prisma.recordedCourse.findMany({ where: { openToAll: true, isActive: true, giftForProspects: true } })
  const levels = await prisma.level.findMany({ where: { id: { in: cs.map((c) => c.levelId) } }, select: { id: true, name: true, numberOfSessions: true, subject: { select: { name: true } } } })
  const used = await prisma.giftClaim.groupBy({ by: ['levelId'], where: { levelId: { in: cs.map((c) => c.levelId) } }, _count: { _all: true } })
  return cs.map((c) => {
    const l = levels.find((x) => x.id === c.levelId)
    const u = used.find((x) => x.levelId === c.levelId)?._count._all ?? 0
    return { c, used: u, title: l ? `${l.subject?.name ?? ''} — ${l.name}` : '', lessons: l?.numberOfSessions ?? null }
  })
}
const shape = (g: Awaited<ReturnType<typeof giftCourses>>[number]) => ({ levelId: g.c.levelId, title: g.title, lessons: g.lessons, minAge: g.c.openMinAge, maxAge: g.c.openMaxAge, seatsLeft: seatsLeft(g.c, g.used), endsAt: giftEndsAt(g.c.openUntil), rewardPercent: g.c.giftRewardPercent })

/** Website: the gift courses open now for new families. */
export async function publicGifts() {
  const now = new Date()
  // a full gift stays on the page with «0 seats left» (S88: people see it was wanted)
  return (await giftCourses()).filter((g) => { const p = giftProblem(facts(g.c), null, g.used, now); return p === null || p === 'AGE' || p === 'FULL' }).map(shape)
}

/** Family account: for each child not learning yet, the gifts it may open + the ones it already opened. */
export async function familyGifts(guardianId: string) {
  const { familyOf } = await import('@/lib/accounts/engine')
  const people = await familyOf(guardianId)
  const gifts = await giftCourses()
  const claims = await prisma.giftClaim.findMany({ where: { guardianId } })
  const out = []
  for (const p of people) {
    const learning = p.studentId ? await prisma.studentEnrollment.count({ where: { studentId: p.studentId, status: 'ACTIVE', classSection: { kind: { not: KIND_RECORDED } } } }) : 0
    const items = []
    for (const g of gifts) {
      const claim = claims.find((c) => c.levelId === g.c.levelId && ((p.memberId && c.memberId === p.memberId) || (p.studentId && c.studentId === p.studentId)))
      if (claim?.studentId) {
        const grp = await prisma.studentEnrollment.findFirst({ where: { studentId: claim.studentId, classSection: { kind: KIND_RECORDED, levelId: g.c.levelId } }, select: { classSectionId: true } })
        const progress = grp ? await progressOf(claim.studentId, grp.classSectionId).catch(() => null) : null
        items.push({ ...shape(g), opened: true, progress: progress?.pct ?? 0, rewardCode: claim.rewardCode, testSlug: g.c.giftTestSlug })
      } else if (!learning && giftProblem(facts(g.c), p.age, g.used) === null) items.push({ ...shape(g), opened: false, progress: 0, rewardCode: null, testSlug: null })
    }
    if (items.length) out.push({ person: p.key, firstName: p.firstName, age: p.age, studentId: p.studentId, items })
  }
  return out
}

/** S72: the family opens the gift for a child: the child becomes a student (first time) and is enrolled free. */
export async function openGift(guardianId: string, personKey: string, levelId: string) {
  // hunt 8/12: two taps at the same moment = one enrolment and one gift counted
  const { withNamedLock } = await import('@/lib/db/named-lock')
  // S1326: the seat limit is for the whole course, so the lock is per course (two families at once never pass the last seat)
  return withNamedLock(`gift:${levelId}`, () => openGiftNow(guardianId, personKey, levelId), () => { throw new RecordedError('Opening… try again in a moment · بيتفتح… جرّب كمان شوية', 409, 'BUSY') })
}

async function openGiftNow(guardianId: string, personKey: string, levelId: string) {
  const { familyOf } = await import('@/lib/accounts/engine')
  const person = (await familyOf(guardianId)).find((p) => p.key === personKey)
  if (!person) throw new RecordedError('Not in your family · مش في عيلتك', 404, 'NOT_FOUND')
  const g = (await giftCourses()).find((x) => x.c.levelId === levelId)
  if (!g) throw err('OFF')
  const mine = await prisma.giftClaim.findFirst({ where: { guardianId, levelId, OR: [...(person.memberId ? [{ memberId: person.memberId }] : []), ...(person.studentId ? [{ studentId: person.studentId }] : [])] } })
  if (mine?.studentId) return { studentId: mine.studentId, already: true }
  // security review 2 (9/12): the same rule as the family's list — a child already in a group does not get the gift through the API
  if (person.studentId && await prisma.studentEnrollment.count({ where: { studentId: person.studentId, status: 'ACTIVE', classSection: { kind: { not: KIND_RECORDED } } } })) throw err('LEARNING')
  const p = giftProblem(facts(g.c), person.age, g.used)
  if (p) throw err(p)
  const guardian = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })
  if (!guardian) throw new RecordedError('Family not found', 404, 'NOT_FOUND')
  const { onlineCampusId, studentFor } = await import('@/lib/bookings/engine')
  const campusId = (person.studentId ? (await prisma.student.findUnique({ where: { id: person.studentId }, select: { campusId: true } }))?.campusId : null) ?? (await onlineCampusId())
  if (!campusId) throw new RecordedError('Online learning is not set up yet · التعلم أونلاين لسه مش جاهز', 409, 'NO_PLACE')
  const studentId = await studentFor(person, guardian, campusId, true)
  const actor = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!actor) throw new RecordedError('Cannot open the course now · مش قادرين نفتح الكورس دلوقتي', 409)
  await enrol({ id: actor.id, role: 'SUPER_ADMIN' } as never, { studentId, campusId, levelId, plan: 'ONE_TIME' }, { openCourse: true })
  if (mine) await prisma.giftClaim.update({ where: { id: mine.id }, data: { studentId, status: 'OPEN' } })
  else await prisma.giftClaim.create({ data: { levelId, guardianId, memberId: person.memberId, studentId, childName: person.firstName, source: 'ACCOUNT' } })
  await crm(guardianId, 'GIFT_START', `🎁 ${g.title}`)
  return { studentId, already: false }
}

/** S87: a website visitor asks for the gift: family account (staff send the link after a call) + CRM + a task. */
export async function requestGift(levelId: string, v: { firstName: string; lastName: string; phone: string; childName: string; dob: string; gender: 'MALE' | 'FEMALE'; source?: string | null }) {
  const g = (await giftCourses()).find((x) => x.c.levelId === levelId)
  if (!g) throw err('OFF')
  const age = ageOn(v.dob, cairoToday())
  const p = giftProblem(facts(g.c), age, g.used)
  if (p) throw err(p)
  const phone = canonPhone(v.phone)
  if (!phone) throw new RecordedError('Enter a valid mobile number · اكتب رقم موبايل صحيح', 400, 'BAD_PHONE')
  const { accountByPhone, staffCreateAccount } = await import('@/lib/accounts/engine')
  if (await accountByPhone(phone)) throw new RecordedError('This mobile already has a family account: sign in and open the gift from «My children» · الموبايل ده عليه حساب: ادخل وافتح الهدية من «أولادي»', 409, 'HAS_ACCOUNT')
  const acc = await staffCreateAccount(null, { who: 'PARENT', firstName: v.firstName, lastName: v.lastName, phone, members: [{ firstName: v.childName, lastName: v.lastName, dob: v.dob, gender: v.gender }] } as never, 'WEBSITE')
  // owner 7/12: every account made from the website waits for the branch to check the mobile (like /signup) — nobody proved this number
  await prisma.guardian.update({ where: { id: acc.guardianId }, data: { phoneCheckNeeded: true } as never })
  const member = await prisma.familyMember.findFirst({ where: { guardianId: acc.guardianId }, select: { id: true } })
  await prisma.giftClaim.create({ data: { levelId, guardianId: acc.guardianId, memberId: member?.id ?? null, childName: v.childName, source: 'WEBSITE', status: 'REQUESTED' } })
  const cid = await crm(acc.guardianId, 'GIFT_START', `🎁 ${g.title} (website)`, v.source || 'GIFT')
  if (cid) await prisma.crmTask.create({ data: { contactId: cid, title: 'Send the family account link so they open the gift course · ابعت لينك حساب العيلة علشان يفتحوا الكورس الهدية', dueAt: new Date(Date.now() + 2 * 3_600_000) } })
  return { ok: true }
}

async function crm(guardianId: string, kind: 'GIFT_START' | 'GIFT_DONE', note: string, source?: string) {
  try {
    const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { phoneNumber: true, firstName: true, lastName: true } })
    if (!g) return null
    const { touchContact } = await import('@/lib/crm/engine')
    return await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, source: source ?? null, event: { kind, refType: 'GIFT', note } })
  } catch (e) { console.warn('[GIFT_CRM]', e); return null }
}

/** S85: children who finished a gift get their one-time code (daily job + when the family looks). */
export async function giftRewards(guardianId?: string) {
  const claims = await prisma.giftClaim.findMany({ where: { studentId: { not: null }, rewardAt: null, ...(guardianId ? { guardianId } : {}) }, take: 500 })
  let given = 0
  for (const c of claims) {
    const course = await prisma.recordedCourse.findUnique({ where: { levelId: c.levelId } })
    if (!course) continue
    const grp = await prisma.studentEnrollment.findFirst({ where: { studentId: c.studentId!, classSection: { kind: KIND_RECORDED, levelId: c.levelId } }, select: { classSectionId: true } })
    const pr = grp ? await progressOf(c.studentId!, grp.classSectionId).catch(() => null) : null
    if (!pr || pr.pct < 100) continue
    // S1326: the daily job and the family's screen may run at the same moment — only the one that claims the row makes a code
    const claimed = await prisma.giftClaim.updateMany({ where: { id: c.id, rewardAt: null }, data: { rewardAt: new Date() } })
    if (claimed.count !== 1) continue
    // S1331: a gift that came from an event follows the discount of that event (its own code, message and follow-up)
    if (c.source === 'EVENT') {
      const r = await (await import('@/lib/events/guest-passport')).finishCourseGift(c)
      if (r) { await prisma.giftClaim.update({ where: { id: c.id }, data: { rewardCode: r.code } }); given++; continue }
    }
    const reward = rewardFor(course.giftRewardPercent, course.giftRewardDays, cairoToday())
    let code: string | null = null
    if (reward) {
      const actor = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
      const { createBatch } = await import('@/lib/site/codes-store')
      const scope = course.upsellLevelId ? 'LEVEL' : 'ANY'
      const made = await createBatch(actor!.id, { batch: 'GIFT', count: 1, kind: 'PERCENT', value: reward.percent, duration: 'FIRST_CYCLE', scope, scopeIds: course.upsellLevelId ? [course.upsellLevelId] : [], maxUses: 1, expiresAt: reward.expiresAt, note: `Gift reward · ${c.childName ?? ''}`.slice(0, 200), unlocks: false } as never)
      code = made.codes[0] ?? null
    }
    await prisma.giftClaim.update({ where: { id: c.id }, data: { rewardCode: code } })
    await crm(c.guardianId, 'GIFT_DONE', `🏁 ${code ?? ''}`)
    await notifyFamilies([c.studentId!], 'GIFT_COURSE', (s) => ({
      title: `${s.firstName} finished the gift course 🎉`, message: code && reward ? `Your code ${code}: ${reward.percent}% off until ${reward.expiresAt}` : 'Well done!',
      titleAr: `${s.firstName} ${forChild(s, 'خلّص', 'خلّصت')} الكورس الهدية 🎉`, messageAr: code && reward ? `كودك ${code}: خصم ${reward.percent}% لحد ${arDay(reward.expiresAt)}` : 'برافو!', relatedId: c.id,
    }))
    given++
  }
  return { given }
}

/** Staff: the gift's numbers — started from accounts / asked from the website / finished / booked after. */
export async function giftReport(levelId: string) {
  const claims = await prisma.giftClaim.findMany({ where: { levelId }, orderBy: { createdAt: 'desc' } })
  const course = await prisma.recordedCourse.findUnique({ where: { levelId }, select: { upsellLevelId: true } })
  let booked = 0
  for (const c of claims) if (c.studentId && course?.upsellLevelId && (await prisma.studentEnrollment.count({ where: { studentId: c.studentId, classSection: { levelId: course.upsellLevelId } } }))) booked++
  return { total: claims.length, fromAccounts: claims.filter((c) => c.source === 'ACCOUNT').length, fromWebsite: claims.filter((c) => c.source === 'WEBSITE').length, finished: claims.filter((c) => c.rewardAt).length, booked }
}
