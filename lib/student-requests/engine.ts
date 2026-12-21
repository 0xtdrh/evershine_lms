/**
 * Phase 2 (owner 28/11): freeze / stop / change requests — engine (server-only). Pure rules: ./rules.ts.
 * Reuses what exists, no new money path:
 * - at the end of the paid month (default): the «continuing next month?» answer becomes NO, so «advance cycle» leaves the
 *   student out (no new invoice); right away (only when allowed / approved): the enrolment is withdrawn, and when refunds
 *   are allowed a WALLET refund request is made through the refunds engine (its own approval);
 * - CHANGE = the group-transfer engine (executeTransfer); coming back = the same «add to group» route the screens use.
 * Two levels (owner): student_requests:update confirms without money; student_requests:approve for money / exceptions.
 */

import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { checkPermission } from '@/lib/rbac'
import { cairoToday } from '@/lib/dates/cairo'
import { ageOn } from '@/lib/profile/rules'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { canSeeStudent, requestPlaces, visibleStudentIds } from '@/lib/places/server'
import { cycleProgress, respondRenewal } from '@/lib/groups/renewal'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { notifySeatFreed } from '@/lib/groups/capacity'
import { notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import {
  EXCEPTION_LABEL, KIND_LABEL, REQUEST_DEFAULTS, checkRequest, freezeState, independentStudent, levelPosition, rankGroups,
  requestStats, type Kind, type RequestSettings,
} from './rules'

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; status?: number; message?: string; value?: T }
const fail = (status: number, message: string) => ({ ok: false, status, message })
const KEY = 'studentRequests.settings'
const OPEN = ['PENDING', 'APPROVAL']

export const getRequestSettings = async (): Promise<RequestSettings> => ({ ...REQUEST_DEFAULTS, ...(await getSetting<Partial<RequestSettings>>(KEY, {})) })
export const saveRequestSettings = (v: RequestSettings, userId: string) => setSetting(KEY, v, userId)

// ───────────────────────── who may ask ─────────────────────────

/** The parent of the student, or the student himself when independent (adult / no parent). */
export async function requesterRole(user: User, studentId: string): Promise<'PARENT' | 'STUDENT' | null> {
  // X13: the branch may switch requests off for one parent (separated parents)
  if ((user.role === 'PARENT' || user.role === 'GUARDIAN') && (await assertGuardianAccessToStudent(user.id, studentId))) return (await (await import('@/lib/family/access')).parentMay(user.id, studentId, 'REQUESTS')) ? 'PARENT' : null
  if (user.role === 'STUDENT') {
    const st = await prisma.student.findFirst({ where: { id: studentId, userId: user.id }, select: { dateOfBirth: true, guardians: { select: { id: true } }, parents: { select: { id: true } } } })
    if (!st) return null
    const set = await getRequestSettings()
    const age = st.dateOfBirth ? ageOn(st.dateOfBirth, new Date()) : null
    return independentStudent({ age, hasParent: st.guardians.length + st.parents.length > 0 }, set.adultAge) ? 'STUDENT' : null
  }
  return null
}

// ───────────────────────── where the student is ─────────────────────────

async function groupPosition(groupId: string) {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { currentCycleNumber: true, cycleSessions: true, level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } } } })
  if (!g?.level) return 0
  const per = sessionsPerCycle(g.level, g.cycleSessions)
  const p = await cycleProgress(groupId).catch(() => null)
  return levelPosition(g.currentCycleNumber, per, p?.held ?? 0)
}

/** The student's running groups with their place in the level (for the request form and the return point). */
export async function studentGroups(studentId: string) {
  const rows = await prisma.studentEnrollment.findMany({
    where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE' } },
    select: { classSectionId: true, classSection: { select: { className: true, sectionName: true, kind: true, levelId: true, expectedEndDate: true, level: { select: { name: true, subject: { select: { name: true } } } } } } },
  })
  return Promise.all(rows.map(async (r) => ({
    groupId: r.classSectionId, kind: r.classSection.kind,
    label: `${r.classSection.className} ${r.classSection.sectionName}`.trim(),
    course: r.classSection.level?.subject?.name ?? null, level: r.classSection.level?.name ?? null, levelId: r.classSection.levelId,
    position: await groupPosition(r.classSectionId), endsAt: r.classSection.expectedEndDate,
  })))
}

