/**
 * Tasks development batch 3-b (owner 3/12) — server side. Pure rules: ./more-rules.ts.
 *  S162  projects the system suggests (new branch / track / staff member, month end) — start or dismiss, once each
 *  S163  meetings: who came, notes, each decision → a task; the next meeting checks the decisions of the one before
 *  S159  a project's budget and the expenses linked to it (from the treasury's expenses)
 *  S169  points + «employee of the month»
 */
import { prisma } from '@/lib/prisma'
import { arCount } from '@/lib/i18n/plural'
import { checkPermission } from '@/lib/rbac'
import { cairoToday, cairoMonthStart } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { notifyUsers } from '@/lib/notifications/events'
import { WorkError, createProject, people, saveTask, taskFor, visibleIds } from './engine'
import { logTask } from './log'
import { leaderboard, projectSuggestions, taskPoints } from './more-rules'
import { doneOnTime } from './report-rules'

type User = { id: string; role: string }
const can = (u: User, a: 'create' | 'read' | 'update') => checkPermission(u.role as never, 'work_tasks', a)
const STAFF = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']

// ── S162 suggested projects ──
const DONE_KEY = 'work.suggestionsDone'
export async function suggestions(user: User) {
  if (!can(user, 'create')) return []
  const since = new Date(Date.now() - 14 * 86_400_000)
  const [campuses, tracks, staffUsers, done] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true, createdAt: { gte: since } }, select: { id: true, name: true, createdAt: true, kind: true } }),
    prisma.track.findMany({ where: { createdAt: { gte: since } }, select: { id: true, name: true, createdAt: true } }),
    prisma.user.findMany({ where: { isActive: true, role: { in: STAFF as never }, createdAt: { gte: since } }, select: { id: true, createdAt: true } }),
    getSetting<string[]>(DONE_KEY, []),
  ])
  const names = await staffNames(staffUsers.map((u) => u.id))
  return projectSuggestions({ today: cairoToday(), campuses, tracks, staff: staffUsers.map((u) => ({ id: u.id, name: names.get(u.id) ?? '—', createdAt: u.createdAt })), existingRefs: new Set(done) })
}

export async function actOnSuggestion(user: User, key: string, action: 'START' | 'DISMISS') {
  const s = (await suggestions(user)).find((x) => x.key === key)
  if (!s) throw new WorkError('NOT_FOUND', 'Suggestion not found · الاقتراح مش موجود')
  let projectId: string | null = null
  if (action === 'START') projectId = (await createProject(user, { title: s.title, templateKey: s.template, startDate: cairoToday() })).id
  await setSetting(DONE_KEY, [...new Set([...(await getSetting<string[]>(DONE_KEY, [])), key])].slice(-500))
  return { projectId }
}

// ── S163 meetings ──
/** Who opens a meeting: whoever made it or was in it; the managers of its place (a branch manager never reads another
 *  branch's meeting, nor the company's own — found 26/12). */
async function meetingRule(user: User) {
  const p = can(user, 'read') ? await loadPlaces(user) : null
  return (m: { createdById: string; attendeeIds: unknown; campusId: string | null }) =>
    m.createdById === user.id || ((m.attendeeIds as string[] | null) ?? []).includes(user.id) || (!!p && (p.all || (!!m.campusId && p.campusIds.includes(m.campusId))))
}
export async function listMeetings(user: User) {
  const seen = await meetingRule(user)
  const rows = await prisma.workMeeting.findMany({ orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 200 })
  const mine = rows.filter(seen).slice(0, 100)
  const counts = await prisma.workTask.groupBy({ by: ['linkId', 'status'], where: { linkType: 'MEETING', linkId: { in: mine.map((m) => m.id) } }, _count: { _all: true } })
  return mine.map((m) => {
    const c = counts.filter((x) => x.linkId === m.id)
    return { id: m.id, title: m.title, date: m.date, kind: m.kind, meetAt: m.meetAt, state: m.state, attendees: ((m.attendeeIds as string[] | null) ?? []).length, decisions: c.reduce((s, x) => s + x._count._all, 0), open: c.filter((x) => x.status !== 'DONE').reduce((s, x) => s + x._count._all, 0) }
  })
}

