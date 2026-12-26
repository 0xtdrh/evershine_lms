/**
 * S141 «Tasks & projects» (owner 2/12) — server side. Pure rules: ./rules.ts.
 *  - every staff member AND instructor has «my tasks»; anyone can add a task for himself
 *  - giving a task to someone else / making a project needs RBAC work_tasks:create (managers by default)
 *  - managers (work_tasks:read) see the tasks of the people in their places
 *  - late tasks: the person and the branch managers are told once (daily job); «your work today» shows mine + the late ones
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoToday } from '@/lib/dates/cairo'
import { loadPlaces } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { managerUserIds, notifyUsers } from '@/lib/notifications/events'
import { logTask } from './log'
import { projectRisk } from './report-rules'
import { blockedBy, cleanSteps, snoozeProblem, stepsDone, type Step } from './auto-rules'
import { isLate, nextRepeat, projectProgress, sortTasks, tasksFromTemplate, templateByKey, type Priority, type Repeat, type TemplateRole } from './rules'

export class WorkError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID' | 'FORBIDDEN', message: string) { super(message) }
}
const bad = (code: WorkError['code'], en: string, ar: string) => new WorkError(code, `${en} · ${ar}`)
type User = { id: string; role: string }
const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']
export const canUseWork = (role: string) => !PORTAL.includes(role)
const can = (u: User, a: 'create' | 'read' | 'update') => checkPermission(u.role as never, 'work_tasks', a)
/** «my tasks» outside a project keeps finished tasks this many days */
const DONE_KEEP_DAYS = 30
const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']

/** People this person may give tasks to: himself, or (work_tasks:create) staff + instructors of his places. */
export async function people(user: User) {
  if (!can(user, 'create')) return (await staffNames([user.id])).size ? [{ id: user.id, name: (await staffNames([user.id])).get(user.id)!, role: user.role }] : [{ id: user.id, name: '—', role: user.role }]
  const p = await loadPlaces(user)
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: STAFF_ROLES as never } }, select: { id: true, role: true }, take: 500 })
  let ids = users.map((u) => u.id)
  if (!p.all) {
    const inPlace = await prisma.user.findMany({
      where: { id: { in: ids }, OR: [
        { admin: { campusId: { in: p.campusIds } } }, { secretary: { campusId: { in: p.campusIds } } }, { branchManager: { campusId: { in: p.campusIds } } },
        { accountant: { campusId: { in: p.campusIds } } }, { teacher: { campusId: { in: p.campusIds } } }, { id: user.id },
      ] }, select: { id: true },
    })
    ids = inPlace.map((u) => u.id)
  }
  const names = await staffNames(ids)
  return users.filter((u) => ids.includes(u.id)).map((u) => ({ id: u.id, name: names.get(u.id) ?? '—', role: String(u.role) })).sort((a, b) => a.name.localeCompare(b.name))
}

async function mayAssignTo(user: User, assigneeId: string) {
  if (assigneeId === user.id) return true
  if (!can(user, 'create')) return false
  return (await people(user)).some((p) => p.id === assigneeId)
}

/** Tasks this person may see: his own (assigned or made), or with work_tasks:read the people of his places. */
export async function visibleIds(user: User): Promise<string[] | null> {
  if (!can(user, 'read')) return null
  const p = await loadPlaces(user)
  if (p.all) return []
  return (await people(user)).map((x) => x.id)
}