/** Groups of the same level, sorted by how close they are to the student's point (owner: the family picks, staff confirm). */
export async function suggestGroups(levelId: string, studentPos: number, exceptGroupId?: string | null) {
  const groups = await prisma.classSection.findMany({
    where: { levelId, status: 'ACTIVE', kind: 'GROUP', isActive: true, cancelledAt: null, ...(exceptGroupId ? { id: { not: exceptGroupId } } : {}) },
    select: { id: true, className: true, sectionName: true, scheduleSlots: true, deliveryMode: true, maxStudents: true, campus: { select: { name: true, kind: true } }, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } },
    take: 40,
  })
  const withPos = await Promise.all(groups.map(async (g) => ({
    id: g.id, label: `${g.className} ${g.sectionName}`.trim(), place: g.campus?.name ?? '', partner: g.campus?.kind === 'PARTNER', online: g.deliveryMode === 'ONLINE' || g.campus?.kind === 'ONLINE',
    slots: (Array.isArray(g.scheduleSlots) ? g.scheduleSlots : []) as { dayOfWeek: number; time: string }[],
    full: g.maxStudents != null && g._count.enrollments >= g.maxStudents, position: await groupPosition(g.id),
  })))
  return rankGroups(withPos, studentPos)
}

// ───────────────────────── asking ─────────────────────────

export interface NewRequest { studentId: string; classSectionId?: string | null; kind: Kind; reason: string; note?: string | null; timing: 'CYCLE_END' | 'NOW'; returnDate?: string | null; wantedMode?: string | null; targetGroupId?: string | null }

export async function createRequest(user: User, input: NewRequest): Promise<Outcome<{ id: string; exceptions: string[] }>> {
  return withNamedLock(`tn-sreq:${input.studentId}`, () => createOnce(user, input), () => fail(409, 'A request is being sent right now · فيه طلب بيتبعت دلوقتي'), 20)
}

async function createOnce(user: User, input: NewRequest): Promise<Outcome<{ id: string; exceptions: string[] }>> {
  const role = await requesterRole(user, input.studentId)
  if (!role) return fail(403, 'Only the parent (or an adult student) can send this request · ولي الأمر بس (أو الطالب الكبير) يقدر يبعت الطلب ده')
  const set = await getRequestSettings()
  // owner 12/12: a recorded course is never frozen (its days keep running) — it is left out of a FREEZE
  const all = await studentGroups(input.studentId)
  if (input.kind === 'FREEZE' && input.classSectionId && all.some((g) => g.groupId === input.classSectionId && g.kind === 'RECORDED')) return fail(409, 'A recorded course cannot be frozen · الكورس المسجّل مابيتجمّدش')
  const groups = input.kind === 'FREEZE' ? all.filter((g) => g.kind !== 'RECORDED') : all
  if (!groups.length && input.kind !== 'STOP') return fail(409, 'The student is not in a running group · الطالب مش في جروب شغّال')
  if (input.classSectionId && !groups.some((g) => g.groupId === input.classSectionId)) return fail(400, 'Not one of the student\'s groups · الجروب ده مش من جروبات الطالب')
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1))
  const [open, freezes] = await Promise.all([
    prisma.studentRequest.count({ where: { studentId: input.studentId, OR: [{ status: { in: OPEN } }, { kind: 'FREEZE', status: 'DONE', returnedAt: null, expiredAt: null }] } }),
    prisma.studentRequest.count({ where: { studentId: input.studentId, kind: 'FREEZE', status: 'DONE', createdAt: { gte: yearStart } } }),
  ])
  const chk = checkRequest({ kind: input.kind, timing: input.timing, returnDate: input.returnDate ?? null, targetGroupId: input.targetGroupId ?? null, wantedMode: input.wantedMode ?? null }, { today: cairoToday(), freezesThisYear: freezes, open: open > 0 }, set)
  if (chk.error) return fail(409, chk.error)
  const r = await prisma.studentRequest.create({
    data: {
      studentId: input.studentId, classSectionId: input.classSectionId ?? (groups.length === 1 ? groups[0].groupId : null), kind: input.kind, reason: input.reason,
      note: input.note?.trim() || null, timing: input.timing, returnDate: input.returnDate ? new Date(`${input.returnDate}T00:00:00Z`) : null,
      wantedMode: input.wantedMode ?? null, targetGroupId: input.targetGroupId ?? null, requestedById: user.id, requestedRole: role,
    },
  })
  const st = await prisma.student.findUnique({ where: { id: input.studentId }, select: { firstName: true, lastName: true, campusId: true } })
  const k = KIND_LABEL[input.kind]
  await notifyUsers(await usersWithPermission('student_requests', 'update', st?.campusId), 'STUDENT_REQUEST', {
    title: `New request: ${k.en}`, titleAr: `طلب جديد: ${k.ar}`,
    message: `${st?.firstName ?? ''} ${st?.lastName ?? ''} — call the family before you decide.`, messageAr: `${st?.firstName ?? ''} ${st?.lastName ?? ''} — كلّم العيلة قبل ما تقرر.`, relatedId: r.id,
  })
  // X13 (owner): a big request from one parent is told to the other parent too
  const others = await prisma.guardian.findMany({ where: { students: { some: { id: input.studentId } }, userId: { not: user.id }, selfAccount: false }, select: { userId: true } })
  if (others.length) await notifyUsers(others.map((o) => o.userId), 'STUDENT_REQUEST_DECIDED', {
    title: `A request was sent: ${k.en}`, titleAr: `اتبعت طلب: ${k.ar}`,
    message: `For ${st?.firstName ?? ''}. The branch will call the family before deciding.`, messageAr: `لـ ${st?.firstName ?? ''}. الفرع هيكلّم العيلة قبل ما يقرر.`, relatedId: r.id,
  })
  return { ok: true, value: { id: r.id, exceptions: chk.exceptions } }
}

