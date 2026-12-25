/** S2685 (server): the full hand-over of somebody who leaves. Everything the system knows is read live; the rest is ticked. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import type { Who } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { inHands, plannedEnd } from './leaving'
import { StaffError, staffTarget } from './engine'

export const HAND_CHECKS = [
  { key: 'KEYS', en: 'Keys and devices came back', ar: 'المفاتيح والأجهزة رجعت' },
  { key: 'CHATS', en: 'Out of the work WhatsApp groups', ar: 'خرج من جروبات واتساب الشغل' },
  { key: 'ACCOUNTS', en: 'Passwords he knew were changed', ar: 'الباسوردات اللي كان يعرفها اتغيّرت' },
  { key: 'PAPER', en: 'He signed that he received his money', ar: 'مضى إنه استلم حسابه' },
] as const
export type HandCheck = (typeof HAND_CHECKS)[number]['key']
type Checks = Partial<Record<HandCheck, { by: string; at: string }>>

export async function exitSheet(viewer: Who & { role: string }, userId: string) {
  await staffTarget(viewer, userId)
  const [u, plan, row, teacher] = await Promise.all([prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { isActive: true } }), plannedEnd(userId), prisma.staffExit.findUnique({ where: { userId } }), prisma.teacher.findUnique({ where: { userId }, select: { id: true } })])
  const money = checkPermission(viewer.role as never, 'salaries', 'read')
  const [hands, tasks, crm, groups, advances, balance] = await Promise.all([
    inHands(userId, teacher?.id ?? null), prisma.workTask.count({ where: { assigneeId: userId, status: { not: 'DONE' } } }), prisma.crmContact.count({ where: { ownerId: userId } }),
    teacher ? prisma.classSection.count({ where: { status: 'ACTIVE', subjectOfferings: { some: { teacherId: teacher.id } } } }) : 0,
    money ? (await import('@/lib/payroll/engine')).advanceLeft(userId) : 0, (await import('@/lib/leaves/balance')).balances([userId], (plan?.lastDay ?? cairoToday()).slice(0, 4)),
  ])
  const items = [
    { key: 'groups', en: 'Groups with another instructor', ar: 'الجروبات راحت لمدرب تاني', left: groups }, { key: 'tasks', en: 'Tasks handed over', ar: 'المهام اتسلّمت', left: tasks },
    { key: 'crm', en: 'Customers handed over', ar: 'العملاء اتسلّموا', left: crm }, { key: 'covers', en: 'No sessions left to cover', ar: 'مفيش حصص كان هيغطيها', left: hands.covers },
    { key: 'complaints', en: 'Complaints handed over', ar: 'الشكاوى اتسلّمت', left: hands.complaints }, { key: 'kits', en: 'Kits came back', ar: 'الكيتات رجعت', left: hands.kits.length },
    ...(money ? [{ key: 'slips', en: 'All payslips paid', ar: 'كل القسايم اتدفعت', left: hands.slips.length }, { key: 'advance', en: 'Advance paid back', ar: 'السلفة اتسددت', left: advances }] : []),
  ].filter((i) => i.key !== 'groups' && i.key !== 'covers' ? true : !!teacher)
  const checks = (row?.checks ?? {}) as Checks, names = await staffNames([...new Set([...Object.values(checks).map((c) => c!.by), ...(row?.closedById ? [row.closedById] : [])])])
  return {
    leaving: !u.isActive || !!plan, stopped: !u.isActive, lastDay: plan?.lastDay ?? null, items, kits: hands.kits, leaveLeft: balance.get(userId)?.left ?? 0,
    checks: HAND_CHECKS.map((c) => ({ ...c, done: !!checks[c.key], by: checks[c.key] ? names.get(checks[c.key]!.by) ?? '' : '' })), note: row?.note ?? '', closed: row?.closedAt ? { at: row.closedAt, by: names.get(row.closedById ?? '') ?? '' } : null,
  }
}
export async function saveExit(viewer: Who & { role: string }, userId: string, v: { check?: HandCheck; on?: boolean; note?: string; close?: boolean }) {
  const s = await exitSheet(viewer, userId)
  if (!s.leaving) throw new StaffError('NOT_LEAVING', 'He still works here · لسه شغال معانا')
  if (s.closed) throw new StaffError('CLOSED', 'Closed already · اتقفلت خلاص', 409)
  const row = await prisma.staffExit.findUnique({ where: { userId } }), checks = { ...((row?.checks ?? {}) as Checks) }
  if (v.check) { if (v.on) checks[v.check] = { by: viewer.id, at: new Date().toISOString() }; else delete checks[v.check] }
  const note = v.note === undefined ? row?.note ?? null : v.note || null
  if (v.close) {
    if (!s.stopped) throw new StaffError('STILL_IN', 'His account still works: close it after his last day · حسابه لسه شغال: اقفلها بعد آخر يوم')
    // something is still open: the reason is written, it never closes in silence
    if ((s.items.some((i) => i.left > 0) || s.checks.some((c) => !c.done)) && (note ?? '').length < 5) throw new StaffError('OPEN_ITEMS', 'Something is still open: finish it or write why · لسه في حاجات مفتوحة: خلّصها أو اكتب السبب')
  }
  const data = { checks: checks as never, note, ...(v.close && { closedAt: new Date(), closedById: viewer.id }) }
  await prisma.staffExit.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  return exitSheet(viewer, userId)
}
/** People who stopped in the last 60 days and whose hand-over is not closed. */
export async function exitsOpen() {
  const gone = await prisma.auditLog.findMany({ where: { action: 'END_OF_SERVICE', timestamp: { gte: new Date(Date.now() - 60 * 86_400_000) } }, distinct: ['entityId'], select: { entityId: true } }), ids = gone.map((g) => g.entityId)
  if (!ids.length) return 0
  const [stopped, closed] = await Promise.all([prisma.user.count({ where: { id: { in: ids }, isActive: false } }), prisma.staffExit.count({ where: { userId: { in: ids }, closedAt: { not: null }, } })])
  return Math.max(0, stopped - closed)
}
