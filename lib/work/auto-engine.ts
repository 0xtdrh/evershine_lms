/**
 * Tasks development batch 1 (owner 3/12) — automatic tasks. Pure rules: ./auto-rules.ts.
 *  S150  each morning, for each branch: the front-desk list (only what really has something: no late invoice = no task)
 *  S160  tasks made by what happens in the system (one task per thing, `sourceKey`)
 *  S171  a running group that lost students
 *  S174  an automatic task closes by itself when the thing is solved
 *  S172  late ones climb: the person → the branch manager → the owner (Super Admins)
 * Runs from the daily job and (throttled) when «your work today» is opened. Never throws.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { managerUserIds, notifyUsers } from '@/lib/notifications/events'
import { staffNames } from '@/lib/contacts/contact-log'
import { atWork, onLeaveOn } from '@/lib/leaves/engine'
import { logTask } from './log'
import { DEFAULT_SHIFT_LISTS, cleanShiftList } from './more-rules'
import { AUTO_KINDS, autoKind, escalationLevel, mergeAutoSettings, sourceKey, suggestPeople, type AutoSetting, type AutoSettings } from './auto-rules'

const KEY = 'work.auto'
type ShiftLists = Record<'OPEN_BRANCH' | 'CLOSE_BRANCH', string[]>
const shiftListsOf = (raw: unknown): ShiftLists => { const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; return { OPEN_BRANCH: cleanShiftList(r.OPEN_BRANCH, DEFAULT_SHIFT_LISTS.OPEN_BRANCH), CLOSE_BRANCH: cleanShiftList(r.CLOSE_BRANCH, DEFAULT_SHIFT_LISTS.CLOSE_BRANCH) } }
export const autoSettings = async (): Promise<AutoSettings & { shrinkBelow: number; shiftLists: ShiftLists }> => {
  const raw = await getSetting<Record<string, unknown>>(KEY, {})
  const n = Math.round(Number(raw.shrinkBelow))
  return { ...mergeAutoSettings(raw), shrinkBelow: Number.isFinite(n) && n >= 1 ? Math.min(n, 50) : 3, shiftLists: shiftListsOf(raw.shiftLists) }
}
export const saveAutoSettings = (v: unknown, userId: string) => {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const n = Math.round(Number(r.shrinkBelow))
  return setSetting(KEY, { ...mergeAutoSettings(v), shrinkBelow: Number.isFinite(n) && n >= 1 ? Math.min(n, 50) : 3, shiftLists: shiftListsOf(r.shiftLists) }, userId)
}

const day = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`)
const addDays = (ymd: string, n: number) => { const d = day(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const PROFILE_CAMPUS = (role: string) => ({ SECRETARY: 'secretary', BRANCH_MANAGER: 'branchManager', ACCOUNTANT: 'accountant', ADMIN: 'admin', TEACHER: 'teacher', MARKETING: 'marketingStaff' } as Record<string, string>)[role]

/** Who gets a task: a named person, or the person of that role in the branch with the fewest open tasks (S165). */
async function assigneeFor(s: AutoSetting, campusId: string | null): Promise<string | null> {
  if (s.assignee.kind === 'USER') {
    const u = await prisma.user.findUnique({ where: { id: s.assignee.userId }, select: { isActive: true } })
    // S2675: on leave today → somebody of the place's managers, not a task nobody opens for a week
    if (u?.isActive && !(await onLeaveOn([s.assignee.userId])).size) return s.assignee.userId
    const deputy = u?.isActive ? (await (await import('@/lib/approvals/engine')).deputiesOf([s.assignee.userId])).get(s.assignee.userId) : null // S2682
    if (deputy) return deputy
  }
  const role = s.assignee.kind === 'ROLE' ? s.assignee.role : 'BRANCH_MANAGER'
  const rel = PROFILE_CAMPUS(role)
  const users = await prisma.user.findMany({ where: { isActive: true, role: role as never, ...(rel && campusId ? { [rel]: { campusId } } : {}) }, select: { id: true }, take: 50 })
  let ids = users.map((u) => u.id)
  // everybody of that job is on leave (or nobody has it) → the managers
  const away = await onLeaveOn(ids)
  const here = ids.filter((id) => !away.has(id))
  if (here.length) ids = here
  else {
    const managers = await managerUserIds(campusId)
    ids = await atWork(managers.length ? managers : ids)
  }
  if (!ids.length) return null
  const open = await prisma.workTask.groupBy({ by: ['assigneeId'], where: { assigneeId: { in: ids }, status: { not: 'DONE' } }, _count: { _all: true } })
  const names = await staffNames(ids)
  return suggestPeople(ids.map((id) => ({ id, name: names.get(id) ?? id, open: open.find((o) => o.assigneeId === id)?._count._all ?? 0 })), 1)[0]?.id ?? null
}

