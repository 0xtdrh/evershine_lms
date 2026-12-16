/**
 * Item 6 batch 6-7-ب (owner 1/12): the first-session guarantee (server). Rules: ./rules.ts.
 *  - The family sees «How was the first session?» (my-children card + a bell from the daily job) within the window.
 *  - HAPPY → done; CHANGE → staff hear it (+ a CRM task); UNHAPPY → staff decide (default) or the refund happens at once:
 *    a normal Refund for the whole net paid of that group's invoice, approved through the refunds engine (wallet or cash),
 *    the child leaves the group.
 */
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyFamilies, notifyUsers } from '@/lib/notifications/events'
import { loadPlaces, staffOfPlaceOptions } from '@/lib/places/server'
import { DEFAULT_GUARANTEE, flowFor, guaranteeOn, guaranteeSettingsSchema, inWindow, refundMethod, type GuaranteeAnswer, type GuaranteeSettings } from './rules'
import { cairoMidnight } from '@/lib/dates/cairo'

export class GuaranteeError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const KEY = 'guarantee.settings'
export async function guaranteeSettings(): Promise<GuaranteeSettings> {
  return guaranteeSettingsSchema.catch(DEFAULT_GUARANTEE).parse(await getSetting(KEY, DEFAULT_GUARANTEE))
}
export async function saveGuaranteeSettings(userId: string, patch: Partial<GuaranteeSettings>) {
  const next = guaranteeSettingsSchema.parse({ ...(await guaranteeSettings()), ...patch })
  await setSetting(KEY, next, userId)
  return next
}

/** The child's first attended session (any non-recorded group) and that group. */
async function firstSession(studentId: string) {
  const r = await prisma.enrollmentAttendanceRecord.findFirst({
    where: { status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { studentId, classSection: { kind: { not: 'RECORDED' } } } } as never,
    orderBy: { attendanceDate: 'asc' },
    select: { attendanceDate: true, studentEnrollment: { select: { classSectionId: true, status: true, classSection: { select: { id: true, className: true, campusId: true, level: { select: { subjectId: true } } } } } } } as never,
  }) as unknown as { attendanceDate: Date; studentEnrollment: { classSectionId: string; status: string; classSection: { id: string; className: string; campusId: string | null; level: { subjectId: string } | null } } } | null
  return r
}

/** Can this child's family answer now? (switch on for that group, first session in the window, not answered yet) */
async function questionFor(studentId: string, s: GuaranteeSettings, now = new Date()) {
  if (await prisma.guaranteeAnswer.findUnique({ where: { studentId }, select: { id: true } })) return null
  const f = await firstSession(studentId)
  if (!f || f.studentEnrollment.status !== 'ACTIVE') return null
  const g = f.studentEnrollment.classSection
  if (!guaranteeOn(s, { groupId: g.id, courseId: g.level?.subjectId ?? null, campusId: g.campusId })) return null
  // the session day ends in Cairo at 22:00 UTC: the window starts at the end of the session's day (safe for the family)
  const day = new Date(f.attendanceDate)
  const start = cairoMidnight(day.toISOString().slice(0, 10))
  if (!inWindow(start, now, s.windowHours + 24)) return null
  return { groupId: g.id, groupName: g.className, sessionDate: f.attendanceDate.toISOString().slice(0, 10), until: new Date(start.getTime() + (s.windowHours + 24) * 3_600_000).toISOString() }
}

/** The family's open questions (my-children card). */
export async function familyQuestions(guardianId: string) {
  const s = await guaranteeSettings()
  if (!s.enabled && !s.rules.some((r) => r.enabled)) return { refundTo: s.refundTo, items: [] }
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } }, isActive: true }, select: { id: true, firstName: true } })
  const items = []
  for (const k of kids) {
    const q = await questionFor(k.id, s)
    if (q) items.push({ studentId: k.id, firstName: k.firstName, ...q })
  }
  return { refundTo: s.refundTo, items }
}