export async function listTasks(user: User, q: { scope?: 'MINE' | 'GIVEN' | 'TEAM'; projectId?: string | null; status?: string | null }) {
  const today = cairoToday()
  const team = q.scope === 'TEAM'
  const ids = team ? await visibleIds(user) : null
  if (team && ids === null) throw bad('FORBIDDEN', 'No access to the team’s tasks', 'مالكش صلاحية على مهام الفريق')
  const now = new Date()
  const where = {
    AND: [
      q.projectId ? { projectId: q.projectId } : {},
      q.status === 'OPEN' ? { status: { not: 'DONE' } } : q.status ? { status: q.status } : {},
      team ? (ids!.length ? { assigneeId: { in: ids! } } : {}) : q.projectId ? {} : q.scope === 'GIVEN' ? { createdById: user.id, assigneeId: { not: user.id } } : { assigneeId: user.id },
      // S173: a postponed task is hidden from its person until its day (the team / the giver still see it) — in the
      // query now (it was filtered after the 500-row cap)
      q.scope === 'MINE' ? { OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: today } }, { status: 'DONE' }] } : {},
      // outside a project, tasks finished more than 30 days ago are left out (they filled the 500 rows and pushed open ones out)
      !q.projectId && q.status !== 'DONE' ? { OR: [{ status: { not: 'DONE' } }, { doneAt: null }, { doneAt: { gte: new Date(now.getTime() - DONE_KEEP_DAYS * 86_400_000) } }] } : {},
    ],
  }
  if (q.projectId) await projectFor(user, q.projectId)
  const rows = await prisma.workTask.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 })
  const depStatus = new Map((await prisma.workTask.findMany({ where: { id: { in: rows.map((r) => r.dependsOnId).filter((x): x is string => !!x) } }, select: { id: true, status: true, title: true } })).map((d) => [d.id, d]))
  const names = await staffNames([...new Set(rows.flatMap((r) => [r.assigneeId, r.createdById]))])
  const projects = new Map((await prisma.workProject.findMany({ where: { id: { in: rows.map((r) => r.projectId).filter((x): x is string => !!x) } }, select: { id: true, title: true } })).map((p) => [p.id, p.title]))
  const tasks = sortTasks(rows.map((r) => ({
    id: r.id, title: r.title, notes: r.notes, status: r.status, priority: r.priority, dueDate: r.dueDate, repeat: r.repeat, projectId: r.projectId, project: r.projectId ? projects.get(r.projectId) ?? null : null,
    assigneeId: r.assigneeId, assignee: names.get(r.assigneeId) ?? '—', createdById: r.createdById, createdBy: names.get(r.createdById) ?? '—', mine: r.assigneeId === user.id, late: isLate(r, today) || (!!r.deadlineAt && r.status !== 'DONE' && r.deadlineAt < new Date()), doneAt: r.doneAt,
    autoKind: r.autoKind, href: r.href, escalation: r.escalation, autoClosed: !!r.autoClosedAt,
    steps: cleanSteps(r.steps), stepsCount: stepsDone(cleanSteps(r.steps)), snoozedUntil: r.snoozedUntil, snoozeReason: r.snoozeReason,
    dependsOn: r.dependsOnId ? { id: r.dependsOnId, title: depStatus.get(r.dependsOnId)?.title ?? '', done: depStatus.get(r.dependsOnId)?.status === 'DONE' } : null,
    blocked: blockedBy(r, (id) => depStatus.get(id)?.status),
    canManage: r.createdById === user.id || can(user, 'update'),
    needsCheck: r.needsCheck, waitingCheck: r.needsCheck && r.status === 'DONE' && !r.checkedAt, checked: !!r.checkedAt, proof: r.proof, linkType: r.linkType, linkId: r.linkId,
  })), today)
  // the numbers on the screen («N late», the board columns) counted over EVERY matching task, not the 500 rows
  // (same rule as `late` above: not done and the date passed, or the automatic deadline passed)
  const [late, byStatus] = await Promise.all([
    prisma.workTask.count({ where: { AND: [where, { status: { not: 'DONE' } }, { OR: [{ dueDate: { lt: today } }, { deadlineAt: { lt: now } }] }] } }),
    prisma.workTask.groupBy({ by: ['status'], where, _count: { _all: true } }),
  ])
  const status: Record<string, number> = {}
  for (const g of byStatus) status[g.status] = g._count._all
  return { tasks, counts: { late, status, shown: tasks.length, total: Object.values(status).reduce((a, b) => a + b, 0) } }
}

