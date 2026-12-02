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
import { isLate, nextRepeat, projectProgress, sortTasks, tasksFromTemplate, templateByKey, type Priority, type Repeat, type TemplateRole } from './rules'

export class WorkError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID' | 'FORBIDDEN', message: string) { super(message) }
}
const bad = (code: WorkError['code'], en: string, ar: string) => new WorkError(code, `${en} · ${ar}`)
type User = { id: string; role: string }
const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']
export const canUseWork = (role: string) => !PORTAL.includes(role)
const can = (u: User, a: 'create' | 'read' | 'update') => checkPermission(u.role as never, 'work_tasks', a)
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
async function visibleIds(user: User): Promise<string[] | null> {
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
  const where = {
    ...(q.projectId ? { projectId: q.projectId } : {}),
    ...(q.status === 'OPEN' ? { status: { not: 'DONE' } } : q.status ? { status: q.status } : {}),
    ...(team ? (ids!.length ? { assigneeId: { in: ids! } } : {}) : q.projectId ? {} : q.scope === 'GIVEN' ? { createdById: user.id, assigneeId: { not: user.id } } : { assigneeId: user.id }),
  }
  if (q.projectId) await projectFor(user, q.projectId)
  const rows = await prisma.workTask.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 })
  const names = await staffNames([...new Set(rows.flatMap((r) => [r.assigneeId, r.createdById]))])
  const projects = new Map((await prisma.workProject.findMany({ where: { id: { in: rows.map((r) => r.projectId).filter((x): x is string => !!x) } }, select: { id: true, title: true } })).map((p) => [p.id, p.title]))
  return sortTasks(rows.map((r) => ({
    id: r.id, title: r.title, notes: r.notes, status: r.status, priority: r.priority, dueDate: r.dueDate, repeat: r.repeat, projectId: r.projectId, project: r.projectId ? projects.get(r.projectId) ?? null : null,
    assigneeId: r.assigneeId, assignee: names.get(r.assigneeId) ?? '—', createdBy: names.get(r.createdById) ?? '—', mine: r.assigneeId === user.id, late: isLate(r, today), doneAt: r.doneAt,
  })), today)
}

export async function saveTask(user: User, id: string | null, v: { title: string; notes?: string | null; assigneeId?: string | null; dueDate?: string | null; priority?: Priority; repeat?: Repeat; projectId?: string | null }) {
  const assigneeId = v.assigneeId || user.id
  if (!(await mayAssignTo(user, assigneeId))) throw bad('FORBIDDEN', 'You can only give tasks to yourself', 'تقدر تدّي مهام لنفسك بس')
  if (v.projectId) await projectFor(user, v.projectId, true)
  const data = { title: v.title.trim().slice(0, 200), notes: v.notes?.trim() || null, assigneeId, dueDate: v.dueDate || null, priority: v.priority ?? 'NORMAL', repeat: v.repeat ?? 'NONE', projectId: v.projectId || null }
  if (!id) {
    const t = await prisma.workTask.create({ data: { ...data, createdById: user.id, status: 'TODO' }, select: { id: true } })
    if (assigneeId !== user.id) await notifyUsers([assigneeId], 'WORK_TASK', { title: 'A new task for you', titleAr: 'مهمة جديدة ليك', message: `${data.title}${data.dueDate ? ` — ${data.dueDate}` : ''}`, relatedId: t.id })
    return t
  }
  const old = await taskFor(user, id)
  if (old.createdById !== user.id && !can(user, 'update')) throw bad('FORBIDDEN', 'Only the person who made it changes it', 'اللي عمل المهمة بس اللي يعدّلها')
  const t = await prisma.workTask.update({ where: { id }, data: { ...data, ...(data.dueDate !== old.dueDate && { lateNotifiedAt: null }) }, select: { id: true } })
  if (assigneeId !== old.assigneeId && assigneeId !== user.id) await notifyUsers([assigneeId], 'WORK_TASK', { title: 'A task was given to you', titleAr: 'مهمة اتحوّلت ليك', message: data.title, relatedId: id })
  return t
}