/** The family answers (once per child). */
export async function answer(guardianId: string, guardianUserId: string, v: { studentId: string; answer: GuaranteeAnswer; wish?: string | null; note?: string | null; refundTo?: 'WALLET' | 'CASH' | null }) {
  const child = await prisma.student.findFirst({ where: { id: v.studentId, guardians: { some: { id: guardianId } } }, select: { id: true, firstName: true, lastName: true, campusId: true } })
  if (!child) throw new GuaranteeError('NOT_FOUND', 'Not your child · مش ابنك', 404)
  // X13 (separated parents): a parent whose requests or money are switched off cannot ask for a change / refund
  const { parentMay } = await import('@/lib/family/access')
  if (!(await parentMay(guardianUserId, child.id, 'REQUESTS')) || !(await parentMay(guardianUserId, child.id, 'MONEY'))) throw new GuaranteeError('FORBIDDEN', 'The branch handles this with the other parent · الفرع بيتابع ده مع ولي الأمر التاني', 403)
  const s = await guaranteeSettings()
  const q = await questionFor(child.id, s)
  if (!q) throw new GuaranteeError('CLOSED', 'This question is closed · السؤال ده اتقفل', 409)
  const flow = flowFor(v.answer, s)
  const row = await prisma.guaranteeAnswer.create({
    data: { studentId: child.id, classSectionId: q.groupId, guardianId, answer: v.answer, wish: v.answer === 'CHANGE' ? v.wish ?? 'OTHER' : null, note: v.note ?? null, refundTo: v.answer === 'UNHAPPY' ? refundMethod(s, v.refundTo) : null, status: flow === 'PENDING' ? 'PENDING' : 'DONE' },
  })
  const who = `${child.firstName} ${child.lastName}`
  if (flow === 'CHANGE_REQUEST' || flow === 'PENDING') {
    const staff = await staffFor(child.campusId)
    await notifyUsers(staff, 'GUARANTEE_STAFF', flow === 'PENDING'
      ? { title: `Not happy after the first session: ${who}`, message: 'Decide the refund (first-session guarantee)', titleAr: `مش مبسوطين بعد أول حصة: ${who}`, messageAr: 'قرّر الاسترداد (ضمان أول حصة)', relatedId: row.id }
      : { title: `Wants a change after the first session: ${who}`, message: `${v.wish ?? ''} ${v.note ?? ''}`.trim(), titleAr: `عايزين تغيير بعد أول حصة: ${who}`, messageAr: `${v.wish ?? ''} ${v.note ?? ''}`.trim(), relatedId: row.id })
  }
  // the CRM file of the family: what they said (and a task for a change)
  try {
    const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { phoneNumber: true, firstName: true, lastName: true } })
    if (g) {
      const { touchContact } = await import('@/lib/crm/engine')
      const cid = await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, event: { kind: 'NOTE', note: `Guarantee: ${v.answer}${v.wish ? ` (${v.wish})` : ''}${v.note ? ` — ${v.note}` : ''} · ضمان أول حصة: ${v.answer === 'HAPPY' ? 'مبسوطين' : v.answer === 'CHANGE' ? 'عايزين تغيير' : 'مش مبسوطين'}` } })
      if (cid && flow === 'CHANGE_REQUEST') await prisma.crmTask.create({ data: { contactId: cid, title: `Change after the first session (${v.wish ?? 'OTHER'}) · تغيير بعد أول حصة`, dueAt: new Date(Date.now() + 86_400_000), createdById: guardianUserId } })
    }
  } catch (e) { console.warn('[GUARANTEE_CRM]', e) }
  if (flow === 'REFUND') await refundNow(row.id, null)
  return prisma.guaranteeAnswer.findUnique({ where: { id: row.id } })
}

async function staffFor(campusId: string | null) {
  const users = await prisma.user.findMany({ where: { isActive: true, OR: [{ role: { in: ['SUPER_ADMIN', 'ADMIN'] as never[] } }, { role: { in: ['BRANCH_MANAGER', 'SECRETARY'] as never[] }, ...(campusId ? { OR: staffOfPlaceOptions([campusId]) } : {}) }] } as never, select: { id: true } })
  return users.map((u) => u.id)
}

