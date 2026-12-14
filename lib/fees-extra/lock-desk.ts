/**
 * S966 + S970 (owner 14/12) — the platform-fee lock for the office: who is closed or closes within 3 days (with the parent's
 * phone), and one month in numbers: who paid after the warning and who only after the lock. Limited to the person's places.
 * Server-only.
 */
import { prisma } from '@/lib/prisma'
import { visibleStudentIds } from '@/lib/places/server'
import type { Places } from '@/lib/places/rules'
import { lockCard, lockCharges } from './lock'
import { givenBack, lockOutcome, type LockOutcome } from './rules'

const num = (v: unknown) => Number(v ?? 0)
const r2 = (n: number) => Math.round(n * 100) / 100

async function scopeOf(places: Places) {
  const ids = await visibleStudentIds(places)
  return ids ? { studentId: { in: ids.length ? ids : ['__none__'] } } : {}
}

export interface DeskLock { studentId: string; name: string; campus: string; state: 'LOCKED' | 'SOON'; at: string; daysLeft: number; amount: number; wallet: number; checking: boolean; grace: boolean; /** S973: the fee was given back */ refunded: boolean; feeTypeId: string; opened: number; /** who to write to: the parent account, else the number kept on the student's file (id null) */ guardian: { id: string | null; name: string; phone: string } | null }

export async function deskLocks(places: Places): Promise<DeskLock[]> {
  const mine = await lockCharges(await scopeOf(places))
  if (!mine.length) return []
  const students = await prisma.student.findMany({
    where: { id: { in: [...new Set(mine.map((c) => c.studentId))] } },
    select: { id: true, firstName: true, lastName: true, phoneNumber: true, fatherPhoneNumber: true, motherPhoneNumber: true, campus: { select: { name: true } }, guardians: { where: { isActive: true }, select: { id: true, firstName: true, lastName: true, phoneNumber: true }, take: 1 } },
  })
  const out: DeskLock[] = []
  for (const s of students) {
    const l = await lockCard(s.id, true)
    if (!l?.money) continue
    const g = s.guardians[0], own = s.fatherPhoneNumber || s.motherPhoneNumber || s.phoneNumber
    out.push({
      studentId: s.id, name: `${s.firstName} ${s.lastName}`.trim(), campus: s.campus?.name ?? '', state: l.state, at: l.at, daysLeft: l.daysLeft,
      amount: l.money.amount, wallet: l.money.wallet, checking: l.money.checking, grace: l.grace, refunded: l.refunded, feeTypeId: l.feeTypeId,
      opened: Math.max(0, ...mine.filter((c) => c.studentId === s.id).map((c) => c.graceCount)),
      guardian: g ? { id: g.id, name: `${g.firstName} ${g.lastName}`.trim(), phone: g.phoneNumber } : own ? { id: null, name: s.firstName, phone: own } : null,
    })
  }
  return out.sort((a, b) => (a.state === b.state ? a.at.localeCompare(b.at) : a.state === 'LOCKED' ? -1 : 1))
}

/** «Your work today»: closed now, or closing today / tomorrow, and no receipt waiting to be checked. A fee given back is nobody's work. */
export const deskLocksToCall = async (places: Places) => (await deskLocks(places)).filter((l) => !l.checking && !l.refunded && (l.state === 'LOCKED' || l.daysLeft <= 1)).length

const KEYS: LockOutcome[] = ['EARLY', 'AFTER_WARNING', 'AFTER_LOCK', 'LOCKED', 'WAITING', 'REFUNDED']

/** S970: the platform fees due in one month (Cairo), by how each one ended. */
export async function lockMonth(places: Places, ym: string, now = new Date()) {
  const charges = await prisma.studentFeeCharge.findMany({ where: { onUnpaid: 'LOCK_LMS', ...(await scopeOf(places)) } })
  const inv = new Map((await prisma.feeInvoice.findMany({
    where: { id: { in: charges.map((c) => c.invoiceId) }, status: { not: 'CANCELLED' } },
    select: { id: true, status: true, dueDate: true, totalAmount: true, paidAmount: true, refundedAmount: true, payments: { where: { status: 'COMPLETED' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
  })).map((i) => [i.id, i]))
  const month = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(d).slice(0, 7)
  const counts = Object.fromEntries(KEYS.map((k) => [k, { count: 0, amount: 0 }])) as Record<LockOutcome, { count: number; amount: number }>
  let opened = 0, lockedDays = 0, total = 0
  for (const c of charges) {
    const i = inv.get(c.invoiceId)
    if (!i || month(i.dueDate) !== ym) continue
    const paidAt = i.status === 'PAID' ? i.payments[0]?.createdAt ?? i.dueDate : null
    const k: LockOutcome = givenBack({ status: i.status, paidAmount: num(i.paidAmount), refundedAmount: num(i.refundedAmount) }) ? 'REFUNDED' : lockOutcome({ dueDate: i.dueDate, graceUntil: c.graceUntil, paidAt }, now)
    counts[k].count++
    counts[k].amount = r2(counts[k].amount + num(i.totalAmount))
    total++
    if (c.graceCount > 0) opened++
    if (k === 'AFTER_LOCK') lockedDays += (paidAt!.getTime() - Math.max(i.dueDate.getTime(), c.graceUntil?.getTime() ?? 0)) / 86_400_000
  }
  return { month: ym, total, counts, opened, avgLockedDays: counts.AFTER_LOCK.count ? Math.round((lockedDays / counts.AFTER_LOCK.count) * 10) / 10 : null }
}
