/** S2683 (server): approval limits, stand-ins, and «who is it for» on every decision. Pure rules: ./rules.ts. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { staffNames } from '@/lib/contacts/contact-log'
import { canSeeUser, type Who } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import { onLeaveOn } from '@/lib/leaves/engine'
import { decide, KIND_INFO, limitFor, limitsSchema, within, type DeputyInput, type DeputyPower, type LimitKind, type LimitTable } from './rules'

const KEY = 'staff.approvalLimits'
export class ApprovalError extends Error { constructor(public code: string, message: string, public status = 403) { super(message) } }

export async function limitTable(): Promise<LimitTable> {
  const v = limitsSchema.safeParse(await getSetting<unknown>(KEY, {}))
  return v.success ? v.data : {}
}
export const saveLimits = (v: LimitTable, userId: string) => setSetting(KEY, v, userId)

/** The people this person stands in for today. */
export async function standsFor(userId: string, day = cairoToday()) {
  const rows = await prisma.staffDeputy.findMany({ where: { deputyId: userId, endedAt: null, fromDate: { lte: day }, toDate: { gte: day } } })
  return rows.map((r) => ({ id: r.id, userId: r.userId, powers: (Array.isArray(r.powers) ? r.powers : []) as DeputyPower[], max: r.maxAmount === null ? null : Number(r.maxAmount) }))
}
/** Who stands in today for each of these people (the first one written). */
export async function deputiesOf(userIds: string[], day = cairoToday()): Promise<Map<string, string>> {
  const rows = userIds.length ? await prisma.staffDeputy.findMany({ where: { userId: { in: userIds }, endedAt: null, fromDate: { lte: day }, toDate: { gte: day }, }, orderBy: { createdAt: 'asc' } }) : []
  const out = new Map<string, string>()
  for (const r of rows) if (!out.has(r.userId)) out.set(r.userId, r.deputyId)
  return out
}

/**
 * The gate of every decision (call it after the permission check, before the work). Throws with the reason; returns whose name
 * it is in. A decision taken for somebody else is written in the change log with both names.
 */
export async function decisionGate(user: { id: string; role: string }, d: { power: DeputyPower | null; kind: LimitKind | null; amount: number | null; entityType: string; entityId: string }): Promise<string | null> {
  if (user.role === 'SUPER_ADMIN') return null
  const [table, me, mine] = await Promise.all([limitTable(), prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true, managerUserId: true } }), d.power ? standsFor(user.id) : Promise.resolve([])])
  const as = mine.filter((x) => x.powers.includes(d.power!))
  const own = d.power && as.length ? await ownRight(user.id, d.power) : true
  const ownLimit = d.kind ? limitFor(table, { role: user.role, titleId: me?.jobTitleId }, d.kind) : null
  const r = decide({ own, ownLimit, amount: d.amount, standsFor: as.map((x) => ({ userId: x.userId, max: x.max })) })
  if (r.ok === false) {
    const info = d.kind ? KIND_INFO[d.kind] : null, limit = own ? ownLimit : Math.max(0, ...as.map((x) => x.max ?? 0))
    const to = await tellAbove(user, me?.managerUserId ?? null, d, info ? { en: info.en, ar: info.ar } : { en: 'Decision', ar: 'قرار' })
    const unit = info?.unit === '%' ? '%' : ''
    throw new ApprovalError('OVER_LIMIT', `This is above what you may approve alone (${limit}${unit || ' EGP'}). It was sent to ${to || 'the management'} · ده فوق حدك (${limit}${unit || ' ج.م'}). اتبعت لـ ${to || 'الإدارة'}`)
  }
  if (r.onBehalfOf) await prisma.auditLog.create({ data: { userId: user.id, action: 'ON_BEHALF', entityType: d.entityType, entityId: d.entityId, changes: { onBehalfOf: r.onBehalfOf, name: (await staffNames([r.onBehalfOf])).get(r.onBehalfOf) ?? '', amount: d.amount } } })
  return r.onBehalfOf
}
/** The person's permission without the stand-in part. */
async function ownRight(userId: string, power: DeputyPower): Promise<boolean> {
  const { effectivePermissions } = await import('@/lib/staff/engine')
  const [resource, action] = power.split(':'), p = await effectivePermissions(userId)
  return !!p?.table.find((r) => r.resource === resource)?.actions.find((a) => a.action === action)?.allowed
}
/** Above the limit: the direct manager hears of it, else the Super Admins. One message per decision. */
async function tellAbove(user: { id: string }, managerId: string | null, d: { entityType: string; entityId: string; amount: number | null; power: DeputyPower | null }, what: { en: string; ar: string }): Promise<string> {
  const manager = managerId ? await prisma.user.findFirst({ where: { id: managerId, isActive: true }, select: { id: true } }) : null
  const to = manager ? [manager.id] : (await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } })).map((u) => u.id)
  const names = await staffNames([user.id, ...to]), relatedId = `${d.entityType}:${d.entityId}`
  const seen = await prisma.notification.count({ where: { type: 'APPROVAL_ABOVE', relatedId, userId: { in: to } } })
  const { notifyUsers } = await import('@/lib/notifications/events')
  if (!seen) await notifyUsers(to, 'APPROVAL_ABOVE', { title: 'Needs your approval', titleAr: 'محتاج موافقتك', message: `${what.en}${d.amount ? ` (${d.amount})` : ''}: above the limit of ${names.get(user.id) ?? ''}`, messageAr: `${what.ar}${d.amount ? ` (${d.amount})` : ''}: فوق حد ${names.get(user.id) ?? ''}`, relatedId })
  return manager ? names.get(manager.id) ?? '' : ''
}

