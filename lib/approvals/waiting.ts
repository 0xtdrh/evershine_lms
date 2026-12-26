/**
 * S2799 (server): everything that waits for a yes in one list — expenses, refunds, cancelled receipts, big discounts, leaves.
 * It only reads: the decision itself goes to the address each request always had, with all its checks.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission, DEFAULT_PERMISSION_MATRIX } from '@/lib/rbac'
import { staffNames } from '@/lib/contacts/contact-log'
import { campusWhere, userWhere, type Places } from '@/lib/places/rules'
import { visibleStudentIds, type Who } from '@/lib/places/server'
import { isStopManager } from '@/lib/students/stop-rules'
import { waitingDiscounts } from '@/lib/discounts/hand-approval'
import { limitTable, standsFor } from './engine'
import { decide, limitFor, type DeputyPower, type LimitKind } from './rules'

export type WaitKind = 'EXPENSE' | 'REFUND' | 'VOID' | 'DISCOUNT' | 'LEAVE'
export interface Waiting {
  kind: WaitKind; id: string; title: string; note: string | null; amount: number | null; /** the discount in % */ percent: number | null
  before: number | null; by: string; at: string; place: string | null; file: string | null; leave: { type: string; from: string; to: string } | null
  /** YOU = decide it · ABOVE = more than he may approve, it is with the one above him · BRANCH = the owner sees it, the branch manager decides */
  side: 'YOU' | 'ABOVE' | 'BRANCH'
}
const POWER: Record<WaitKind, DeputyPower | null> = { EXPENSE: 'expenses:approve', REFUND: 'refunds:approve', VOID: 'payment_voids:approve', DISCOUNT: null, LEAVE: 'leaves:approve' }

/** What the branch manager may decide today (the owner sees the rest as his). */
async function managerPowers(): Promise<(k: WaitKind) => boolean> {
  const [someone, rows] = await Promise.all([
    prisma.user.count({ where: { role: 'BRANCH_MANAGER', isActive: true } }),
    prisma.rolePermission.findMany({ where: { role: 'BRANCH_MANAGER', action: 'approve' }, select: { resource: true, isEnabled: true } }),
  ])
  const base = DEFAULT_PERMISSION_MATRIX.BRANCH_MANAGER as Record<string, string[] | undefined>
  return (k) => {
    if (!someone) return false
    const p = POWER[k]
    if (!p) return true
    const resource = p.split(':')[0]
    return rows.find((r) => r.resource === resource)?.isEnabled ?? !!base[resource]?.includes('approve')
  }
}

export async function waitingFor(user: Who, places: Places): Promise<Waiting[]> {
  const owner = user.role === 'SUPER_ADMIN', may = (resource: string) => checkPermission(user.role as never, resource as never, 'approve')
  const kids = await visibleStudentIds(places), ofKids = kids ? { studentId: { in: kids } } : {}
  const staff = places.all ? null : (await prisma.user.findMany({ where: userWhere(places, ''), select: { id: true } })).map((u) => u.id)
  const [expenses, refunds, voids, discounts, leaves, table, me, stands, manager] = await Promise.all([
    may('expenses') ? prisma.expense.findMany({ where: { isApproved: false, isDeleted: false, ...campusWhere(places), ...(owner ? {} : { OR: [{ recordedByUserId: null }, { recordedByUserId: { not: user.id } }] }) }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, title: true, amount: true, overReason: true, beforeEdit: true, recordedByUserId: true, createdAt: true, receiptUrl: true, campus: { select: { name: true } } } }) : [],
    may('refunds') ? prisma.refund.findMany({ where: { status: 'PENDING', ...ofKids }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, studentId: true, amount: true, method: true, reason: true, requestedById: true, createdAt: true } }) : [],
    may('payment_voids') ? prisma.paymentVoid.findMany({ where: { status: 'PENDING', requestedById: { not: user.id }, ...ofKids }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, studentId: true, amount: true, receiptNumber: true, reason: true, requestedById: true, createdAt: true } }) : [],
    isStopManager(user.role) ? waitingDiscounts(places) : [],
    may('leaves') ? prisma.leaveRequest.findMany({ where: { status: 'PENDING', ...(owner ? {} : { applicantId: { not: user.id } }), ...(staff ? { AND: [{ applicantId: { in: staff } }] } : {}) }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, applicantName: true, leaveType: true, startDate: true, endDate: true, reason: true, createdAt: true } }) : [],
    limitTable(), prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true } }), owner ? [] : standsFor(user.id), owner ? managerPowers() : null,
  ])
  const [children, names] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: [...refunds, ...voids].map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    staffNames([...expenses.map((e) => e.recordedByUserId), ...[...refunds, ...voids].map((r) => r.requestedById)].filter((x): x is string => !!x)),
  ])
  const child = (id: string) => { const c = children.find((x) => x.id === id); return c ? `${c.firstName} ${c.lastName}`.trim() : '—' }
  const side = (kind: WaitKind, value: number | null): Waiting['side'] => {
    const limit = (role: string, titleId?: string | null) => (kind === 'LEAVE' ? null : limitFor(table, { role, titleId }, kind as LimitKind))
    if (manager) return manager(kind) && decide({ own: true, ownLimit: limit('BRANCH_MANAGER'), amount: value, standsFor: [] }).ok ? 'BRANCH' : 'YOU'
    const as = POWER[kind] ? stands.filter((s) => s.powers.includes(POWER[kind]!)) : []
    return decide({ own: true, ownLimit: limit(user.role, me?.jobTitleId), amount: value, standsFor: as }).ok ? 'YOU' : 'ABOVE'
  }
  const none = { note: null, percent: null, before: null, place: null, file: null, leave: null }
  const out: Waiting[] = [
    ...expenses.map((e) => ({ ...none, kind: 'EXPENSE' as const, id: e.id, title: e.title, note: e.overReason, amount: Number(e.amount), before: Number((e.beforeEdit as { amount?: unknown } | null)?.amount) || null, by: names.get(e.recordedByUserId ?? '') ?? '', at: e.createdAt.toISOString(), place: e.campus.name, file: e.receiptUrl, side: side('EXPENSE', Number(e.amount)) })),
    ...refunds.map((r) => ({ ...none, kind: 'REFUND' as const, id: r.id, title: child(r.studentId), note: r.reason, amount: Number(r.amount), by: names.get(r.requestedById) ?? '', at: r.createdAt.toISOString(), side: side('REFUND', Number(r.amount)) })),
    ...voids.map((v) => ({ ...none, kind: 'VOID' as const, id: v.id, title: `${child(v.studentId)}${v.receiptNumber ? ` · ${v.receiptNumber}` : ''}`, note: v.reason, amount: Number(v.amount), by: names.get(v.requestedById) ?? '', at: v.createdAt.toISOString(), side: side('VOID', Number(v.amount)) })),
    ...discounts.map((d) => ({ ...none, kind: 'DISCOUNT' as const, id: d.id, title: d.child, note: d.invoice, amount: d.discount, percent: d.percent, by: d.by, at: new Date(d.at).toISOString(), side: side('DISCOUNT', d.percent) })),
    ...leaves.map((l) => ({ ...none, kind: 'LEAVE' as const, id: l.id, title: l.applicantName, note: l.reason, amount: null, by: '', at: l.createdAt.toISOString(), leave: { type: l.leaveType, from: l.startDate.toISOString(), to: l.endDate.toISOString() }, side: side('LEAVE', null) })),
  ]
  return out.sort((a, b) => a.at.localeCompare(b.at))
}