async function taskFor(user: User, id: string) {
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
  await prisma.workTask.update({ where: { id }, data: { status, doneAt: status === 'DONE' ? new Date() : null, doneById: status === 'DONE' ? user.id : null } })
  let next: string | null = null
  if (status === 'DONE' && t.status !== 'DONE' && t.repeat !== 'NONE') {
    const due = nextRepeat(t.repeat as Repeat, t.dueDate, cairoToday())
    next = (await prisma.workTask.create({ data: { title: t.title, notes: t.notes, assigneeId: t.assigneeId, createdById: t.createdById, dueDate: due, priority: t.priority, repeat: t.repeat, projectId: t.projectId, status: 'TODO', order: t.order }, select: { id: true } })).id
  }
  if (status === 'DONE' && t.createdById !== user.id) await notifyUsers([t.createdById], 'WORK_TASK', { title: 'Task done ✔', titleAr: 'مهمة خلصت ✔', message: t.title, relatedId: id })
  return { status, next }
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
  return rows.map((r) => ({ ...r, owner: names.get(r.ownerId) ?? '—', template: templateByKey(r.templateKey), ...projectProgress(tasks.filter((x) => x.projectId === r.id), today), late: r.status === 'ACTIVE' && !!r.dueDate && r.dueDate < today }))
}

/** A new project, empty or from a template (people: who does each kind of task). */
export async function createProject(user: User, v: { title: string; description?: string | null; templateKey?: string | null; startDate: string; dueDate?: string | null; ownerId?: string | null; people?: Partial<Record<TemplateRole, string>> }) {
  if (!can(user, 'create')) throw bad('FORBIDDEN', 'Managers make projects', 'المديرين بس اللي بيعملوا مشاريع')
  const ownerId = v.ownerId || user.id
  if (!(await mayAssignTo(user, ownerId))) throw bad('FORBIDDEN', 'Pick someone from your places', 'اختار حد من أماكنك')
  const tpl = templateByKey(v.templateKey)
  const people = Object.fromEntries(await Promise.all(Object.entries(v.people ?? {}).filter(([, id]) => id).map(async ([role, id]) => [role, (await mayAssignTo(user, id!)) ? id : ownerId]))) as Partial<Record<TemplateRole, string>>
  const due = v.dueDate || (tpl ? new Date(Date.parse(`${v.startDate}T00:00:00Z`) + tpl.days * 86_400_000).toISOString().slice(0, 10) : null)
  const p = await prisma.workProject.create({ data: { title: v.title.trim().slice(0, 200), description: v.description?.trim() || null, templateKey: tpl?.key ?? null, ownerId, startDate: v.startDate, dueDate: due, status: 'ACTIVE', createdById: user.id }, select: { id: true } })
  if (tpl) {
    const list = tasksFromTemplate(tpl, v.startDate, people, ownerId)
    await prisma.workTask.createMany({ data: list.map((x) => ({ projectId: p.id, title: x.titleAr, notes: x.titleEn, assigneeId: x.assigneeId, createdById: user.id, dueDate: x.dueDate, priority: x.priority, repeat: 'NONE', status: 'TODO', order: x.order })) })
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
  for (const t of late) {
    const done = await prisma.workTask.updateMany({ where: { id: t.id, lateNotifiedAt: null }, data: { lateNotifiedAt: new Date() } })
    if (!done.count) continue
    const places = await loadPlaces({ id: t.assigneeId, role: String((await prisma.user.findUnique({ where: { id: t.assigneeId }, select: { role: true } }))?.role ?? 'SECRETARY') })
    const managers = (await managerUserIds(places.primary)).filter((x) => x !== t.assigneeId)
    const who = (await staffNames([t.assigneeId])).get(t.assigneeId) ?? ''
    await notifyUsers([t.assigneeId], 'WORK_TASK', { title: 'A task is late', titleAr: 'مهمة متأخرة', message: `${t.title} — ${t.dueDate}`, relatedId: t.id })
    await notifyUsers([...managers, ...(t.createdById !== t.assigneeId ? [t.createdById] : [])], 'WORK_TASK_LATE', { title: `Late task: ${who}`, titleAr: `مهمة متأخرة: ${who}`, message: `${t.title} — ${t.dueDate}`, relatedId: t.id })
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