export async function cancelRequest(user: User, id: string): Promise<Outcome> {
  const r = await prisma.studentRequest.findUnique({ where: { id } })
  if (!r || !(await requesterRole(user, r.studentId))) return fail(404, 'Request not found')
  if (!OPEN.includes(r.status)) return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
  await prisma.studentRequest.update({ where: { id }, data: { status: 'CANCELLED', decidedAt: new Date() } })
  return { ok: true }
}

// ───────────────────────── staff decide ─────────────────────────

/** Exceptions + money that need student_requests:approve (owner: the manager). */
async function needsApproval(r: { kind: string; timing: string; returnDate: Date | null; studentId: string; id: string }, set: RequestSettings) {
  const list: string[] = []
  if (r.kind === 'FREEZE' && r.returnDate) {
    const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1))
    const chk = checkRequest({ kind: 'FREEZE', timing: r.timing as never, returnDate: r.returnDate.toISOString().slice(0, 10), targetGroupId: null, wantedMode: null }, {
      today: cairoToday(), open: false,
      freezesThisYear: await prisma.studentRequest.count({ where: { studentId: r.studentId, kind: 'FREEZE', status: 'DONE', createdAt: { gte: yearStart }, id: { not: r.id } } }),
    }, set)
    list.push(...chk.exceptions.filter((e) => e !== 'MID_CYCLE'))
  }
  if (r.kind !== 'CHANGE' && r.timing === 'NOW') { if (!set.allowMidCycle) list.push('MID_CYCLE'); if (set.allowRefund) list.push('REFUND') }
  return list
}