/** Stand-ins: running, coming and the last 60 days, for the people this viewer sees. */
export async function deputyList(viewer: Who, only?: string) {
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10)
  const rows = await prisma.staffDeputy.findMany({ where: { toDate: { gte: since }, ...(only && { OR: [{ userId: only }, { deputyId: only }] }) }, orderBy: { fromDate: 'desc' }, take: 200 })
  const names = await staffNames([...new Set(rows.flatMap((r) => [r.userId, r.deputyId]))]), today = cairoToday(), out = []
  for (const r of rows) {
    if (viewer.id !== r.userId && viewer.id !== r.deputyId && !(await canSeeUser(viewer, r.userId))) continue
    out.push({ id: r.id, userId: r.userId, name: names.get(r.userId) ?? '', deputyId: r.deputyId, deputy: names.get(r.deputyId) ?? '', fromDate: r.fromDate, toDate: r.toDate, powers: r.powers as DeputyPower[], maxAmount: r.maxAmount === null ? null : Number(r.maxAmount), note: r.note, state: r.endedAt ? 'ENDED' : r.toDate < today ? 'OVER' : r.fromDate > today ? 'COMING' : 'NOW' })
  }
  return out
}

/** Active staff, names only: who may be named as a stand-in. */
export async function colleagues() {
  const rows = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER', 'SUPER_ADMIN'] } }, select: { id: true } })
  const names = await staffNames(rows.map((r) => r.id))
  return rows.map((r) => ({ id: r.id, name: names.get(r.id) ?? '' })).filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name))
}

