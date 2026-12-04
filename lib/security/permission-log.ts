/**
 * S25 (owner 28/11) — the log of permission changes for the security page: who changed which permission and when.
 * Read from the change log (AuditLog): the Permissions page (RolePermission), a person's own rules
 * (UserPermissionOverride), a place's rules (LocationPermissionOverride) and a person's role (User.role).
 * Super Admins are also told at once (lib/security/alerts.ts PERMISSIONS / ROLE_RAISED).
 */
import { prisma } from '@/lib/prisma'
import { staffNames } from '@/lib/contacts/contact-log'

export interface PermissionChange { id: string; at: string; by: string; kind: 'ROLE_RULE' | 'PERSON_RULE' | 'PLACE_RULE' | 'ROLE'; en: string; ar: string }

type Changes = { auto?: boolean; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null; changed?: Record<string, [unknown, unknown]>; count?: number; [k: string]: unknown } | null

const KIND: Record<string, PermissionChange['kind']> = { RolePermission: 'ROLE_RULE', UserPermissionOverride: 'PERSON_RULE', LocationPermissionOverride: 'PLACE_RULE', User: 'ROLE' }
const onOff = (v: unknown) => (v === true ? ['allowed', 'مسموح'] : v === false ? ['blocked', 'ممنوع'] : ['', ''])

/** One readable line from the logged change (pure). */
export function describeChange(entityType: string, action: string, c: Changes, names: Map<string, string>, places: Map<string, string>): { en: string; ar: string } | null {
  const rec = (c?.after ?? c?.before ?? c ?? {}) as Record<string, unknown>
  const what = rec.resource ? `${rec.resource}:${rec.action ?? ''}` : ''
  if (entityType === 'User') {
    const r = c?.changed?.role
    if (!r) return null
    return { en: `role ${String(r[0])} → ${String(r[1])}`, ar: `الدور ${String(r[0])} ← ${String(r[1])}` }
  }
  if (action.endsWith('_MANY')) {
    const n = c?.count ?? 0
    const verb = action === 'DELETE_MANY' ? ['removed', 'اتشالت'] : action === 'CREATE_MANY' ? ['added', 'اتضافت'] : ['changed', 'اتغيرت']
    return { en: `${n} rule(s) ${verb[0]}`, ar: `${n} قاعدة ${verb[1]}` }
  }
  const allowed = 'isEnabled' in rec ? rec.isEnabled : rec.allowed
  const [en, ar] = onOff(c?.changed ? (c.changed.isEnabled ?? c.changed.allowed)?.[1] : allowed)
  const who = entityType === 'RolePermission' ? `${rec.role ?? ''}`
    : entityType === 'UserPermissionOverride' ? (names.get(String(rec.userId ?? '')) ?? '')
      : `${places.get(String(rec.campusId ?? '')) ?? ''}${rec.role && rec.role !== 'ALL' ? ` · ${rec.role}` : ''}`
  const del = action === 'DELETE'
  return {
    en: `${who} · ${what}${del ? ' · rule removed' : en ? ` · ${en}` : ''}`.replace(/^ · /, ''),
    ar: `${who} · ${what}${del ? ' · القاعدة اتشالت' : ar ? ` · ${ar}` : ''}`.replace(/^ · /, ''),
  }
}

export async function permissionChanges(limit = 60): Promise<PermissionChange[]> {
  const [rules, users] = await Promise.all([
    prisma.auditLog.findMany({ where: { entityType: { in: ['RolePermission', 'UserPermissionOverride', 'LocationPermissionOverride'] } }, orderBy: { timestamp: 'desc' }, take: limit, select: { id: true, userId: true, action: true, entityType: true, entityId: true, changes: true, timestamp: true } }),
    prisma.auditLog.findMany({ where: { entityType: 'User', action: 'UPDATE' }, orderBy: { timestamp: 'desc' }, take: 400, select: { id: true, userId: true, action: true, entityType: true, entityId: true, changes: true, timestamp: true } }),
  ])
  const roleRows = users.filter((u) => (u.changes as Changes)?.changed?.role)
  const rows = [...rules, ...roleRows].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, limit)
  const people = new Set<string>()
  for (const r of rows) {
    people.add(r.userId)
    const c = r.changes as Changes
    const rec = (c?.after ?? c?.before ?? c ?? {}) as Record<string, unknown>
    if (rec.userId) people.add(String(rec.userId))
    if (r.entityType === 'User' && r.entityId) people.add(r.entityId)
  }
  const [names, campuses] = await Promise.all([
    staffNames([...people]),
    prisma.campus.findMany({ select: { id: true, name: true } }),
  ])
  const places = new Map(campuses.map((c) => [c.id, c.name]))
  const out: PermissionChange[] = []
  for (const r of rows) {
    const d = describeChange(r.entityType, r.action, r.changes as Changes, names, places)
    if (!d) continue
    const target = r.entityType === 'User' && r.entityId ? `${names.get(r.entityId) ?? ''} · ` : ''
    out.push({ id: r.id, at: r.timestamp.toISOString(), by: names.get(r.userId) ?? '—', kind: KIND[r.entityType] ?? 'ROLE_RULE', en: target + d.en, ar: target + d.ar })
  }
  return out
}