export async function getMeeting(user: User, id: string) {
  const m = await prisma.workMeeting.findUnique({ where: { id } })
  if (!m) throw new WorkError('NOT_FOUND', 'Meeting not found · الاجتماع مش موجود')
  const att = (m.attendeeIds as string[] | null) ?? []
  if (!(await meetingRule(user))(m)) throw new WorkError('FORBIDDEN', 'Not your meeting · مش اجتماعك')
  const [tasks, prevTasks, prev] = await Promise.all([
    prisma.workTask.findMany({ where: { linkType: 'MEETING', linkId: id }, orderBy: { order: 'asc' } }),
    m.previousId ? prisma.workTask.findMany({ where: { linkType: 'MEETING', linkId: m.previousId } }) : Promise.resolve([]),
    m.previousId ? prisma.workMeeting.findUnique({ where: { id: m.previousId }, select: { id: true, title: true, date: true } }) : Promise.resolve(null),
  ])
  const names = await staffNames([...att, ...tasks.map((t) => t.assigneeId), ...prevTasks.map((t) => t.assigneeId), m.createdById])
  const row = (t: (typeof tasks)[number]) => ({ id: t.id, title: t.title, status: t.status, dueDate: t.dueDate, assignee: names.get(t.assigneeId) ?? '—' })
  return { ...m, canClose: m.state === 'PREPARED' && (m.createdById === user.id || can(user, 'create')), attendees: att.map((a) => ({ id: a, name: names.get(a) ?? '—' })), by: names.get(m.createdById) ?? '—', decisions: tasks.map(row), previous: prev ? { ...prev, decisions: prevTasks.map(row) } : null }
}

export async function createMeeting(user: User, v: { title: string; date: string; attendeeIds?: string[]; notes?: string | null; previousId?: string | null; decisions?: { title: string; assigneeId?: string | null; dueDate?: string | null }[] }) {
  if (!can(user, 'create')) throw new WorkError('FORBIDDEN', 'Managers record meetings · المديرين بس اللي بيسجّلوا الاجتماعات')
  const allowed = new Set((await people(user)).map((p) => p.id))
  const attendeeIds = [...new Set((v.attendeeIds ?? []).filter((id) => allowed.has(id)))].slice(0, 50)
  const p = await loadPlaces(user)
  const m = await prisma.workMeeting.create({ data: { title: v.title.trim().slice(0, 200), date: v.date, notes: v.notes?.trim() || null, attendeeIds, previousId: v.previousId || null, campusId: p.all ? null : p.primary, createdById: user.id } })
  let n = 0
  for (const d of (v.decisions ?? []).filter((x) => x.title?.trim()).slice(0, 30)) {
    const t = await saveTask(user, null, { title: d.title, assigneeId: d.assigneeId || user.id, dueDate: d.dueDate || null, linkType: 'MEETING', linkId: m.id })
    await prisma.workTask.update({ where: { id: t.id }, data: { order: n++ } })
  }
  await notifyUsers(attendeeIds.filter((id) => id !== user.id), 'WORK_TASK', { title: `Meeting notes: ${m.title}`, titleAr: `محضر اجتماع: ${m.title}`, message: `${n} decision(s)`, messageAr: arCount(n, { one: 'قرار', two: 'قرارين', few: 'قرارات' }), relatedId: m.id })
  return { id: m.id, decisions: n }
}

