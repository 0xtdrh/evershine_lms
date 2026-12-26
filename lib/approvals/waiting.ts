/**
 * S2799 (server): everything that waits for a yes in one list — expenses, refunds, cancelled receipts, big discounts, withdrawals,
 * money moved between boxes, box differences, absence excuses, leaves. (The other decisions of the system: DECISIONS in lib/today/catalog.ts.)
 * It only reads: the decision itself goes to the address each request always had, with all its checks.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission, DEFAULT_PERMISSION_MATRIX } from '@/lib/rbac'
import { staffNames } from '@/lib/contacts/contact-log'
import { campusWhere, userWhere, type Places } from '@/lib/places/rules'
import { visibleGroupIds, visibleStudentIds, type Who } from '@/lib/places/server'
import { isStopManager } from '@/lib/students/stop-rules'
import { waitingDiscounts } from '@/lib/discounts/hand-approval'
import { limitTable, standsFor } from './engine'
import { modeOf } from './mode'
import { decide, limitFor, type DeputyPower, type LimitKind } from './rules'

export type WaitKind = 'EXPENSE' | 'REFUND' | 'VOID' | 'DISCOUNT' | 'WITHDRAW' | 'TRANSFER' | 'BOX' | 'EXCUSE' | 'LEAVE'
export interface Waiting {
  kind: WaitKind; id: string; title: string; note: string | null; amount: number | null; /** the discount in % */ percent: number | null
  before: number | null; by: string; at: string; place: string | null; file: string | null; leave: { type: string; from: string; to: string } | null
  /** a cash box that did not add up · the session an excuse is for */
  count?: { expected: number; counted: number }; day?: string
  /** YOU = decide it · ABOVE = more than he may approve, it is with the one above him · BRANCH = the owner sees it, the branch manager decides */
  side: 'YOU' | 'ABOVE' | 'BRANCH'
}
const POWER: Record<WaitKind, DeputyPower | null> = { EXPENSE: 'expenses:approve', REFUND: 'refunds:approve', VOID: 'payment_voids:approve', DISCOUNT: null, WITHDRAW: null, TRANSFER: null, BOX: null, EXCUSE: null, LEAVE: 'leaves:approve' }
/** The kinds with a number in the limits table. */
const LIMITED: Partial<Record<WaitKind, LimitKind>> = { EXPENSE: 'EXPENSE', REFUND: 'REFUND', VOID: 'VOID', DISCOUNT: 'DISCOUNT', WITHDRAW: 'REFUND', TRANSFER: 'TRANSFER', BOX: 'BOX' }
/** No stand-in: whoever has the permission answers, the owner too. */
const OPEN_PERM: Partial<Record<WaitKind, string>> = { WITHDRAW: 'wallet', TRANSFER: 'treasury', BOX: 'treasury', EXCUSE: 'absence_excuses' }