/**
 * S1111 (owner 17/12): a sweep that makes 128 tasks sent the secretary 128 «a new task for you». While a sweep runs the
 * messages wait here and go out at the end: ONE per person («you have 12 new tasks today»; one task = the old message).
 * S932: the same for «late task» messages to a manager (one «5 tasks are late» per person).
 */
let newBatch: Map<string, { id: string; title: string }[]> | null = null
let lateBatch: Map<string, { id: string; title: string; who: string; level: number }[]> | null = null

async function flushBatches() {
  const nb = newBatch, lb = lateBatch
  newBatch = null; lateBatch = null
  for (const [uid, list] of nb ?? []) {
    if (list.length === 1) { await notifyUsers([uid], 'WORK_TASK', { title: 'A new task for you', titleAr: 'مهمة جديدة ليك', message: list[0].title.slice(0, 140), relatedId: list[0].id }); continue }
    // S2117 (23/12): «+ 3» → «and 3 more tasks» / «و3 مهام كمان» (the number stays, owner rule S870)
    const head = list.slice(0, 3).map((x) => `• ${x.title.slice(0, 60)}`).join('\n'), more = list.length - 3
    const some = head + (more > 0 ? `\nand ${more} more task${more === 1 ? '' : 's'}` : '')
    const someAr = head + (more > 0 ? `\nو${arCount(more, AR_NOUN.task)} كمان` : '')
    await notifyUsers([uid], 'WORK_TASK', { title: `You have ${list.length} new tasks today`, titleAr: `مهام جديدة ليك النهارده (${list.length})`, message: some, messageAr: someAr, relatedId: list[0].id })
  }
  for (const [uid, list] of lb ?? []) {
    const top = list.some((x) => x.level === 2)
    if (list.length === 1) {
      const t = list[0]
      await notifyUsers([uid], 'WORK_TASK_LATE', { title: t.level === 1 ? `Late task: ${t.who}` : `Still late (to the owner): ${t.who}`, titleAr: t.level === 1 ? `مهمة متأخرة: ${t.who}` : `لسه متأخرة (للمالك): ${t.who}`, message: t.title, relatedId: t.id })
      continue
    }
    const some = list.slice(0, 4).map((x) => `• ${x.who}: ${x.title.slice(0, 50)}`).join('\n') + (list.length > 4 ? `\n+ ${list.length - 4}` : '')
    await notifyUsers([uid], 'WORK_TASK_LATE', { title: `${list.length} tasks are late${top ? ' (to the owner)' : ''}`, titleAr: `مهام متأخرة (${list.length})${top ? ' — للمالك' : ''}`, message: some, messageAr: some, relatedId: list[0].id })
  }
}