export async function decideRequest(user: User, id: string, d: { action: 'CONFIRM' | 'KEEP' | 'REJECT'; note?: string | null; targetGroupId?: string | null }, ctx: Ctx): Promise<Outcome<{ status: string; needs?: string[] }>> {
  const r = await prisma.studentRequest.findUnique({ where: { id } })
  if (!r || !(await canSeeStudent(user, r.studentId))) return fail(404, 'Request not found')
  if (r.status !== 'PENDING') return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
  if (!checkPermission(user.role as Role, 'student_requests', 'update')) return fail(403, 'You cannot decide requests · مش من صلاحيتك تقرر الطلبات')
  const base = { decidedById: user.id, decidedAt: new Date(), decisionNote: d.note?.slice(0, 500) || null }
  if (d.action === 'REJECT' && !d.note?.trim()) return fail(400, 'Write why · اكتب السبب')
  // hunt 8/12: two taps at the same moment — only the first one decides (a stop / freeze is never carried out twice)
  const claimed = await prisma.studentRequest.updateMany({ where: { id, status: 'PENDING', decidedAt: null }, data: base })
  if (claimed.count !== 1) return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
  if (d.action === 'KEEP' || d.action === 'REJECT') {
    await prisma.studentRequest.update({ where: { id }, data: { status: d.action === 'KEEP' ? 'KEPT' : 'REJECTED', ...base } })
    await tellFamily(r.studentId, d.action === 'KEEP' ? 'Glad you are staying with us' : 'Your request was not accepted', d.action === 'KEEP' ? 'مبسوطين إنكم مكمّلين معانا' : 'طلبك ماتقبلش', d.note ?? '', id)
    return { ok: true, value: { status: d.action === 'KEEP' ? 'KEPT' : 'REJECTED' } }
  }
  if (r.kind === 'CHANGE' && d.targetGroupId) await prisma.studentRequest.update({ where: { id }, data: { targetGroupId: d.targetGroupId } })
  const set = await getRequestSettings()
  const needs = await needsApproval(r, set)
  if (needs.length && !checkPermission(user.role as Role, 'student_requests', 'approve')) {
    await prisma.studentRequest.update({ where: { id }, data: { status: 'APPROVAL', ...base } })
    const st = await prisma.student.findUnique({ where: { id: r.studentId }, select: { firstName: true, lastName: true, campusId: true } })
    await notifyUsers(await usersWithPermission('student_requests', 'approve', st?.campusId), 'STUDENT_REQUEST', {
      title: 'A request waits for your approval', titleAr: 'طلب مستني موافقتك',
      message: `${st?.firstName ?? ''} ${st?.lastName ?? ''}: ${needs.map((n) => EXCEPTION_LABEL[n]?.en ?? n).join(', ')}`,
      messageAr: `${st?.firstName ?? ''} ${st?.lastName ?? ''}: ${needs.map((n) => EXCEPTION_LABEL[n]?.ar ?? n).join('، ')}`, relatedId: id,
    })
    return { ok: true, value: { status: 'APPROVAL', needs } }
  }
  await prisma.studentRequest.update({ where: { id }, data: { ...base, ...(needs.length ? { approvedById: user.id, approvedAt: new Date() } : {}) } })
  return carryOut(user, id, ctx)
}

export async function approveRequest(user: User, id: string, d: { approve: boolean; note?: string | null }, ctx: Ctx): Promise<Outcome<{ status: string; refundNote?: string }>> {
  const r = await prisma.studentRequest.findUnique({ where: { id } })
  if (!r || !(await canSeeStudent(user, r.studentId))) return fail(404, 'Request not found')
  if (r.status !== 'APPROVAL') return fail(409, 'This request is not waiting for approval · الطلب ده مش مستني موافقة')
  if (!checkPermission(user.role as Role, 'student_requests', 'approve')) return fail(403, 'Only a manager approves this · المدير بس اللي يوافق على ده')
  if (!d.approve) {
    const no = await prisma.studentRequest.updateMany({ where: { id, status: 'APPROVAL', approvedAt: null }, data: { status: 'REJECTED', approvedById: user.id, approvedAt: new Date(), decisionNote: d.note?.slice(0, 500) || r.decisionNote } })
    if (no.count !== 1) return fail(409, 'This request is not waiting for approval · الطلب ده مش مستني موافقة')
    await tellFamily(r.studentId, 'Your request was not accepted', 'طلبك ماتقبلش', d.note ?? '', id)
    return { ok: true, value: { status: 'REJECTED' } }
  }
  const claimed = await prisma.studentRequest.updateMany({ where: { id, status: 'APPROVAL', approvedAt: null }, data: { approvedById: user.id, approvedAt: new Date() } })
  if (claimed.count !== 1) return fail(409, 'This request is not waiting for approval · الطلب ده مش مستني موافقة')
  return carryOut(user, id, ctx)
}

export interface Ctx { origin: string; cookie: string }