/** The whole net paid of that group's invoice comes back (wallet or cash) and the child leaves the group. */
async function refundNow(answerId: string, staffUserId: string | null) {
  const a = await prisma.guaranteeAnswer.findUnique({ where: { id: answerId } })
  if (!a) throw new GuaranteeError('NOT_FOUND', 'Not found · مش موجود', 404)
  const inv = await prisma.feeInvoice.findFirst({ where: { studentId: a.studentId, classSectionId: a.classSectionId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, select: { id: true, paidAmount: true, refundedAmount: true } })
  const actor = staffUserId ?? (await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' as never, isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id
  if (!actor) throw new GuaranteeError('INVALID', 'No staff to approve · مفيش موظف يوافق')
  const net = inv ? Number(inv.paidAmount) - Number(inv.refundedAmount) : 0
  if (!inv || net <= 0) {
    // nothing paid: the child just leaves the group
    await prisma.studentEnrollment.updateMany({ where: { studentId: a.studentId, classSectionId: a.classSectionId, status: 'ACTIVE' }, data: { status: 'WITHDRAWN', withdrawalReason: 'GUARANTEE' } })
    await prisma.guaranteeAnswer.update({ where: { id: a.id }, data: { status: 'REFUNDED', decidedById: actor, decidedAt: new Date() } })
    return { refunded: 0 }
  }
  const method = a.refundTo === 'CASH' ? 'CASH' : 'WALLET'
  const r = await prisma.refund.create({
    data: { invoiceId: inv.id, studentId: a.studentId, suggestedAmount: net, amount: net, method, payoutMethod: method === 'CASH' ? 'Cash' : null, reason: 'First-session guarantee · ضمان أول حصة', withdrawStudent: true, calc: { guarantee: true, netPaid: net } as object, requestedById: actor },
  })
  const { approveRefund } = await import('@/lib/refunds/engine')
  const out = await approveRefund(r.id, actor)
  if (!out.ok) {
    // never leave a waiting refund behind (it could pay out a later payment)
    await prisma.refund.updateMany({ where: { id: r.id, status: 'PENDING' }, data: { status: 'REJECTED' } }).catch(() => null)
    throw new GuaranteeError('INVALID', (out as { message: string }).message)
  }
  await prisma.guaranteeAnswer.update({ where: { id: a.id }, data: { status: 'REFUNDED', refundId: r.id, decidedById: actor, decidedAt: new Date() } })
  await notifyFamilies([a.studentId], 'GUARANTEE_ASK', (s) => ({ title: `Money back for ${s.firstName}`, message: `${net} EGP ${method === 'WALLET' ? 'to the wallet' : 'in cash'} (first-session guarantee)`, titleAr: `الفلوس رجعت لـ ${s.firstName}`, messageAr: `${net} ج.م ${method === 'WALLET' ? 'في المحفظة' : 'كاش'} (ضمان أول حصة)`, relatedId: a.id }))
  return { refunded: net }
}

/** Staff: approve (refund) or reject a «not happy» answer. */
export async function decide(staffUserId: string, answerId: string, approve: boolean, note?: string | null) {
  return withNamedLock(`tn-guarantee:${answerId}`, () => decideOnce(staffUserId, answerId, approve, note), () => { throw new GuaranteeError('INVALID', 'Being decided right now · بيتقرّر دلوقتي') }, 60)
}

async function decideOnce(staffUserId: string, answerId: string, approve: boolean, note?: string | null) {
  const a = await prisma.guaranteeAnswer.findUnique({ where: { id: answerId } })
  if (!a || a.status !== 'PENDING') throw new GuaranteeError('INVALID', 'Already decided · اتقرّر قبل كده')
  if (!approve) {
    await prisma.guaranteeAnswer.update({ where: { id: answerId }, data: { status: 'REJECTED', decidedById: staffUserId, decidedAt: new Date(), decidedNote: note ?? null } })
    return { status: 'REJECTED' }
  }
  await prisma.guaranteeAnswer.update({ where: { id: answerId }, data: { decidedNote: note ?? null } })
  const r = await refundNow(answerId, staffUserId)
  return { status: 'REFUNDED', ...r }
}

/** Staff list + report (places-limited). */
export async function guaranteeList(user: { id: string; role: string }, status?: string | null) {
  const where = { ...(await visibleAnswersWhere(user)), ...(status ? { status } : {}) }
  // the report counts EVERY visible answer (not only the rows shown)
  const [counts, rows] = await Promise.all([
    prisma.guaranteeAnswer.groupBy({ by: ['answer', 'status'], where, _count: { _all: true } }),
    prisma.guaranteeAnswer.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 }),
  ])
  const students = await prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true, campusId: true, registrationNumber: true } })
  const groups = await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId) } }, select: { id: true, className: true, campusId: true } })
  return {
    report: reportFromCounts(counts.map((c) => ({ answer: c.answer, status: c.status, n: c._count._all }))),
    rows: rows.map((r) => ({ ...r, student: students.find((s) => s.id === r.studentId) ?? null, group: groups.find((g) => g.id === r.classSectionId)?.className ?? null })),
  }
}