/** Make one automatic task for a thing (never twice for the same thing while it is open or done today). */
async function makeTask(settings: AutoSettings, kind: string, ref: string, campusId: string | null, extra: { title?: string; href?: string; linkType?: string; linkId?: string; steps?: string[]; assigneeId?: string | null; deadlineAt?: Date } = {}) {
  const k = autoKind(kind)
  const s = settings.kinds[kind]
  if (!k || !s?.on) return null
  const key = sourceKey(kind, ref)
  if (await prisma.workTask.findFirst({ where: { sourceKey: key }, select: { id: true } })) return null
  // 10-ب: the group's own instructor when the caller knows him (a named person in the settings still wins)
  const assigneeId = s.assignee.kind !== 'USER' && extra.assigneeId ? extra.assigneeId : await assigneeFor(s, campusId)
  if (!assigneeId) return null
  const t = await prisma.workTask.create({
    data: {
      title: (extra.title ?? k.ar).slice(0, 200), notes: k.en, assigneeId, createdById: assigneeId, dueDate: cairoToday(), priority: k.priority, status: 'TODO', repeat: 'NONE',
      autoKind: kind, sourceKey: key, campusId, href: extra.href ?? k.href, deadlineAt: extra.deadlineAt ?? new Date(Date.now() + s.hours * 3_600_000), linkType: extra.linkType ?? null, linkId: extra.linkId ?? null,
      ...(extra.steps?.length && { steps: extra.steps.map((text, i) => ({ id: `s${i}`, text, done: false })) }),
    },
    select: { id: true },
  })
  if (newBatch) newBatch.set(assigneeId, [...(newBatch.get(assigneeId) ?? []), { id: t.id, title: extra.title ?? k.ar }])
  else await notifyUsers([assigneeId], 'WORK_TASK', { title: 'A new task for you', titleAr: 'مهمة جديدة ليك', message: (extra.title ?? k.ar).slice(0, 140), relatedId: t.id })
  await logTask(t.id, null, 'AUTO', kind)
  return t.id
}

/** S495: kinds made because a person asked (not found by the sweep) — the sweep never closes them */
const ASKED_KINDS = new Set(['TEACHER_FOLLOWUP'])

/**
 * S495 (owner 8/12): an instructor asks the office to follow a student up. One task a student a day (a second ask the same day
 * = { already: true }). The task carries who asked, why and the note.
 */
export async function requestFollowUp(byUserId: string, student: { id: string; name: string; campusId: string | null }, note: string, reasons: string[], groupCampusId: string | null = null) {
  const settings = await autoSettings()
  const ref = `${student.id}:${cairoToday()}`
  if (await prisma.workTask.findFirst({ where: { sourceKey: sourceKey('TEACHER_FOLLOWUP', ref) }, select: { id: true } })) return { already: true, taskId: null }
  if (!settings.kinds.TEACHER_FOLLOWUP?.on) return { already: false, taskId: null, off: true }
  const by = (await staffNames([byUserId])).get(byUserId) ?? ''
  const why = reasons.map((r) => r.toLowerCase().replace(/_/g, ' ')).join(', ')
  // owner 8/12: the front desk of the GROUP's place (a branch, or the online place for online / recorded groups); a place
  // with nobody in that job → the instructor's own branch → the main branch → (none) the branch managers
  const a = settings.kinds.TEACHER_FOLLOWUP?.assignee
  const role = a?.kind === 'ROLE' ? a.role : null
  const own = await prisma.teacher.findFirst({ where: { userId: byUserId }, select: { campusId: true } })
  const main = await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, select: { id: true } })
  const order = [...new Set([groupCampusId, own?.campusId, main?.id, student.campusId].filter((x): x is string => !!x))]
  let campusId = order[0] ?? student.campusId
  const rel = role ? PROFILE_CAMPUS(role) : undefined
  if (role && rel) for (const c of order) {
    if (await prisma.user.count({ where: { isActive: true, role: role as never, [rel]: { campusId: c } } })) { campusId = c; break }
  }
  const taskId = await makeTask(settings, 'TEACHER_FOLLOWUP', ref, campusId, {
    title: `${autoKind('TEACHER_FOLLOWUP')!.ar}: ${student.name}`, href: `/dashboard/students/${student.id}`, linkType: 'STUDENT', linkId: student.id,
    steps: [`${by ? `من ${by}` : 'من المدرّس'}${why ? ` — ${why}` : ''}`, ...(note ? [note] : []), 'كلّم العيلة وسجّل المكالمة في سجل التواصل'].map((x) => x.slice(0, 200)),
  })
  return { already: false, taskId }
}