/** What the branch manager may decide today (the owner sees the rest as his). */
async function managerPowers(): Promise<(k: WaitKind) => boolean> {
  const [someone, rows] = await Promise.all([
    prisma.user.count({ where: { role: 'BRANCH_MANAGER', isActive: true } }),
    prisma.rolePermission.findMany({ where: { role: 'BRANCH_MANAGER', action: 'approve' }, select: { resource: true, isEnabled: true } }),
  ])
  const base = DEFAULT_PERMISSION_MATRIX.BRANCH_MANAGER as Record<string, string[] | undefined>
  return (k) => {
    if (!someone) return false
    const resource = OPEN_PERM[k] ?? POWER[k]?.split(':')[0]
    if (!resource) return true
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
  // the rest: a wallet withdrawal, money moved between boxes, a box that did not add up, an absence excuse
  const [withdrawals, accounts, groups] = await Promise.all([
    may('wallet') ? prisma.walletWithdrawal.findMany({ where: { status: 'PENDING', ...ofKids }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, studentId: true, amount: true, reason: true, payoutMethod: true, requestedById: true, createdAt: true } }) : [],
    may('treasury') ? prisma.moneyAccount.findMany({ where: places.all ? {} : campusWhere(places), select: { id: true, name: true } }) : [],
    may('absence_excuses') ? visibleGroupIds(places) : [],
  ])
  const [transfers, boxes, excuses] = await Promise.all([
    accounts.length ? prisma.moneyTransfer.findMany({ where: { status: 'PENDING', createdById: { not: user.id }, fromAccountId: { in: accounts.map((a) => a.id) } }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, fromAccountId: true, toAccountId: true, amount: true, note: true, createdById: true, createdAt: true } }) : [],
    accounts.length ? prisma.cashCount.findMany({ where: { status: 'PENDING', countedById: { not: user.id }, accountId: { in: accounts.map((a) => a.id) } }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, accountId: true, difference: true, expected: true, counted: true, note: true, countedById: true, createdAt: true } }) : [],
    may('absence_excuses') ? prisma.absenceExcuse.findMany({ where: { status: 'PENDING', ...(groups ? { classSectionId: { in: groups } } : {}) }, orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, studentId: true, sessionDate: true, reason: true, createdAt: true } }) : [],
  ])
  const far = transfers.map((t) => t.toAccountId).filter((id) => !accounts.some((a) => a.id === id))
  const boxNames = [...accounts, ...(far.length ? await prisma.moneyAccount.findMany({ where: { id: { in: far } }, select: { id: true, name: true } }) : [])], box = (id: string) => { const a = boxNames.find((x) => x.id === id); return a?.name ?? '—' }
  const [children, names] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: [...refunds, ...voids, ...withdrawals, ...excuses].map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    staffNames([...expenses.map((e) => e.recordedByUserId), ...[...refunds, ...voids, ...withdrawals].map((r) => r.requestedById), ...transfers.map((t) => t.createdById), ...boxes.map((b) => b.countedById)].filter((x): x is string => !!x)),
  ])
  const child = (id: string) => { const c = children.find((x) => x.id === id); return c ? `${c.firstName} ${c.lastName}`.trim() : '—' }
  const side = (kind: WaitKind, value: number | null): Waiting['side'] => {
    const limit = (role: string, titleId?: string | null) => (LIMITED[kind] ? limitFor(table, { role, titleId }, LIMITED[kind]!) : null)
    // only when the owner chose «the branch manager up to these numbers»; nothing chosen, or «me» = it is his
    if (owner && modeOf(table) !== 'BRANCH') return 'YOU'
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
    ...withdrawals.map((w) => ({ ...none, kind: 'WITHDRAW' as const, id: w.id, title: child(w.studentId), note: [w.payoutMethod, w.reason].filter(Boolean).join(' · '), amount: Number(w.amount), by: names.get(w.requestedById) ?? '', at: w.createdAt.toISOString(), side: side('WITHDRAW', Number(w.amount)) })),
    ...transfers.map((t) => ({ ...none, kind: 'TRANSFER' as const, id: t.id, title: `${box(t.fromAccountId)} ← ${box(t.toAccountId)}`, note: t.note, amount: Number(t.amount), by: names.get(t.createdById) ?? '', at: t.createdAt.toISOString(), side: side('TRANSFER', Number(t.amount)) })),
    ...boxes.map((b) => ({ ...none, kind: 'BOX' as const, id: b.id, title: box(b.accountId), note: b.note, amount: Number(b.difference), count: { expected: Number(b.expected), counted: Number(b.counted) }, by: names.get(b.countedById) ?? '', at: b.createdAt.toISOString(), side: side('BOX', Math.abs(Number(b.difference))) })),
    ...excuses.map((x) => ({ ...none, kind: 'EXCUSE' as const, id: x.id, title: child(x.studentId), note: x.reason, amount: null, day: x.sessionDate.toISOString(), by: '', at: x.createdAt.toISOString(), side: side('EXCUSE', null) })),
    ...leaves.map((l) => ({ ...none, kind: 'LEAVE' as const, id: l.id, title: l.applicantName, note: l.reason, amount: null, by: '', at: l.createdAt.toISOString(), leave: { type: l.leaveType, from: l.startDate.toISOString(), to: l.endDate.toISOString() }, side: side('LEAVE', null) })),
  ]
  return out.sort((a, b) => a.at.localeCompare(b.at))
}