/** Does what was confirmed. Never half-done: each step is checked; a failure leaves the request PENDING with the reason. */
async function carryOut(user: User, id: string, ctx: Ctx): Promise<Outcome<{ status: string; refundNote?: string }>> {
  // S855 (owner 15/12): say why no money went back (rule off / nothing left / refused) instead of a bare «done»
  let refundNote: string | undefined
  const r = (await prisma.studentRequest.findUnique({ where: { id } }))!
  const set = await getRequestSettings()
  const groups = (await studentGroups(r.studentId)).filter((g) => (!r.classSectionId || g.groupId === r.classSectionId) && !(r.kind === 'FREEZE' && g.kind === 'RECORDED'))
  const first = groups[0] ?? null
  const point = first ? { returnLevelId: first.levelId, returnSession: first.position, returnLabel: `${first.course ?? ''} · ${first.level ?? ''}`.slice(0, 190) } : {}
  if (r.kind === 'CHANGE') {
    if (!r.classSectionId || !r.targetGroupId) {
      // a wish without a group (e.g. One-to-One): staff arrange it on its own screen; the request records the decision
      await prisma.studentRequest.update({ where: { id }, data: { status: 'DONE', ...point, effectiveAt: new Date() } })
      await tellFamily(r.studentId, 'Your request was accepted', 'طلبك اتقبل', 'The branch will contact you to arrange it. · الفرع هيكلّمك يرتّب التفاصيل.', id)
      return { ok: true, value: { status: 'DONE' } }
    }
    const { previewTransfer, executeTransfer } = await import('@/lib/groups/transfer')
    const pv = await previewTransfer(r.studentId, r.classSectionId, r.targetGroupId)
    if (!pv.ok) return revert(id, msgOf(pv))
    const out = await executeTransfer({
      studentId: r.studentId, fromClassSectionId: r.classSectionId, toClassSectionId: r.targetGroupId, creditTo: 'NEW_INVOICE',
      discountDecisions: pv.preview.discounts.map((x) => ({ assignmentId: x.assignmentId, action: x.suggested })),
      reason: `Request ${KIND_LABEL.CHANGE.en}`, userId: user.id,
    })
    if (!out.ok) return revert(id, msgOf(out))
    await prisma.studentRequest.update({ where: { id }, data: { status: 'DONE', ...point, effectiveAt: new Date() } })
    await tellFamily(r.studentId, 'The move is done', 'النقل اتعمل', 'Open «My children» to see the new time. · افتح «أولادي» تشوف المعاد الجديد.', id)
    return { ok: true, value: { status: 'DONE' } }
  }
  // FREEZE / STOP
  const reason = (['PRICE', 'TIME', 'LEVEL', 'TRAVEL'] as string[]).includes(r.reason) ? r.reason : r.reason === 'MOVED' ? 'TRAVEL' : 'OTHER'
  let effectiveAt: Date | null = null
  if (r.timing === 'CYCLE_END') {
    // the «continuing next month?» answer becomes NO → advance-cycle leaves the student out, no new invoice
    for (const g of groups) {
      const rr = await prisma.renewalRequest.upsert({ where: { classSectionId_studentId: { classSectionId: g.groupId, studentId: r.studentId } }, create: { classSectionId: g.groupId, studentId: r.studentId }, update: {} })
      if (rr.status !== 'NO') {
        const resp = await respondRenewal({ requestId: rr.id, answer: 'NO', reason: reason as never, note: `${KIND_LABEL[r.kind as Kind].en} (request)`, via: 'STAFF', userId: user.id })
        if (!resp.ok) return revert(id, msgOf(resp))
      }
      if (g.endsAt && (!effectiveAt || g.endsAt > effectiveAt)) effectiveAt = g.endsAt
    }
  } else {
    effectiveAt = new Date()
    for (const g of groups) {
      await prisma.studentEnrollment.updateMany({ where: { studentId: r.studentId, classSectionId: g.groupId, status: 'ACTIVE' }, data: { status: 'WITHDRAWN', withdrawalReason: r.kind === 'FREEZE' ? 'FROZEN' : 'STOPPED' } })
      await notifySeatFreed(g.groupId)
      if (!(set.allowRefund || r.approvedAt)) refundNote = 'No refund: the refund rule is off · مفيش استرداد: قاعدة الاسترداد قافلة'
      if (set.allowRefund || r.approvedAt) {
        // money of the rest of the month → WALLET credit through the refunds engine (it has its own approval)
        const { suggestRefund, requestRefund } = await import('@/lib/refunds/engine')
        const inv = await prisma.feeInvoice.findFirst({ where: { studentId: r.studentId, classSectionId: g.groupId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, select: { id: true } })
        const sug = inv ? await suggestRefund(inv.id).catch(() => null) : null
        if (inv && sug && sug.suggested > 0) {
          const rf = await requestRefund({ invoiceId: inv.id, amount: sug.suggested, method: 'WALLET', reason: `${KIND_LABEL[r.kind as Kind].en} request`, withdrawStudent: false, userId: user.id, role: user.role })
          if (rf.ok) await prisma.studentRequest.update({ where: { id }, data: { refundId: rf.refundId } })
          else { const m = 'message' in rf && typeof rf.message === 'string' ? rf.message : ''; const [en, ar] = m.includes(' · ') ? m.split(' · ') : [m, m]; refundNote = `No refund: ${en || 'the refund rules refused it'} · مفيش استرداد: ${ar || 'قواعد الاسترداد رفضته'}` }
        } else if (inv && sug) refundNote = 'No refund: nothing is left to give back · مفيش استرداد: مفيش فلوس فاضلة ترجع'
      }
    }
  }
  await prisma.studentRequest.update({ where: { id }, data: { status: 'DONE', ...point, effectiveAt } })
  // T02 (12/12): «at the end of the paid month» had no date and the parent read «من . …»; the English half had an Arabic date
  const whenAr = effectiveAt ? effectiveAt.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }) : 'آخر الشهر المدفوع'
  const whenEn = effectiveAt ? effectiveAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }) : 'the end of the paid month'
  await tellFamily(r.studentId, r.kind === 'FREEZE' ? 'The freeze is confirmed' : 'The stop is confirmed', r.kind === 'FREEZE' ? 'التجميد اتأكد' : 'الإيقاف اتأكد',
    r.kind === 'FREEZE' ? `From ${whenEn}. The place in the curriculum is kept; come back from «My children». · من ${whenAr}. المكان في المنهج محفوظ، ولما ترجعوا اطلبوا الرجوع من «أولادي».` : `From ${whenEn}. Where your child reached is kept if you come back. · من ${whenAr}. المكان في المنهج محفوظ لو حبيتوا ترجعوا.`, id)
  return { ok: true, value: { status: 'DONE', ...(refundNote ? { refundNote } : {}) } }
  void ctx
}