export async function saveTask(user: User, id: string | null, v: { title: string; notes?: string | null; assigneeId?: string | null; dueDate?: string | null; priority?: Priority; repeat?: Repeat; projectId?: string | null; needsCheck?: boolean; linkType?: string | null; linkId?: string | null }) {
  const assigneeId = v.assigneeId || user.id
  if (!(await mayAssignTo(user, assigneeId))) throw can(user, 'create') ? bad('FORBIDDEN', 'This person does not work in your places', 'الشخص ده مش من الناس اللي في أماكنك') : bad('FORBIDDEN', 'You can only give tasks to yourself', 'تقدر تدّي مهام لنفسك بس')
  if (v.projectId) await projectFor(user, v.projectId, true)
  const data = { title: v.title.trim().slice(0, 200), notes: v.notes?.trim() || null, assigneeId, dueDate: v.dueDate || null, priority: v.priority ?? 'NORMAL', repeat: v.repeat ?? 'NONE', projectId: v.projectId || null,
    ...(v.needsCheck !== undefined && { needsCheck: !!v.needsCheck }), ...(v.linkType !== undefined && { linkType: v.linkType || null, linkId: v.linkType ? v.linkId ?? null : null }) }
  if (!id) {
    const t = await prisma.workTask.create({ data: { ...data, createdById: user.id, status: 'TODO' }, select: { id: true } })
    await logTask(t.id, user.id, 'CREATED', data.dueDate)
    if (assigneeId !== user.id) await notifyUsers([assigneeId], 'WORK_TASK', { title: 'A new task for you', titleAr: 'مهمة جديدة ليك', message: `${data.title}${data.dueDate ? ` — ${data.dueDate}` : ''}`, relatedId: t.id })
    return t
  }
  const old = await taskFor(user, id)
  if (old.createdById !== user.id && !can(user, 'update')) throw bad('FORBIDDEN', 'Only the person who made it changes it', 'اللي عمل المهمة بس اللي يعدّلها')
  const t = await prisma.workTask.update({ where: { id }, data: { ...data, ...(data.dueDate !== old.dueDate && { lateNotifiedAt: null }) }, select: { id: true } })
  if (data.dueDate !== old.dueDate) await logTask(id, user.id, 'DATE', `${old.dueDate ?? '—'} → ${data.dueDate ?? '—'}`)
  if (assigneeId !== old.assigneeId) await logTask(id, user.id, 'PERSON', null)
  if (assigneeId !== old.assigneeId && assigneeId !== user.id) await notifyUsers([assigneeId], 'WORK_TASK', { title: 'A task was given to you', titleAr: 'مهمة اتحوّلت ليك', message: data.title, relatedId: id })
  return t
}

export async function taskFor(user: User, id: string) {
  const t = await prisma.workTask.findUnique({ where: { id } })
  if (!t) throw bad('NOT_FOUND', 'Task not found', 'المهمة مش موجودة')
  if (t.assigneeId === user.id || t.createdById === user.id) return t
  const ids = await visibleIds(user)
  if (ids && (!ids.length || ids.includes(t.assigneeId))) return t
  throw bad('FORBIDDEN', 'Not your task', 'دي مش مهمتك')
}