// ── S159 project budget ──
export async function projectMoney(user: User, projectId: string) {
  const pr = await prisma.workProject.findUnique({ where: { id: projectId }, select: { id: true, budget: true, ownerId: true, createdById: true } })
  if (!pr) throw new WorkError('NOT_FOUND', 'Project not found · المشروع مش موجود')
  const linked = await prisma.expense.findMany({ where: { workProjectId: projectId, isDeleted: false }, select: { id: true, title: true, amount: true, date: true }, orderBy: { date: 'desc' } })
  const spent = linked.reduce((s, e) => s + Number(e.amount), 0)
  const canLink = checkPermission(user.role as never, 'expenses', 'update')
  const p = await loadPlaces(user)
  const pickable = canLink ? await prisma.expense.findMany({ where: { isDeleted: false, workProjectId: null, date: { gte: new Date(Date.now() - 90 * 86_400_000) }, ...(p.all ? {} : { campusId: { in: p.campusIds } }) }, select: { id: true, title: true, amount: true, date: true }, orderBy: { date: 'desc' }, take: 50 }) : []
  const budget = pr.budget == null ? null : Number(pr.budget)
  return { budget, spent: Math.round(spent * 100) / 100, left: budget == null ? null : Math.round((budget - spent) * 100) / 100, over: budget != null && spent > budget, linked: linked.map((e) => ({ ...e, amount: Number(e.amount) })), pickable: pickable.map((e) => ({ ...e, amount: Number(e.amount) })), canLink, canBudget: pr.ownerId === user.id || pr.createdById === user.id || can(user, 'update') }
}

export async function setBudget(user: User, projectId: string, budget: number | null) {
  const pr = await prisma.workProject.findUnique({ where: { id: projectId }, select: { ownerId: true, createdById: true } })
  if (!pr) throw new WorkError('NOT_FOUND', 'Project not found · المشروع مش موجود')
  if (pr.ownerId !== user.id && pr.createdById !== user.id && !can(user, 'update')) throw new WorkError('FORBIDDEN', 'Not your project · ده مش مشروعك')
  await prisma.workProject.update({ where: { id: projectId }, data: { budget: budget == null ? null : Math.max(0, Math.round(budget * 100) / 100) } })
  return { budget }
}

export async function linkExpense(user: User, projectId: string, expenseId: string, link: boolean) {
  if (!checkPermission(user.role as never, 'expenses', 'update')) throw new WorkError('FORBIDDEN', 'Finance people link expenses · المالية بس اللي تربط المصاريف')
  const e = await prisma.expense.findUnique({ where: { id: expenseId }, select: { campusId: true, workProjectId: true } })
  if (!e) throw new WorkError('NOT_FOUND', 'Expense not found · المصروف مش موجود')
  const p = await loadPlaces(user)
  if (!p.all && !p.campusIds.includes(e.campusId)) throw new WorkError('FORBIDDEN', 'Not your place · مش مكانك')
  await prisma.expense.update({ where: { id: expenseId }, data: { workProjectId: link ? projectId : null } })
  return { linked: link }
}

// ── S169 points ──
/** Points of the people this person sees, over N days + the employee of last month. */
export async function points(user: User, days = 30) {
  if (!can(user, 'read')) throw new WorkError('FORBIDDEN', 'No access · مالكش صلاحية')
  const ids = await visibleIds(user)
  const who = ids && ids.length ? { assigneeId: { in: ids } } : {}
  const since = new Date(Date.now() - days * 86_400_000)
  const today = cairoToday(), thisMonth = cairoMonthStart(today.slice(0, 7))
  const lastMonth = new Date(thisMonth); lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1)
  const pick = { assigneeId: true, createdById: true, status: true, dueDate: true, doneAt: true, deadlineAt: true, autoKind: true, campusId: true, createdAt: true, priority: true } as const
  const [recent, prev] = await Promise.all([
    prisma.workTask.findMany({ where: { ...who, status: 'DONE', doneAt: { gte: since } }, select: pick }),
    prisma.workTask.findMany({ where: { ...who, status: 'DONE', doneAt: { gte: lastMonth, lt: thisMonth } }, select: pick }),
  ])
  const score = (rows: typeof recent) => leaderboard(rows.map((t) => ({ assigneeId: t.assigneeId, points: taskPoints({ onTime: doneOnTime(t), priority: t.priority, autoKind: t.autoKind, assigneeId: t.assigneeId, createdById: t.createdById }) })))
  const board = score(recent), month = score(prev)
  const names = await staffNames([...board.map((b) => b.id), ...month.map((b) => b.id)])
  return { days, board: board.map((b) => ({ ...b, name: names.get(b.id) ?? '—' })), employeeOfMonth: month[0] ? { ...month[0], name: names.get(month[0].id) ?? '—', month: lastMonth.toISOString().slice(0, 7) } : null }
}

export { taskFor, logTask }