const mayManage = (u: Who) => checkPermission(u.role as never, 'account_management', 'update')
export async function writeDeputy(by: Who, v: DeputyInput) {
  if (v.toDate < cairoToday()) throw new ApprovalError('PAST', 'These days are over · الأيام دي عدّت', 400)
  if (v.userId !== by.id && !(mayManage(by) && (await canSeeUser(by, v.userId)))) throw new ApprovalError('FORBIDDEN', 'You choose a stand-in for yourself only · بتختار نايب لنفسك بس')
  const people = await prisma.user.findMany({ where: { id: { in: [v.userId, v.deputyId] }, isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] } }, select: { id: true, role: true } })
  const owner = people.find((p) => p.id === v.userId), dep = people.find((p) => p.id === v.deputyId)
  if (!owner || !dep) throw new ApprovalError('NOT_FOUND', 'Choose somebody who works here · اختار حد شغال هنا', 404)
  if (owner.role === 'SUPER_ADMIN' && by.role !== 'SUPER_ADMIN') throw new ApprovalError('FORBIDDEN', 'Only the owner names a stand-in for the owner · المالك بس بيختار نايبه')
  // nobody hands over what he does not have, and what he hands over is never more than his own limit
  const table = await limitTable(), title = (await prisma.user.findUnique({ where: { id: v.userId }, select: { jobTitleId: true } }))?.jobTitleId
  for (const p of v.powers) {
    if (owner.role !== 'SUPER_ADMIN' && !(await ownRight(v.userId, p))) throw new ApprovalError('NOT_HIS', 'You can only hand over a permission the person has · الصلاحية دي مش مع الشخص أصلاً', 400)
    const kind = (Object.keys(KIND_INFO) as LimitKind[]).find((k) => KIND_INFO[k].perm?.join(':') === p)
    const limit = kind ? limitFor(table, { role: owner.role, titleId: title }, kind) : null
    if (limit !== null && (v.maxAmount ?? 0) > limit) throw new ApprovalError('TOO_MUCH', `More than the person's own limit (${limit} EGP) · أكتر من حد الشخص نفسه (${limit} ج.م)`, 400)
  }
  if ((await onLeaveOn([v.deputyId], v.fromDate)).size) throw new ApprovalError('DEPUTY_AWAY', 'The stand-in is on leave that day · النايب نفسه إجازة يومها', 409)
  if (await prisma.staffDeputy.count({ where: { userId: v.userId, endedAt: null, fromDate: { lte: v.toDate }, toDate: { gte: v.fromDate } } })) throw new ApprovalError('OVERLAP', 'There is a stand-in on these days already: end it first · في نايب في الأيام دي بالفعل: اقفله الأول', 409)
  const row = await prisma.staffDeputy.create({ data: { userId: v.userId, deputyId: v.deputyId, fromDate: v.fromDate, toDate: v.toDate, powers: v.powers, maxAmount: v.powers.length ? v.maxAmount ?? null : null, note: v.note || null, createdById: by.id } })
  const name = (await staffNames([v.userId])).get(v.userId) ?? '', { notifyUsers } = await import('@/lib/notifications/events')
  await notifyUsers([v.deputyId, ...(v.userId !== by.id ? [v.userId] : [])], 'STAFF_DEPUTY', { title: 'Stand-in', titleAr: 'نايب', message: `${v.fromDate} → ${v.toDate}: standing in for ${name}`, messageAr: `من ${v.fromDate} لـ ${v.toDate}: نايب عن ${name}`, relatedId: row.id })
  if (v.powers.length) await (await import('@/lib/security/alerts')).securityAlert('TEMP_GRANT', { actorId: by.id, text: `Stand-in for ${name}: ${v.powers.join(', ')} up to ${v.maxAmount ?? 0} EGP until ${v.toDate}`, textAr: `نايب عن ${name}: قرارات لحد ${v.maxAmount ?? 0} ج.م لغاية ${v.toDate}` })
  return { id: row.id }
}
export async function endDeputy(by: Who, id: string) {
  const r = await prisma.staffDeputy.findUnique({ where: { id } })
  if (!r || (by.id !== r.userId && by.id !== r.createdById && !(mayManage(by) && (await canSeeUser(by, r.userId))))) throw new ApprovalError('NOT_FOUND', 'Not found · مش موجود', 404)
  await prisma.staffDeputy.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date() } })
  return { ok: true }
}
/** Somebody leaves: he stands in for nobody and nobody stands in for him. */
export async function closeDeputiesOf(userId: string) {
  await prisma.staffDeputy.updateMany({ where: { OR: [{ userId }, { deputyId: userId }], endedAt: null }, data: { endedAt: new Date() } })
}

/** For «no need to ask anyone»: his own right and within his own limit (never a stand-in's). Says nothing, writes nothing. */
export async function mayAlone(user: { id: string; role: string }, power: DeputyPower | null, kind: LimitKind, amount: number): Promise<boolean> {
  if (user.role === 'SUPER_ADMIN') return true
  const [table, me, mine] = await Promise.all([limitTable(), prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true } }), power ? standsFor(user.id) : Promise.resolve([])])
  if (power && mine.some((x) => x.powers.includes(power)) && !(await ownRight(user.id, power))) return false
  return within(limitFor(table, { role: user.role, titleId: me?.jobTitleId }, kind), amount)
}
/** Rules, settings and pay deals are not decisions of a day: a stand-in does not touch them. */
export async function ownRightOnly(user: { id: string; role: string }, power: DeputyPower): Promise<void> {
  if (user.role === 'SUPER_ADMIN' || !(await standsFor(user.id)).some((x) => x.powers.includes(power)) || (await ownRight(user.id, power))) return
  throw new ApprovalError('STAND_IN', 'A stand-in decides requests, not the rules or the deals · النايب بيقرر في الطلبات، مش في القواعد ولا الاتفاقات')
}