/** Move a task: TODO → DOING → DONE (or back). Done + repeating = the next one is made. */
export async function setStatus(user: User, id: string, status: 'TODO' | 'DOING' | 'DONE') {
  const t = await taskFor(user, id)
  if (t.assigneeId !== user.id && t.createdById !== user.id && !can(user, 'update')) throw bad('FORBIDDEN', 'Not your task', 'دي مش مهمتك')
  // S158: a task waiting for another starts only when that one is done
  if (status !== 'TODO' && t.dependsOnId) {
    const dep = await prisma.workTask.findUnique({ where: { id: t.dependsOnId }, select: { status: true, title: true } })
    if (dep && dep.status !== 'DONE') throw bad('INVALID', `Wait for «${dep.title}» first`, `استنى «${dep.title}» تخلص الأول`)
  }
  // night hunt 7/12: two taps on «done» both moved it (and made the next repeat twice) — only the tap that really changes it counts
  const moved = await prisma.workTask.updateMany({ where: { id, status: { not: status } }, data: { status, doneAt: status === 'DONE' ? new Date() : null, doneById: status === 'DONE' ? user.id : null, ...(status !== 'DONE' && { checkedAt: null, checkedById: null }) } })
  if (moved.count === 0) return { status, next: null }
  await logTask(id, user.id, status, null)
  // S153: «the manager checks it» — the giver is asked to check
  if (status === 'DONE' && t.needsCheck && t.createdById !== user.id) await notifyUsers([t.createdById], 'WORK_TASK', { title: 'A task to check', titleAr: 'مهمة مستنية تأكيدك', message: t.title, relatedId: id })
  let next: string | null = null
  if (status === 'DONE' && t.status !== 'DONE' && t.repeat !== 'NONE') {
    const due = nextRepeat(t.repeat as Repeat, t.dueDate, cairoToday())
    // done → back → done again must not make a second «next» of the same task
    const already = await prisma.workTask.findFirst({ where: { title: t.title, assigneeId: t.assigneeId, repeat: t.repeat, dueDate: due, status: { not: 'DONE' }, projectId: t.projectId }, select: { id: true } })
    next = already ? already.id : (await prisma.workTask.create({ data: { title: t.title, notes: t.notes, assigneeId: t.assigneeId, createdById: t.createdById, dueDate: due, priority: t.priority, repeat: t.repeat, projectId: t.projectId, status: 'TODO', order: t.order }, select: { id: true } })).id
  }
  if (status === 'DONE' && !t.needsCheck && t.createdById !== user.id) await notifyUsers([t.createdById], 'WORK_TASK', { title: 'Task done ✔', titleAr: 'مهمة خلصت ✔', message: t.title, relatedId: id })
  return { status, next }
}