/** S174: close the open automatic tasks of a kind whose thing is solved (refs no longer needed). */
async function closeSolved(kind: string, stillNeeded: Set<string>, prefix = '') {
  const open = await prisma.workTask.findMany({ where: { autoKind: kind, status: { not: 'DONE' }, ...(prefix ? { sourceKey: { startsWith: `${kind}:${prefix}` } } : {}) }, select: { id: true, sourceKey: true } })
  const done = open.filter((t) => !stillNeeded.has(t.sourceKey ?? ''))
  if (done.length) {
    await prisma.workTask.updateMany({ where: { id: { in: done.map((t) => t.id) } }, data: { status: 'DONE', doneAt: new Date(), autoClosedAt: new Date() } })
    for (const t of done) await logTask(t.id, null, 'AUTO_CLOSED', null)
  }
  return done.length
}

/** The whole sweep: make what is needed, close what is solved, climb what is late. */
export async function autoTasksSweep() {
  const out = { made: 0, closed: 0, escalated: 0 }
  newBatch = new Map(); lateBatch = new Map()
  try {
    const settings = await autoSettings()
    const today = cairoToday(), tomorrow = addDays(today, 1)
    const campuses = await prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true, kind: true } })
    const need = new Map<string, Set<string>>()
    const want = async (kind: string, ref: string, campusId: string | null, extra?: Parameters<typeof makeTask>[4]) => {
      const set = need.get(kind) ?? new Set<string>(); set.add(sourceKey(kind, ref)); need.set(kind, set)
      if (await makeTask(settings, kind, ref, campusId, extra)) out.made++
    }

    // ── S150: the daily front-desk list, per branch, only when there is something ──
    const dow = day(tomorrow).getUTCDay()
    for (const c of campuses) {
      // S164: open / close lists — main branches only (a partner place is not ours to open; «Online» has no door)
      if (c.kind === 'MAIN') {
        await want('OPEN_BRANCH', `${c.id}:${today}`, c.id, { title: `${autoKind('OPEN_BRANCH')!.ar} — ${c.name}`, steps: settings.shiftLists.OPEN_BRANCH })
        await want('CLOSE_BRANCH', `${c.id}:${today}`, c.id, { title: `${autoKind('CLOSE_BRANCH')!.ar} — ${c.name}`, steps: settings.shiftLists.CLOSE_BRANCH })
      }
      const cashBoxes = await prisma.moneyAccount.findMany({ where: { campusId: c.id, kind: 'CASH', isActive: true }, select: { id: true } })
      const counted = cashBoxes.length ? await prisma.cashCount.count({ where: { accountId: { in: cashBoxes.map((a) => a.id) }, date: day(today) } }) : 0
      if (cashBoxes.length && !counted) await want('OPEN_CASH', `${c.id}:${today}`, c.id)
      const late = await prisma.crmContact.count({ where: { campusId: c.id, status: 'OPEN', firstContactAt: null, firstDueAt: { lt: new Date() } } })
      if (late) await want('CALL_LATE_CONTACTS', `${c.id}:${today}`, c.id, { title: `${autoKind('CALL_LATE_CONTACTS')!.ar} (${late})` })
      const groups = await prisma.classSection.findMany({ where: { campusId: c.id, status: 'ACTIVE' }, select: { id: true, campusId: true, scheduleSlots: true } })
      // 1-ج: tomorrow's times (a temporary period's times inside it)
      const times = await (await import('@/lib/groups/calendar-exceptions')).slotsOnDate(groups, tomorrow)
      const tomorrowGroups = groups.filter((g) => (times.get(g.id) ?? []).some((s) => s.dayOfWeek === dow)).length
      if (tomorrowGroups) await want('CONFIRM_TOMORROW', `${c.id}:${today}`, c.id, { title: `${autoKind('CONFIRM_TOMORROW')!.ar} (${arCount(tomorrowGroups, AR_NOUN.group)})` })
      const overdue = await prisma.feeInvoice.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: day(today) }, OR: [{ classSection: { campusId: c.id } }, { classSectionId: null, student: { campusId: c.id } }] } })
      if (overdue) await want('COLLECT_OVERDUE', `${c.id}:${today}`, c.id, { title: `${autoKind('COLLECT_OVERDUE')!.ar} (${overdue})` })
      const campusStudents = (await prisma.student.findMany({ where: { campusId: c.id }, select: { id: true } })).map((x) => x.id)
      const requests = campusStudents.length ? await prisma.studentRequest.count({ where: { status: 'PENDING', studentId: { in: campusStudents } } }) : 0
      if (requests) await want('TODAY_REQUESTS', `${c.id}:${today}`, c.id, { title: `${autoKind('TODAY_REQUESTS')!.ar} (${requests})` })
    }

    // ── S160 / S171: tasks from what happens ──
    const below = await prisma.classSection.findMany({ where: { startAlertedAt: { not: null }, startDate: null, cancelledAt: null, startConfirmedAt: null, status: 'ACTIVE' }, select: { id: true, campusId: true, className: true, sectionName: true } })
    for (const g of below) await want('GROUP_BELOW_MIN', g.id, g.campusId, { title: `${autoKind('GROUP_BELOW_MIN')!.ar}: ${g.className} ${g.sectionName}`.trim(), href: `/dashboard/groups?group=${g.id}`, linkType: 'GROUP', linkId: g.id })
    const running = await prisma.classSection.findMany({ where: { status: 'ACTIVE', startDate: { not: null }, kind: { not: 'RECORDED' } }, select: { id: true, campusId: true, className: true, sectionName: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } } })
    for (const g of running.filter((x) => x._count.enrollments > 0 && x._count.enrollments < settings.shrinkBelow)) await want('GROUP_SHRANK', g.id, g.campusId, { title: `${autoKind('GROUP_SHRANK')!.ar}: ${g.className} ${g.sectionName} (${g._count.enrollments})`, href: `/dashboard/groups?group=${g.id}`, linkType: 'GROUP', linkId: g.id })
    // S1720: red / yellow groups (the daily loss check stored them; «open it anyway» keeps one quiet) · S1725 expenses
    if (settings.kinds.GROUP_LOSS?.on) for (const g of await (await import('@/lib/loss/engine')).lossForTasks()) await want('GROUP_LOSS', g.id, g.campusId, { title: `${autoKind('GROUP_LOSS')!.ar}: ${g.name} (${g.students}${g.breakEven != null ? ` من ${g.breakEven}` : ''})`, href: `/dashboard/groups?group=${g.id}`, linkType: 'GROUP', linkId: g.id })
    if (settings.kinds.BRANCH_EXPENSES?.on) for (const c of await (await import('@/lib/loss/engine')).branchesMissingExpenses()) await want('BRANCH_EXPENSES', `${c.id}:${c.month}`, c.id, { title: `${autoKind('BRANCH_EXPENSES')!.ar}: ${c.name} (${c.month})` })
    const renewNo = await prisma.renewalRequest.findMany({ where: { status: 'NO', respondedAt: { gte: new Date(Date.now() - 14 * 86_400_000) } }, select: { id: true, studentId: true } })
    const renewStudents = new Map((await prisma.student.findMany({ where: { id: { in: renewNo.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true, campusId: true } })).map((x) => [x.id, x]))
    for (const r of renewNo) { const st = renewStudents.get(r.studentId); if (st) await want('RENEWAL_NO', r.id, st.campusId, { title: `${autoKind('RENEWAL_NO')!.ar}: ${st.firstName} ${st.lastName}`, href: `/dashboard/students/${r.studentId}`, linkType: 'STUDENT', linkId: r.studentId }) }
    // S1331: one task per guest per ask (a newer ask after the call makes a new one)
    if (settings.kinds.EVENT_GUEST?.on) for (const g of (await (await import('@/lib/events/guest-staff')).guestCounts(null)).hot) {
      const last = Math.max(...[g.giftDoneAt, g.trialAt, g.callAt].map((d) => d?.getTime() ?? 0))
      await want('EVENT_GUEST', `${g.id}:${last}`, g.campusId, { title: `${autoKind('EVENT_GUEST')!.ar}: ${g.childName}` })
    }
    const since = day(addDays(today, -21))
    const recent = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: since }, studentEnrollment: { status: 'ACTIVE' } }, select: { studentEnrollmentId: true, status: true, attendanceDate: true, studentEnrollment: { select: { studentId: true, student: { select: { firstName: true, lastName: true, campusId: true } } } } }, orderBy: { attendanceDate: 'desc' }, take: 5000 })
    const byEnr = new Map<string, typeof recent>()
    for (const r of recent) byEnr.set(r.studentEnrollmentId, [...(byEnr.get(r.studentEnrollmentId) ?? []), r])
    for (const [enr, rows] of byEnr) {
      if (rows.length >= 2 && rows[0].status === 'ABSENT' && rows[1].status === 'ABSENT') {
        const st = rows[0].studentEnrollment
        await want('ABSENT_TWICE', `${enr}:${rows[0].attendanceDate.toISOString().slice(0, 10)}`, st.student.campusId, { title: `${autoKind('ABSENT_TWICE')!.ar}: ${st.student.firstName} ${st.student.lastName}`, href: `/dashboard/students/${st.studentId}`, linkType: 'STUDENT', linkId: st.studentId })
      }
    }
    const lateComplaints = await prisma.complaint.findMany({ where: { escalatedAt: { not: null }, firstReplyAt: null, status: { in: ['NEW', 'PENDING', 'IN_PROGRESS'] } }, select: { id: true, number: true, campusId: true } })
    for (const c of lateComplaints) await want('COMPLAINT_LATE', c.id, c.campusId, { title: `${autoKind('COMPLAINT_LATE')!.ar} ${c.number ?? ''}`.trim(), href: '/dashboard/complaints' })
    const week = await prisma.feeInvoice.findMany({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: day(addDays(today, -7)) } }, select: { id: true, studentId: true, student: { select: { firstName: true, lastName: true, campusId: true } } }, take: 500 })
    const perStudent = new Map<string, (typeof week)[number]>()
    for (const i of week) if (!perStudent.has(i.studentId)) perStudent.set(i.studentId, i)
    for (const i of perStudent.values()) await want('INVOICE_LATE_7', i.studentId, i.student.campusId, { title: `${autoKind('INVOICE_LATE_7')!.ar}: ${i.student.firstName} ${i.student.lastName}`, href: `/dashboard/students/${i.studentId}`, linkType: 'STUDENT', linkId: i.studentId })
    const newContacts = await prisma.crmContact.findMany({ where: { status: 'OPEN', firstContactAt: null, createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) }, kind: 'FAMILY' }, select: { id: true, name: true, campusId: true }, take: 300 })
    for (const c of newContacts) await want('CRM_NEW', c.id, c.campusId, { title: `${autoKind('CRM_NEW')!.ar}: ${c.name ?? ''}`.trim(), href: `/dashboard/crm/${c.id}` })

    // Item 10: students who stopped opening the lessons (step 3) + parts of lessons where many stop
    const quiet = await (await import('@/lib/followup/engine')).quietForTasks()
    for (const q of quiet) await want('PLATFORM_INACTIVE', `${q.studentId}:${q.lastActiveAt.toISOString().slice(0, 10)}`, q.campusId, { title: `${autoKind('PLATFORM_INACTIVE')!.ar}: ${q.name}`, href: `/dashboard/students/${q.studentId}`, linkType: 'STUDENT', linkId: q.studentId })
    // 10-ب: «needs support» once a month — the instructor follows him; absences → the secretary calls the family
    if (settings.kinds.EDU_SUPPORT?.on || settings.kinds.EDU_ATTENDANCE?.on) {
      const ym = today.slice(0, 7)
      for (const x of await (await import('@/lib/education/engine')).supportForTasks()) {
        await want('EDU_SUPPORT', `${x.studentId}:${ym}`, x.campusId, { title: `${autoKind('EDU_SUPPORT')!.ar}: ${x.name}`, href: `/dashboard/students/${x.studentId}`, linkType: 'STUDENT', linkId: x.studentId, assigneeId: x.teacherUserId })
        if (x.attendance) await want('EDU_ATTENDANCE', `${x.studentId}:${ym}`, x.campusId, { title: `${autoKind('EDU_ATTENDANCE')!.ar}: ${x.name}`, href: `/dashboard/students/${x.studentId}`, linkType: 'STUDENT', linkId: x.studentId })
      }
    }
    // step 4 (owner 4/12): high risk of leaving → the secretary calls the family (one task per student per 14 days)
    if (settings.kinds.CHURN_RISK?.on) for (const x of await (await import('@/lib/churn/engine')).churnForTasks()) await want('CHURN_RISK', x.ref, x.campusId, { title: `${autoKind('CHURN_RISK')!.ar}: ${x.name}`, href: `/dashboard/students/${x.studentId}`, linkType: 'STUDENT', linkId: x.studentId })
    if (settings.kinds.LESSON_QUESTION?.on) for (const x of await (await import('@/lib/ask/engine')).questionsForTasks()) await want('LESSON_QUESTION', x.ref, x.campusId, { title: `${autoKind('LESSON_QUESTION')!.ar}: ${x.name}`, href: '/dashboard/lesson-questions', linkType: 'GROUP', linkId: x.groupId, assigneeId: x.assigneeId, deadlineAt: x.deadlineAt })
    // 3-أ: today's and tomorrow's planned sessions (today's stays open until its session, so it can be late)
    if (settings.kinds.LESSON_PREP?.on) for (const d of [today, tomorrow]) for (const x of await (await import('@/lib/lesson-plan/quality')).prepTomorrow(d)) await want('LESSON_PREP', x.ref, x.campusId, { title: `${autoKind('LESSON_PREP')!.ar}: ${x.name}`, href: `/dashboard/work`, linkType: 'GROUP', linkId: x.groupId, steps: x.steps, assigneeId: x.teacherUserId, deadlineAt: x.deadlineAt })
    if (settings.kinds.EXIT_REVIEW?.on) for (const h of await (await import('@/lib/followup/exits-engine')).exitHotspots()) await want('EXIT_REVIEW', h.key, null, { title: `${autoKind('EXIT_REVIEW')!.ar}: ${h.title}`, href: h.href })
    // S2486 / S2487 (owner 24/12): the child's face — 😕 three sessions in a row → the secretary calls; a session most children disliked → review it
    if (settings.kinds.CHILD_SAD?.on) for (const x of await (await import('@/lib/session-marks/engine')).sadChildren()) await want('CHILD_SAD', x.ref, x.campusId, { title: `${autoKind('CHILD_SAD')!.ar}: ${x.name}`, href: `/dashboard/students/${x.studentId}`, linkType: 'STUDENT', linkId: x.studentId })
    if (settings.kinds.SESSION_DISLIKED?.on) for (const x of await (await import('@/lib/session-marks/engine')).dislikedSessions()) await want('SESSION_DISLIKED', x.ref, null, { title: `${autoKind('SESSION_DISLIKED')!.ar}: ${x.title}`, href: `/dashboard/curriculum/session/${x.sessionId}` })
    // S547: incidents that need a look → the person given the follow-up, else the branch manager (closes by itself)
    if (settings.kinds.INCIDENT_FOLLOW?.on) for (const x of await (await import('@/lib/incidents/engine')).incidentsForTasks()) await want('INCIDENT_FOLLOW', x.ref, x.campusId, { title: `${autoKind('INCIDENT_FOLLOW')!.ar}: ${x.title}`, href: `/dashboard/incidents?id=${x.id}`, ...(x.ownerId && { assigneeId: x.ownerId }) })
    // S1730: schools with no workshop for a long time → one task per school and last workshop
    if (settings.kinds.SCHOOL_QUIET?.on) for (const x of await (await import('@/lib/schools/board')).schoolsForTasks()) await want('SCHOOL_QUIET', x.ref, x.campusId, { title: `${autoKind('SCHOOL_QUIET')!.ar}: ${x.name}`, href: `/dashboard/schools/board?school=${x.id}` })
    // S2409: a partner going quiet → one task a month for the person in charge of it (closes by itself when it picks up)
    if (settings.kinds.PARTNER_QUIET?.on) for (const q of await (await import('@/lib/partners/quiet')).quietPartners()) await want('PARTNER_QUIET', `${q.id}:${today.slice(0, 7)}`, q.campusId, { title: `${autoKind('PARTNER_QUIET')!.ar}: ${q.name} — ${q.reasons.map((r) => r.ar).join('، ')}`, href: `/dashboard/partners/${q.id}?tab=card`, ...(q.managerId && { assigneeId: q.managerId }) })

    // NO_SUBSTITUTE: an approved instructor absence in the next 3 days with a group and no confirmed substitute
    const soon = await prisma.teacherAbsence.findMany({ where: { status: 'APPROVED', date: { gte: day(today), lte: day(addDays(today, 3)) } }, select: { id: true, date: true, scope: true, classSectionId: true, teacherId: true, teacher: { select: { firstName: true, lastName: true, campusId: true } } } })
    for (const a of soon) {
      const covered = await prisma.substituteAssignment.count({ where: { teacherAbsenceId: a.id, status: 'CONFIRMED' } })
      if (covered) continue
      const d = a.date.toISOString().slice(0, 10)
      await want('NO_SUBSTITUTE', a.id, a.teacher.campusId, { title: `${autoKind('NO_SUBSTITUTE')!.ar}: ${a.teacher.firstName} ${a.teacher.lastName} — ${d}`, href: '/dashboard/absence-requests' })
    }

    // ── S174: close what is solved (the daily list: only today's, older ones close at the end of their day) ──
    for (const k of AUTO_KINDS) if (!ASKED_KINDS.has(k.key)) out.closed += await closeSolved(k.key, need.get(k.key) ?? new Set())

    // ── S172: late ones climb ──
    const late = await prisma.workTask.findMany({ where: { autoKind: { not: null }, status: { not: 'DONE' }, deadlineAt: { lt: new Date() }, escalation: { lt: 2 } }, select: { id: true, autoKind: true, title: true, deadlineAt: true, escalation: true, campusId: true, assigneeId: true } })
    for (const t of late) {
      // a session not prepared: the branch manager hears at once (never the owner)
      const level = t.autoKind === 'LESSON_PREP' ? 1 : escalationLevel(t.deadlineAt!, new Date(), settings.escalateAfterHours)
      if (level <= t.escalation) continue
      await prisma.workTask.update({ where: { id: t.id }, data: { escalation: level } })
      await logTask(t.id, null, 'CLIMBED', level === 1 ? 'branch manager' : 'owner')
      const who = (await staffNames([t.assigneeId])).get(t.assigneeId) ?? ''
      const to = level === 1 ? await managerUserIds(t.campusId) : (await prisma.user.findMany({ where: { role: 'SUPER_ADMIN' as never, isActive: true }, select: { id: true } })).map((u) => u.id)
      for (const u of to.filter((x) => x !== t.assigneeId)) lateBatch?.set(u, [...(lateBatch.get(u) ?? []), { id: t.id, title: t.title, who, level }])
      out.escalated++
    }
  } catch (e) { console.error('[WORK_AUTO]', e) }
  await flushBatches().catch((e) => console.error('[WORK_AUTO] messages', e))
  return out
}

let last = 0
/** From «your work today»: at most every 10 minutes. */
export async function autoTasksThrottled() {
  if (Date.now() - last < 10 * 60_000) return
  last = Date.now()
  await autoTasksSweep()
}