const msgOf = (x: object) => ('message' in x && typeof x.message === 'string' ? x.message : 'Could not finish · ماقدرناش نكمّل')

async function revert(id: string, message: string): Promise<Outcome<{ status: string; refundNote?: string }>> {
  await prisma.studentRequest.update({ where: { id }, data: { status: 'PENDING', decidedById: null, decidedAt: null, approvedById: null, approvedAt: null } })
  return fail(409, message)
}

async function tellFamily(studentId: string, title: string, titleAr: string, message: string, relatedId: string) {
  const [en, ar] = message.includes(' · ') ? message.split(' · ') : [message, message]
  await notifyFamilies([studentId], 'STUDENT_REQUEST_DECIDED', (s) => ({ title: `${title} — ${s.firstName}`, titleAr: `${titleAr} — ${s.firstName}`, message: en || title, messageAr: ar || titleAr, relatedId }), { includeStudent: true })
}

// ───────────────────────── coming back ─────────────────────────

/** The family picks the group to come back to (from the suggestions); staff confirm (owner). */
export async function askReturn(user: User, id: string, groupId: string): Promise<Outcome> {
  const r = await prisma.studentRequest.findUnique({ where: { id } })
  if (!r || !(await requesterRole(user, r.studentId))) return fail(404, 'Request not found')
  if (r.status !== 'DONE' || r.kind === 'CHANGE' || r.returnedAt) return fail(409, 'Nothing to come back from · مفيش حاجة يرجع منها')
  if (r.returnLevelId) {
    const ok = await prisma.classSection.count({ where: { id: groupId, levelId: r.returnLevelId, status: 'ACTIVE' } })
    if (!ok) return fail(400, 'Choose one of the suggested groups · اختار جروب من الاقتراحات')
  }
  await prisma.studentRequest.update({ where: { id }, data: { backGroupId: groupId, backAskedAt: new Date() } })
  const st = await prisma.student.findUnique({ where: { id: r.studentId }, select: { firstName: true, lastName: true, campusId: true } })
  await notifyUsers(await usersWithPermission('student_requests', 'update', st?.campusId), 'STUDENT_REQUEST', {
    title: 'A student wants to come back', titleAr: 'طالب عايز يرجع', message: `${st?.firstName ?? ''} ${st?.lastName ?? ''} chose a group — confirm it.`, messageAr: `${st?.firstName ?? ''} ${st?.lastName ?? ''} اختار جروب — أكّد الرجوع.`, relatedId: id,
  })
  return { ok: true }
}