/** S152 / S153 / S154 / S158 / S173: the details of a task — steps, proof, «the manager checks it», what it is about, waits for, postpone. */
export async function updateDetails(user: User, id: string, v: {
  steps?: unknown; stepToggle?: string; proof?: string | null; needsCheck?: boolean; dependsOnId?: string | null
  linkType?: string | null; linkId?: string | null; snooze?: { until: string; reason: string } | null; check?: { ok: boolean; note?: string | null }
}) {
  const t = await taskFor(user, id)
  const mine = t.assigneeId === user.id, giver = t.createdById === user.id || can(user, 'update')
  const data: Record<string, unknown> = {}
  if (v.steps !== undefined) { if (!giver && !mine) throw bad('FORBIDDEN', 'Not your task', 'دي مش مهمتك'); data.steps = cleanSteps(v.steps) as unknown as object }
  if (v.stepToggle) data.steps = cleanSteps(t.steps).map((s: Step) => (s.id === v.stepToggle ? { ...s, done: !s.done } : s)) as unknown as object
  if (v.proof !== undefined) { if (!mine) throw bad('FORBIDDEN', 'The person doing it adds the proof', 'اللي بيعمل المهمة هو اللي يضيف الإثبات'); data.proof = v.proof?.slice(0, 2000) || null }
  if (v.needsCheck !== undefined) { if (!giver) throw bad('FORBIDDEN', 'The person who gave it decides', 'اللي إدّى المهمة هو اللي يقرر'); data.needsCheck = !!v.needsCheck }
  if (v.dependsOnId !== undefined) {
    if (!giver) throw bad('FORBIDDEN', 'The person who gave it decides', 'اللي إدّى المهمة هو اللي يقرر')
    if (v.dependsOnId === id) throw bad('INVALID', 'A task cannot wait for itself', 'المهمة ماتستناش نفسها')
    if (v.dependsOnId) await taskFor(user, v.dependsOnId)
    data.dependsOnId = v.dependsOnId || null
  }
  if (v.linkType !== undefined) {
    if (v.linkType && !['STUDENT', 'GROUP', 'INVOICE', 'FAMILY', 'MEETING'].includes(v.linkType)) throw bad('INVALID', 'Unknown link', 'ربط مش معروف')
    data.linkType = v.linkType || null; data.linkId = v.linkType ? v.linkId ?? null : null
  }
  if (v.snooze !== undefined) {
    if (!mine && !giver) throw bad('FORBIDDEN', 'Not your task', 'دي مش مهمتك')
    if (v.snooze) {
      const p = snoozeProblem(v.snooze.until, v.snooze.reason, cairoToday())
      if (p === 'REASON') throw bad('INVALID', 'Write why', 'اكتب السبب')
      if (p) throw bad('INVALID', 'Pick a day within the next 14 days', 'اختار يوم في خلال 14 يوم')
      data.snoozedUntil = v.snooze.until; data.snoozeReason = v.snooze.reason.trim().slice(0, 300); data.dueDate = v.snooze.until; data.lateNotifiedAt = null; data.deadlineAt = null /* 12/12: a postponed task is not late by its old automatic deadline */
    } else { data.snoozedUntil = null; data.snoozeReason = null }
  }
  if (v.check) {
    if (!giver) throw bad('FORBIDDEN', 'The person who gave it checks it', 'اللي إدّى المهمة هو اللي يأكدها')
    if (t.status !== 'DONE') throw bad('INVALID', 'Not done yet', 'لسه ماخلصتش')
    if (v.check.ok) { data.checkedAt = new Date(); data.checkedById = user.id }
    else { data.status = 'TODO'; data.doneAt = null; data.checkedAt = null; data.notes = [t.notes, `↩ ${v.check.note ?? ''}`.trim()].filter(Boolean).join('\n').slice(0, 3000) }
    await notifyUsers([t.assigneeId], 'WORK_TASK', v.check.ok ? { title: 'Your task was checked ✔', titleAr: 'المدير أكد مهمتك ✔', message: t.title, relatedId: id } : { title: 'A task came back to you', titleAr: 'مهمة رجعتلك', message: `${t.title}${v.check.note ? ` — ${v.check.note}` : ''}`, relatedId: id })
  }
  if (!Object.keys(data).length) return { ok: true }
  await prisma.workTask.update({ where: { id }, data })
  if (v.check) await logTask(id, user.id, v.check.ok ? 'CHECKED' : 'SENT_BACK', v.check.note ?? null)
  if (v.snooze) await logTask(id, user.id, 'POSTPONED', `${v.snooze.until} — ${v.snooze.reason}`)
  if (v.dependsOnId !== undefined) await logTask(id, user.id, 'WAITS_FOR', null)
  return { ok: true }
}

/** S165: who to give a task to — the people of the places with their open tasks (fewest first). */
export async function peopleWithLoad(user: User) {
  const list = await people(user)
  const open = await prisma.workTask.groupBy({ by: ['assigneeId'], where: { assigneeId: { in: list.map((p) => p.id) }, status: { not: 'DONE' } }, _count: { _all: true } })
  return list.map((p) => ({ ...p, open: open.find((o) => o.assigneeId === p.id)?._count._all ?? 0 }))
}

export async function deleteTask(user: User, id: string) {
  const t = await taskFor(user, id)
  if (t.createdById !== user.id && !can(user, 'update')) throw bad('FORBIDDEN', 'Only the person who made it deletes it', 'اللي عمل المهمة بس اللي يمسحها')
  await prisma.workTask.delete({ where: { id } })
}

// ── projects ──

async function projectFor(user: User, id: string, write = false) {
  const p = await prisma.workProject.findUnique({ where: { id } })
  if (!p) throw bad('NOT_FOUND', 'Project not found', 'المشروع مش موجود')
  if (p.ownerId === user.id || p.createdById === user.id) return p
  const inIt = await prisma.workTask.count({ where: { projectId: id, assigneeId: user.id } })
  if (!write && inIt) return p
  if (can(user, write ? 'update' : 'read')) return p
  throw bad('FORBIDDEN', 'Not your project', 'ده مش مشروعك')
}