/** Same numbers as `guaranteeReport`, from grouped counts. */
function reportFromCounts(c: { answer: string; status: string; n: number }[]) {
  const sum = (f: (x: { answer: string; status: string }) => boolean) => c.reduce((a, x) => a + (f(x) ? x.n : 0), 0)
  const total = sum(() => true)
  const unhappy = sum((x) => x.answer === 'UNHAPPY')
  return { total, happy: sum((x) => x.answer === 'HAPPY'), change: sum((x) => x.answer === 'CHANGE'), unhappy, refunded: sum((x) => x.status === 'REFUNDED'), unhappyPct: total ? Math.round((unhappy / total) * 100) : 0 }
}

/** Place filter as a `where`: the group's place, else (group gone) the student's place. */
async function visibleAnswersWhere(user: { id: string; role: string }): Promise<Record<string, unknown>> {
  const p = await loadPlaces(user)
  if (p.all) return {}
  const used = await prisma.guaranteeAnswer.groupBy({ by: ['classSectionId'] })
  const ids = used.map((u) => u.classSectionId)
  const groups = await prisma.classSection.findMany({ where: { id: { in: ids } }, select: { id: true, campusId: true } })
  const mine = groups.filter((g) => p.campusIds.includes(g.campusId)).map((g) => g.id)
  const known = new Set(groups.map((g) => g.id))
  const gone = ids.filter((id) => !known.has(id))
  let goneIds: string[] = []
  if (gone.length) {
    const orphans = await prisma.guaranteeAnswer.findMany({ where: { classSectionId: { in: gone } }, select: { id: true, studentId: true } })
    const st = await prisma.student.findMany({ where: { id: { in: orphans.map((o) => o.studentId) }, campusId: { in: p.campusIds } }, select: { id: true } })
    const ok = new Set(st.map((s) => s.id))
    goneIds = orphans.filter((o) => ok.has(o.studentId)).map((o) => o.id)
  }
  return { OR: [{ classSectionId: { in: mine } }, { id: { in: goneIds } }] }
}

/** Daily: ask the families whose child had the first session in the last day (once — the card stays until answered). */
export async function guaranteeDailyJob() {
  const s = await guaranteeSettings()
  if (!s.enabled && !s.rules.some((r) => r.enabled)) return { asked: 0 }
  const since = new Date(Date.now() - 26 * 3_600_000)
  const recs = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: since }, status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { classSection: { familyMessages: true } } /* ش1 16/12 */ } as never, select: { studentEnrollment: { select: { studentId: true } } } as never, take: 3000 }) as unknown as { studentEnrollment: { studentId: string } }[]
  let asked = 0
  for (const sid of new Set(recs.map((r) => r.studentEnrollment.studentId))) {
    const q = await questionFor(sid, s)
    if (!q) continue
    // only on the FIRST session day
    const f = await firstSession(sid)
    if (!f || f.attendanceDate < since) continue
    await notifyFamilies([sid], 'GUARANTEE_ASK', (st) => ({ title: `How was ${st.firstName}'s first session?`, message: 'Tell us in one tap — happy, need a change, or not happy', titleAr: `أول حصة لـ ${st.firstName} كانت إزاي؟`, messageAr: 'قولنا بضغطة — مبسوطين، محتاجين تغيير، أو مش مبسوطين', relatedId: sid }))
    asked++
  }
  return { asked }
}

export async function pendingCount(user: { id: string; role: string }) {
  return prisma.guaranteeAnswer.count({ where: { ...(await visibleAnswersWhere(user)), status: 'PENDING' } })
}
