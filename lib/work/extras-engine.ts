/**
 * Tasks development batch 3-a (owner 3/12) — server side. Pure rules: ./report-rules.ts.
 *  S166  comments with @mentions + the task's log (who did what)
 *  S156 / S175  the team report: each person's on-time %, and «why are we late»
 *  S155  the «tomorrow» reminder (once)
 *  S167  the Saturday summary for the owner and each branch manager
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { notifyUsers } from '@/lib/notifications/events'
import { WorkError, people, taskFor, visibleIds } from './engine'
import { autoKind } from './auto-rules'
import { projectProgress } from './rules'
import { logTask } from './log'
import { cleanMentions, needsReminder, perPerson, projectRisk, whyLate } from './report-rules'

type User = { id: string; role: string }
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function taskThread(user: User, taskId: string) {
  await taskFor(user, taskId)
  const [comments, logs] = await Promise.all([
    prisma.workComment.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' }, take: 200 }),
    prisma.workTaskLog.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' }, take: 200 }),
  ])
  const names = await staffNames([...comments.map((c) => c.authorId), ...logs.map((l) => l.userId).filter((x): x is string => !!x), ...comments.flatMap((c) => (c.mentions as string[] | null) ?? [])])
  return {
    comments: comments.map((c) => ({ id: c.id, body: c.body, author: names.get(c.authorId) ?? '—', mine: c.authorId === user.id, mentions: ((c.mentions as string[] | null) ?? []).map((id) => names.get(id) ?? '—'), createdAt: c.createdAt })),
    log: logs.map((l) => ({ action: l.action, detail: l.detail, who: l.userId ? names.get(l.userId) ?? '—' : 'TechNova', at: l.createdAt })),
  }
}

export async function addComment(user: User, taskId: string, body: string, mentions: unknown) {
  const t = await taskFor(user, taskId)
  const text = body.trim()
  if (text.length < 1) throw new WorkError('INVALID', 'Write a comment · اكتب تعليق')
  const allowed = new Set([...(await people(user)).map((p) => p.id), t.assigneeId, t.createdById])
  const ids = cleanMentions(mentions, allowed)
  const c = await prisma.workComment.create({ data: { taskId, authorId: user.id, body: text.slice(0, 3000), mentions: ids } })
  const told = [...new Set([t.assigneeId, t.createdById, ...ids])].filter((id) => id !== user.id)
  const who = (await staffNames([user.id])).get(user.id) ?? ''
  await notifyUsers(told, 'WORK_TASK', { title: `${who} commented on a task`, titleAr: `${who} علّق على مهمة`, message: `${t.title}: ${text.slice(0, 120)}`, relatedId: taskId })
  await logTask(taskId, user.id, 'COMMENT', ids.length ? `@${ids.length}` : null)
  return { id: c.id }
}

/** S156 / S175: the team report for the last N days (managers: work_tasks:read, their places). */
export async function teamReport(user: User, days: number) {
  if (!checkPermission(user.role as never, 'work_tasks', 'read')) throw new WorkError('FORBIDDEN', 'No access · مالكش صلاحية')
  const ids = await visibleIds(user)
  const since = new Date(Date.now() - Math.max(1, Math.min(365, days)) * 86_400_000)
  const tasks = await prisma.workTask.findMany({
    where: { createdAt: { gte: since }, ...(ids && ids.length ? { assigneeId: { in: ids } } : {}) },
    select: { assigneeId: true, status: true, dueDate: true, doneAt: true, deadlineAt: true, autoKind: true, campusId: true, createdAt: true },
  })
  const now = new Date(), today = cairoToday()
  const persons = perPerson(tasks, now, today)
  const kinds = whyLate(tasks, now, today)
  const names = await staffNames(persons.map((p) => p.id))
  const campuses = new Map((await prisma.campus.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  return {
    days, total: tasks.length, done: tasks.filter((t) => t.status === 'DONE').length,
    people: persons.map((p) => ({ ...p, name: names.get(p.id) ?? '—' })),
    whyLate: kinds.map((k) => ({ ...k, en: k.kind === 'MANUAL' ? 'Tasks given by hand' : autoKind(k.kind)?.en ?? k.kind, ar: k.kind === 'MANUAL' ? 'مهام اتدّت باليد' : autoKind(k.kind)?.ar ?? k.kind, places: k.places.map((p) => ({ name: campuses.get(p.id) ?? '—', n: p.n })) })),
  }
}

/** S155: «tomorrow» reminders (once per task). */
export async function remindersJob() {
  const tomorrow = addDays(cairoToday(), 1)
  const rows = await prisma.workTask.findMany({ where: { status: { not: 'DONE' }, dueDate: tomorrow, remindedAt: null }, select: { id: true, title: true, assigneeId: true, status: true, dueDate: true, remindedAt: true, snoozedUntil: true }, take: 500 })
  let n = 0
  for (const t of rows.filter((x) => needsReminder(x, tomorrow))) {
    const done = await prisma.workTask.updateMany({ where: { id: t.id, remindedAt: null }, data: { remindedAt: new Date() } })
    if (!done.count) continue
    await notifyUsers([t.assigneeId], 'WORK_TASK', { title: 'Tomorrow: a task of yours', titleAr: 'بكرة: مهمة ليك', message: t.title, relatedId: t.id })
    n++
  }
  return { reminded: n }
}

/** S167: on Saturday, a summary to the Super Admins (the whole company) and each branch manager (his places). Once a week. */
export async function weeklySummary(force = false) {
  const today = cairoToday()
  if (!force && new Date(`${today}T12:00:00Z`).getUTCDay() !== 6) return { sent: 0 }
  if (!force && (await getSetting<string>('work.weeklySent', '')) === today) return { sent: 0 }
  await setSetting('work.weeklySent', today)
  const since = new Date(Date.now() - 7 * 86_400_000)
  const managers = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'BRANCH_MANAGER'] as never } }, select: { id: true, role: true } })
  let sent = 0
  const friday = await getSetting<string>('work.fridaySent', '')
  for (const m of managers) {
    // the owner read the Friday board yesterday: one message a week, not two
    if (!force && m.role === 'SUPER_ADMIN' && friday === addDays(today, -1)) continue
    const ids = m.role === 'SUPER_ADMIN' ? null : await visibleIds({ id: m.id, role: String(m.role) })
    const who = ids && ids.length ? { assigneeId: { in: ids } } : {}
    const [done, late, projects] = await Promise.all([
      prisma.workTask.count({ where: { ...who, status: 'DONE', doneAt: { gte: since } } }),
      prisma.workTask.count({ where: { ...who, status: { not: 'DONE' }, dueDate: { lt: today } } }),
      prisma.workProject.findMany({ where: { status: 'ACTIVE', ...(m.role === 'SUPER_ADMIN' ? {} : { ownerId: { in: ids ?? [] } }) }, select: { id: true, startDate: true, dueDate: true } }),
    ])
    const tasks = await prisma.workTask.findMany({ where: { projectId: { in: projects.map((p) => p.id) } }, select: { projectId: true, status: true, dueDate: true } })
    const atRisk = projects.filter((p) => projectRisk({ ...p, ...projectProgress(tasks.filter((t) => t.projectId === p.id), today) }, today).risk).length
    // S1724: + the groups that may lose now (red / yellow, not «opened anyway»), in his places
    const losing = await (async () => { try { const { riskGroups } = await import('@/lib/loss/engine'); return (await riskGroups(await loadPlaces({ id: m.id, role: String(m.role) } as never))).length } catch { return 0 } })()
    await notifyUsers([m.id], 'WORK_WEEKLY', {
      title: 'This week in tasks', titleAr: 'المهام الأسبوع ده',
      message: `${done} done · ${late} late now · ${atRisk} project(s) at risk${losing ? ` · ${losing} group(s) may lose` : ''}`, messageAr: `${done} خلصت · ${late} متأخرة دلوقتي · ${atRisk} مشروع في خطر${losing ? ` · ${losing} جروب ممكن يخسر` : ''}`, relatedId: null,
    })
    sent++
  }
  return { sent }
}

/** For the places filter of a branch manager (used by the report page). */
export const placesOf = (user: User) => loadPlaces(user)