export async function listProjects(user: User) {
  const today = cairoToday()
  const all = can(user, 'read')
  const mineIds = (await prisma.workTask.findMany({ where: { assigneeId: user.id, projectId: { not: null } }, select: { projectId: true } })).map((x) => x.projectId!)
  const rows = await prisma.workProject.findMany({ where: all ? {} : { OR: [{ ownerId: user.id }, { createdById: user.id }, { id: { in: mineIds } }] }, orderBy: [{ status: 'asc' }, { dueDate: 'asc' }], take: 200 })
  const tasks = await prisma.workTask.findMany({ where: { projectId: { in: rows.map((r) => r.id) } }, select: { projectId: true, status: true, dueDate: true } })
  const names = await staffNames(rows.map((r) => r.ownerId))
  const tpls = await (await import('./templates-engine')).allTemplates()
  return rows.map((r) => { const prog = projectProgress(tasks.filter((x) => x.projectId === r.id), today); return { ...r, owner: names.get(r.ownerId) ?? '—', template: tpls.find((t) => t.key === r.templateKey) ?? templateByKey(r.templateKey), ...prog, late: r.status === 'ACTIVE' && !!r.dueDate && r.dueDate < today, ...(r.status === 'ACTIVE' ? projectRisk({ startDate: r.startDate, dueDate: r.dueDate, ...prog }, today) : { risk: false, reason: null }) } })
}

/** A new project, empty or from a template (people: who does each kind of task). */
export async function createProject(user: User, v: { title: string; description?: string | null; templateKey?: string | null; startDate: string; dueDate?: string | null; ownerId?: string | null; people?: Partial<Record<TemplateRole, string>> }) {
  if (!can(user, 'create')) throw bad('FORBIDDEN', 'Managers make projects', 'المديرين بس اللي بيعملوا مشاريع')
  const ownerId = v.ownerId || user.id
  if (!(await mayAssignTo(user, ownerId))) throw bad('FORBIDDEN', 'Pick someone from your places', 'اختار حد من أماكنك')
  // S151: the templates people made / changed on the screen (dynamic import: templates-engine imports this file)
  const tpl = await (await import('./templates-engine')).templateFor(v.templateKey)
  const people = Object.fromEntries(await Promise.all(Object.entries(v.people ?? {}).filter(([, id]) => id).map(async ([role, id]) => [role, (await mayAssignTo(user, id!)) ? id : ownerId]))) as Partial<Record<TemplateRole, string>>
  const due = v.dueDate || (tpl ? new Date(Date.parse(`${v.startDate}T00:00:00Z`) + tpl.days * 86_400_000).toISOString().slice(0, 10) : null)
  const p = await prisma.workProject.create({ data: { title: v.title.trim().slice(0, 200), description: v.description?.trim() || null, templateKey: tpl?.key ?? null, ownerId, startDate: v.startDate, dueDate: due, status: 'ACTIVE', createdById: user.id }, select: { id: true } })
  if (tpl) {
    const list = tasksFromTemplate(tpl, v.startDate, people, ownerId)
    await prisma.workTask.createMany({ data: list.map((x) => ({ projectId: p.id, title: x.titleAr, notes: null, assigneeId: x.assigneeId, createdById: user.id, dueDate: x.dueDate, priority: x.priority, repeat: 'NONE', status: 'TODO', order: x.order })) })
    const told = [...new Set(list.map((x) => x.assigneeId))].filter((id) => id !== user.id)
    await notifyUsers(told, 'WORK_TASK', { title: `New project: ${v.title}`, titleAr: `مشروع جديد: ${v.title}`, message: 'You have tasks in it — open «My tasks».', messageAr: 'ليك مهام فيه — افتح «مهامي».', relatedId: p.id })
  }
  return p
}

