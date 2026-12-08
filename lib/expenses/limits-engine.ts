/** Owner 8/12: the expense-limits card — each person's last 7 days, what waits, and the suggested limits. Server only. */

import { prisma } from '@/lib/prisma'
import { campusWhere } from '@/lib/places/rules'
import { loadPlaces } from '@/lib/places/server'
import { getTreasurySettings } from '@/lib/treasury/engine'
import { suggestLimits, weekState, wouldWait, type ExpRow } from './limits'

type Who = { id: string; role: string; campusId?: string | null }
const DAY = 86_400_000

export async function limitsReport(user: Who) {
  const places = await loadPlaces(user as never)
  const s = await getTreasurySettings()
  const now = new Date()
  const rows = await prisma.expense.findMany({
    where: { isDeleted: false, createdAt: { gte: new Date(now.getTime() - 90 * DAY) }, ...campusWhere(places) },
    select: { amount: true, recordedByUserId: true, createdAt: true, isApproved: true, waitKind: true },
  })
  const exp: ExpRow[] = rows.map((r) => ({ amount: Number(r.amount), userId: r.recordedByUserId, createdAt: r.createdAt }))
  const weekAgo = now.getTime() - 7 * DAY
  const byUser = new Map<string, { week: number; count: number; waiting: number }>()
  for (const r of rows) {
    if (!r.recordedByUserId) continue
    const x = byUser.get(r.recordedByUserId) ?? { week: 0, count: 0, waiting: 0 }
    if (r.createdAt.getTime() >= weekAgo) { x.week += Number(r.amount); x.count++ }
    if (!r.isApproved) x.waiting++
    byUser.set(r.recordedByUserId, x)
  }
  const users = await prisma.user.findMany({ where: { id: { in: [...byUser.keys()] } }, select: { id: true, displayName: true, email: true, role: true } })
  const weekly = s.expenseApprovalOn ? s.expenseWeeklyFrom : 0
  const people = users.map((u) => {
    const x = byUser.get(u.id)!
    const round = Math.round(x.week * 100) / 100
    return {
      userId: u.id, name: u.displayName || u.email.split('@')[0], role: u.role, week: round, count: x.count, waiting: x.waiting,
      limit: weekly, pct: weekly > 0 ? Math.round((round / weekly) * 100) : null,
      state: u.role === 'SUPER_ADMIN' ? 'OK' : weekState(round, weekly),
    }
  }).filter((p) => p.count > 0 || p.waiting > 0).sort((a, b) => b.week - a.week)
  const last30 = rows.filter((r) => r.createdAt.getTime() >= now.getTime() - 30 * DAY)
  const suggestion = suggestLimits(exp, now)
  const single = s.expenseApprovalOn ? s.expenseApprovalFrom : 0
  return {
    settings: { on: s.expenseApprovalOn, single: s.expenseApprovalFrom, weekly: s.expenseWeeklyFrom },
    people,
    waiting: rows.filter((r) => !r.isApproved).length,
    last30: { total: last30.length, overSingle: last30.filter((r) => r.waitKind === 'SINGLE').length, overWeekly: last30.filter((r) => r.waitKind === 'WEEKLY').length },
    suggestion: suggestion && {
      ...suggestion, basedOn: exp.length,
      waitNow: wouldWait(exp, single, weekly), waitSuggested: wouldWait(exp, suggestion.single, suggestion.weekly),
    },
  }
}