/** Staff confirm the return: the same «add to group» route the screens use (seat lock, waiting list, invoice, after-payment rule). */
export async function confirmReturn(user: User, id: string, ctx: Ctx, groupId?: string | null): Promise<Outcome<{ waitlisted: boolean }>> {
  const r = await prisma.studentRequest.findUnique({ where: { id } })
  if (!r || !(await canSeeStudent(user, r.studentId))) return fail(404, 'Request not found')
  if (!checkPermission(user.role as Role, 'student_requests', 'update')) return fail(403, 'You cannot confirm returns · مش من صلاحيتك')
  const target = groupId || r.backGroupId
  if (!target) return fail(400, 'Choose the group · اختار الجروب')
  const { callRoute } = await import('@/lib/api/call-route')
  const { POST } = await import('@/app/api/groups/[id]/students/route')
  const res = await callRoute(POST as never, ctx.origin, ctx.cookie, `/api/groups/${target}/students`, 'POST', { studentId: r.studentId, waitlist: true }, { id: target })
  if (!res.ok) return fail(res.status || 409, res.message || 'Could not add the student · ماقدرناش نضيف الطالب')
  const waitlisted = !!(res.data as { waitlisted?: boolean } | null)?.waitlisted
  if (!waitlisted) await prisma.studentRequest.update({ where: { id }, data: { returnedAt: new Date(), backGroupId: target } })
  await tellFamily(r.studentId, waitlisted ? 'On the waiting list of the group' : 'Welcome back!', waitlisted ? 'على قايمة انتظار الجروب' : 'أهلًا بيك تاني!', waitlisted ? 'The group is full; you are first in line. · الجروب مليان، وانت أول واحد في الانتظار.' : 'The first invoice and the times are in «My children». · أول فاتورة والمواعيد في «أولادي».', id)
  return { ok: true, value: { waitlisted } }
}

// ───────────────────────── lists, reports, daily job ─────────────────────────

const studentSelect = { id: true, firstName: true, lastName: true, registrationNumber: true, campus: { select: { name: true } }, guardians: { select: { id: true, firstName: true, phoneNumber: true }, take: 1 } } as const

export async function familyRequests(user: User, studentId: string) {
  if (!(await requesterRole(user, studentId))) return null
  const rows = await prisma.studentRequest.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 20 })
  // «come back» only once the child is really out (an end-of-month freeze starts when the month ends and the group moves on)
  const groups = await studentGroups(studentId)
  const stillIn = (r: { classSectionId: string | null; returnLevelId: string | null }) => r.classSectionId ? groups.some((g) => g.groupId === r.classSectionId) : groups.some((g) => g.levelId === r.returnLevelId)
  const backable = rows.find((x) => x.status === 'DONE' && x.kind !== 'CHANGE' && !x.returnedAt && !stillIn(x))
  // families see TechNova places (not partner schools' groups) — the old group always stays on the list; the closest 8
  const suggestions = backable?.returnLevelId ? (await suggestGroups(backable.returnLevelId, backable.returnSession ?? 0)).filter((g) => !g.partner || g.id === backable.classSectionId).slice(0, 8) : []
  return { rows, groups, back: backable ? { id: backable.id, label: backable.returnLabel, session: backable.returnSession, asked: backable.backGroupId, suggestions } : null, settings: await getRequestSettings() }
}

export async function staffRequests(user: User, filter: { status?: string | null }) {
  const ids = await visibleStudentIds(await requestPlaces(user))
  const where = { ...(ids ? { studentId: { in: ids } } : {}) }
  const rows = await prisma.studentRequest.findMany({
    where: filter.status === 'OPEN' ? { ...where, OR: [{ status: { in: OPEN } }, { status: 'DONE', backAskedAt: { not: null }, returnedAt: null }] }
      : filter.status === 'FROZEN' ? { ...where, kind: 'FREEZE', status: 'DONE', returnedAt: null, expiredAt: null }
      : where,
    orderBy: { updatedAt: 'desc' }, take: 200,
  })
  const students = new Map((await prisma.student.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } }, select: studentSelect })).map((s) => [s.id, s]))
  const groupIds = [...new Set(rows.flatMap((r) => [r.classSectionId, r.targetGroupId, r.backGroupId]).filter((x): x is string => !!x))]
  const groups = new Map((await prisma.classSection.findMany({ where: { id: { in: groupIds } }, select: { id: true, className: true, sectionName: true } })).map((g) => [g.id, `${g.className} ${g.sectionName}`.trim()]))
  const set = await getRequestSettings()
  return Promise.all(rows.map(async (r) => ({
    ...r, student: students.get(r.studentId) ?? null,
    group: r.classSectionId ? groups.get(r.classSectionId) ?? null : null, target: r.targetGroupId ? groups.get(r.targetGroupId) ?? null : null, back: r.backGroupId ? groups.get(r.backGroupId) ?? null : null,
    needs: r.status === 'PENDING' || r.status === 'APPROVAL' ? await needsApproval(r, set) : [],
    // S64: the level for a One-to-One booking opened from this request
    levelId: r.returnLevelId ?? (r.classSectionId ? (await prisma.classSection.findUnique({ where: { id: r.classSectionId }, select: { levelId: true } }))?.levelId ?? null : null),
    suggestions: r.kind === 'CHANGE' && r.status === 'PENDING' && r.classSectionId ? await (async () => {
      const g = (await studentGroups(r.studentId)).find((x) => x.groupId === r.classSectionId)
      return g?.levelId ? (await suggestGroups(g.levelId, g.position, g.groupId)).slice(0, 8) : []
    })() : [],
  })))
}

