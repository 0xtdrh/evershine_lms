/**
 * Step 4 (owner 4/12) — temporary permissions (server). Pure rules: ./temporary-rules.ts.
 * Active grants are added to the person's permissions in lib/permission-context.ts (on top, never taking anything away).
 * Every grant tells the Super Admins (security alert); the person is told when it starts and a day before it ends.
 */
import { accountName } from '@/lib/staff/account-name'
import { staffNames } from '@/lib/contacts/contact-log'
import { prisma } from '@/lib/prisma'
import { checkPermission, type Action } from '@/lib/rbac'
import { forgetPermissionContext } from '@/lib/permission-context'
import { securityAlert } from '@/lib/security/alerts'
import { notifyUsers } from '@/lib/notifications/events'
import { resourceName, ACTION_AR } from '@/lib/admin/permission-labels'
import { endingSoon, grantProblem, isActiveGrant, type Grant } from './temporary-rules'

export class GrantError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

type Row = { id: string; userId: string; resource: string; actions: unknown; startsAt: Date; endsAt: Date; reason: string; grantedById: string; revokedAt: Date | null; revokedById: string | null; warnedAt: Date | null; createdAt: Date }
const asGrant = (r: Row): Grant & { warnedAt: Date | null } => ({ resource: r.resource, actions: Array.isArray(r.actions) ? (r.actions as string[]) : [], startsAt: r.startsAt, endsAt: r.endsAt, revokedAt: r.revokedAt, warnedAt: r.warnedAt })

/** The grants running now for one person (read by the permission context). */
export async function activeGrantsFor(userId: string, now = new Date()): Promise<Grant[]> {
  const rows = await prisma.temporaryGrant.findMany({ where: { userId, revokedAt: null, endsAt: { gt: now } } }) as Row[]
  return rows.map(asGrant).filter((g) => isActiveGrant(g, now))
}

const label = (resource: string, actions: string[]) => `${resourceName(resource, true)} (${actions.map((a) => ACTION_AR[a] ?? a).join('، ')})`

export async function createGrant(granter: { id: string; role: string }, v: { userId: string; resource: string; actions: string[]; endsAt: Date; reason: string }) {
  const target = await prisma.user.findUnique({ where: { id: v.userId }, select: { id: true, role: true, isActive: true, email: true, displayName: true } })
  if (!target) throw new GrantError('NOT_FOUND', 'Account not found · الحساب مش موجود', 404)
  const now = new Date()
  const bad = grantProblem({ granter, target: { id: target.id, role: target.role, isActive: target.isActive }, resource: v.resource, actions: v.actions, endsAt: v.endsAt, reason: v.reason }, now,
    (r, a) => checkPermission(granter.role as never, r as never, a as Action))
  if (bad) throw new GrantError('REFUSED', bad, 403)
  const row = await prisma.temporaryGrant.create({ data: { userId: target.id, resource: v.resource, actions: v.actions, endsAt: v.endsAt, reason: v.reason.trim().slice(0, 300), grantedById: granter.id } })
  forgetPermissionContext(target.id)
  const until = v.endsAt.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  await securityAlert('TEMP_GRANT', { actorId: granter.id, text: `${accountName(target)}: ${v.resource} [${v.actions.join(', ')}] until ${v.endsAt.toISOString()} — ${v.reason}`, textAr: `${accountName(target)}: ${label(v.resource, v.actions)} لحد ${until} — ${v.reason}` })
  await notifyUsers([target.id], 'SECURITY_ALERT', { title: 'You have a temporary permission', titleAr: 'اتدّتلك صلاحية مؤقتة', message: `${v.resource} (${v.actions.join(', ')}) until ${v.endsAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`, messageAr: `${label(v.resource, v.actions)} لحد ${until}` }).catch(() => 0)
  return row
}

export async function revokeGrant(by: { id: string; role: string }, id: string) {
  const g = await prisma.temporaryGrant.findUnique({ where: { id } }) as Row | null
  if (!g) throw new GrantError('NOT_FOUND', 'Not found · مش موجودة', 404)
  if (by.role !== 'SUPER_ADMIN' && by.role !== 'ADMIN') throw new GrantError('FORBIDDEN', 'Only a Super Admin or an Admin · السوبر أدمن أو الأدمن بس', 403)
  if (g.revokedAt) return g
  const row = await prisma.temporaryGrant.update({ where: { id }, data: { revokedAt: new Date(), revokedById: by.id } })
  forgetPermissionContext(g.userId)
  return row
}

/** The list for the screen: running first, then the last 60 days. */
export async function listGrants() {
  const since = new Date(Date.now() - 60 * 86_400_000)
  const rows = await prisma.temporaryGrant.findMany({ where: { OR: [{ endsAt: { gt: new Date() }, revokedAt: null }, { createdAt: { gte: since } }] }, orderBy: { createdAt: 'desc' }, take: 300 }) as Row[]
  const ids = [...new Set(rows.flatMap((r) => [r.userId, r.grantedById]))]
  const users = await prisma.user.findMany({ where: { id: { in: ids.concat('-') } }, select: { id: true, email: true, displayName: true, role: true } })
  const names = await staffNames(users.map((u) => u.id))
  const name = (id: string) => names.get(id) ?? '—'
  const now = new Date()
  return rows.map((r) => ({
    id: r.id, userId: r.userId, user: name(r.userId), role: users.find((u) => u.id === r.userId)?.role ?? '', resource: r.resource, actions: asGrant(r).actions,
    startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), reason: r.reason, by: name(r.grantedById),
    state: r.revokedAt ? 'REVOKED' : isActiveGrant(asGrant(r), now) ? 'ACTIVE' : r.endsAt <= now ? 'ENDED' : 'WAITING',
  }))
}

/** Daily (and from the badge poll): tell people whose grant ends within a day. */
export async function temporaryGrantsJob() {
  const now = new Date()
  const rows = await prisma.temporaryGrant.findMany({ where: { revokedAt: null, warnedAt: null, endsAt: { gt: now, lte: new Date(now.getTime() + 86_400_000) } } }) as Row[]
  let warned = 0
  for (const r of rows) {
    if (!endingSoon([asGrant(r)], now).length) continue
    await notifyUsers([r.userId], 'SECURITY_ALERT', { title: 'Your temporary permission ends soon', titleAr: 'الصلاحية المؤقتة بتاعتك هتخلص قريب', message: `${r.resource} ends ${r.endsAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`, messageAr: `${label(r.resource, asGrant(r).actions)} بتخلص خلال يوم` }).catch(() => 0)
    await prisma.temporaryGrant.update({ where: { id: r.id }, data: { warnedAt: now } })
    warned++
  }
  return { warned }
}