export async function setProjectStatus(user: User, id: string, status: 'ACTIVE' | 'DONE' | 'CANCELLED') {
  const p = await projectFor(user, id, true)
  if (p.ownerId !== user.id && p.createdById !== user.id && !can(user, 'update')) throw bad('FORBIDDEN', 'Not your project', 'ده مش مشروعك')
  await prisma.workProject.update({ where: { id }, data: { status } })
  return { status }
}

// ── late tasks + «your work today» ──

/** Daily: late tasks → the person + the branch managers of the person's place, once per due date. */
export async function workDailyJob() {
  const today = cairoToday()
  const late = await prisma.workTask.findMany({ where: { status: { not: 'DONE' }, dueDate: { lt: today }, lateNotifiedAt: null }, take: 300 })
  type Late = { id: string; line: string; who: string }
  const mine = new Map<string, Late[]>(), theirs = new Map<string, Late[]>()
  const add = (m: Map<string, Late[]>, k: string, v: Late) => m.set(k, [...(m.get(k) ?? []), v])
  const lines = (l: Late[], who: boolean) => l.slice(0, 4).map((x) => `• ${who ? `${x.who}: ` : ''}${x.line.slice(0, 60)}`).join('\n') + (l.length > 4 ? `\n+ ${l.length - 4}` : '')
  for (const t of late) {
    const done = await prisma.workTask.updateMany({ where: { id: t.id, lateNotifiedAt: null }, data: { lateNotifiedAt: new Date() } })
    if (!done.count) continue
    const role = String((await prisma.user.findUnique({ where: { id: t.assigneeId }, select: { role: true } }))?.role ?? 'SECRETARY')
    const places = await loadPlaces({ id: t.assigneeId, role })
    // the owner's own late task is not news for the people who work for him
    const managers = role === 'SUPER_ADMIN' ? [] : (await managerUserIds(places.primary)).filter((x) => x !== t.assigneeId)
    const who = (await staffNames([t.assigneeId])).get(t.assigneeId) ?? ''
    add(mine, t.assigneeId, { id: t.id, line: `${t.title} — ${t.dueDate}`, who })
    for (const u of new Set([...managers, ...(t.createdById !== t.assigneeId ? [t.createdById] : [])])) add(theirs, u, { id: t.id, line: `${t.title} — ${t.dueDate}`, who })
  }
  // S932 (owner 15/12): one message per person — «3 of your tasks are late» / «5 tasks are late» — not one per task
  for (const [uid, list] of mine) {
    if (list.length === 1) await notifyUsers([uid], 'WORK_TASK', { title: 'A task is late', titleAr: 'مهمة متأخرة', message: list[0].line, relatedId: list[0].id })
    else await notifyUsers([uid], 'WORK_TASK', { title: `${list.length} of your tasks are late`, titleAr: `مهامك المتأخرة (${list.length})`, message: lines(list, false), messageAr: lines(list, false), relatedId: list[0].id })
  }
  for (const [uid, list] of theirs) {
    if (list.length === 1) await notifyUsers([uid], 'WORK_TASK_LATE', { title: `Late task: ${list[0].who}`, titleAr: `مهمة متأخرة: ${list[0].who}`, message: list[0].line, relatedId: list[0].id })
    else await notifyUsers([uid], 'WORK_TASK_LATE', { title: `${list.length} tasks are late`, titleAr: `مهام متأخرة (${list.length})`, message: lines(list, true), messageAr: lines(list, true), relatedId: list[0].id })
  }
  return { late: late.length }
}

export async function todayCounts(user: User) {
  const today = cairoToday()
  const mine = await prisma.workTask.count({ where: { assigneeId: user.id, status: { not: 'DONE' }, dueDate: { lte: today } } })
  let teamLate = 0
  const ids = await visibleIds(user)
  if (ids) teamLate = await prisma.workTask.count({ where: { status: { not: 'DONE' }, dueDate: { lt: today }, ...(ids.length ? { assigneeId: { in: ids.filter((x) => x !== user.id) } } : { assigneeId: { not: user.id } }) } })
  return { mine, teamLate }
}