/** Report (owner): shares of frozen / stopped students and how many came back, by reason. Places-limited. */
export async function requestReport(user: User, months = 6) {
  const ids = await visibleStudentIds(await requestPlaces(user))
  const since = new Date(Date.now() - months * 30 * 86_400_000)
  const sw = ids ? { studentId: { in: ids } } : {}
  // when it started; an end-of-month one with no known end date counts from the day it was confirmed
  const inPeriod = { OR: [{ effectiveAt: { gte: since } }, { effectiveAt: null, decidedAt: { gte: since } }] }
  const [active, frozen, stopped, returned, leftInPeriod, byReason] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSection: { status: 'ACTIVE' }, ...sw }, distinct: ['studentId'], select: { studentId: true } }).then((x) => x.length),
    prisma.studentRequest.count({ where: { kind: 'FREEZE', status: 'DONE', returnedAt: null, expiredAt: null, ...sw } }),
    prisma.studentRequest.count({ where: { AND: [{ OR: [{ kind: 'STOP' }, { kind: 'FREEZE', expiredAt: { not: null } }] }, inPeriod], status: 'DONE', returnedAt: null, ...sw } }),
    prisma.studentRequest.count({ where: { returnedAt: { gte: since }, ...sw } }),
    prisma.studentRequest.count({ where: { kind: { in: ['FREEZE', 'STOP'] }, status: 'DONE', ...inPeriod, ...sw } }),
    prisma.studentRequest.groupBy({ by: ['kind', 'reason'], where: { kind: { in: ['FREEZE', 'STOP'] }, status: 'DONE', ...inPeriod, ...sw }, _count: { _all: true } }),
  ])
  return { months, active, frozen, stopped, returned, leftInPeriod, ...requestStats({ active, frozen, stopped, returned, leftInPeriod }), byReason: byReason.map((b) => ({ kind: b.kind, reason: b.reason, count: b._count._all })) }
}

/** Daily job: remind before the return day; a freeze that ran out (after the grace days) becomes a stop. */
export async function freezeSweep() {
  const set = await getRequestSettings()
  const today = cairoToday()
  const rows = await prisma.studentRequest.findMany({ where: { kind: 'FREEZE', status: 'DONE', returnedAt: null, expiredAt: null, returnDate: { not: null } }, take: 500 })
  let reminded = 0, expired = 0
  for (const r of rows) {
    const s = freezeState({ returnDate: r.returnDate!.toISOString().slice(0, 10), returnedAt: r.returnedAt, expiredAt: r.expiredAt, remindedAt: r.remindedAt }, today, set)
    if (s === 'REMIND') {
      await prisma.studentRequest.update({ where: { id: r.id }, data: { remindedAt: new Date() } })
      await tellFamily(r.studentId, 'The return day is close', 'يوم الرجوع قرّب', 'Choose the group to come back to from «My children». · اختار الجروب اللي هيرجع فيه من «أولادي».', r.id)
      reminded++
    } else if (s === 'EXPIRE_NOW') {
      await prisma.studentRequest.update({ where: { id: r.id }, data: { expiredAt: new Date() } })
      await tellFamily(r.studentId, 'The freeze ended', 'التجميد خلص', 'It is now a stop; where your child reached is still kept. · اتحوّل إيقاف، والمكان في المنهج لسه محفوظ.', r.id)
      expired++
    }
  }
  return { reminded, expired }
}
