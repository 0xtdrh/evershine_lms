/**
 * KITS STAGE 1 — the overview numbers, the «needs work» lists and the today-task counters. Server-only.
 */
import { prisma } from '@/lib/prisma'
import { campusWhere, type Places } from '@/lib/places/rules'
import { countsMissing } from './counts'
import { invSettings } from './engine'

const placeIn = (p: Places) => campusWhere(p)

export async function overview(places: Places) {
  const pw = placeIn(places)
  const now = new Date()
  const [byLoc, byCond, overdue, maintDue, stock, toApprove, unitValue] = await Promise.all([
    prisma.invUnit.groupBy({ by: ['locType'], where: pw, _count: { _all: true } }),
    prisma.invUnit.groupBy({ by: ['condition'], where: { ...pw, locType: { notIn: ['GONE', 'LOST'] } }, _count: { _all: true } }),
    prisma.invUnit.count({ where: { ...pw, locType: { in: ['TEACHER', 'STUDENT'] }, dueBackAt: { lt: now } } }),
    prisma.invUnit.count({ where: { ...pw, locType: { in: ['PLACE', 'TEACHER'] }, nextMaintenanceAt: { lte: now } } }),
    prisma.invStock.findMany({ where: pw, select: { qty: true, minQty: true, item: { select: { minStock: true, unitCost: true } } } }),
    prisma.invCount.count({ where: { ...pw, status: 'SUBMITTED' } }),
    prisma.invUnit.aggregate({ where: { ...pw, locType: { notIn: ['GONE', 'LOST'] } }, _sum: { cost: true } }),
  ])
  const loc = (k: string) => byLoc.find((x) => x.locType === k)?._count._all ?? 0
  const cond = (k: string) => byCond.find((x) => x.condition === k)?._count._all ?? 0
  const low = stock.filter((s) => { const m = s.minQty ?? s.item.minStock; return m > 0 && s.qty < m }).length
  const stockValue = stock.reduce((a, s) => a + (s.item.unitCost ? Number(s.item.unitCost) * s.qty : 0), 0)
  return {
    units: byLoc.filter((x) => x.locType !== 'GONE').reduce((a, b) => a + b._count._all, 0),
    atPlace: loc('PLACE'), withTeachers: loc('TEACHER'), withChildren: loc('STUDENT'), inMaintenance: loc('MAINTENANCE'), lost: loc('LOST'),
    missingParts: cond('MISSING'), damaged: cond('DAMAGED'), overdue, maintenanceDue: maintDue, lowStock: low, countsToApprove: toApprove,
    value: Math.round((Number(unitValue._sum.cost ?? 0) + stockValue) * 100) / 100,
  }
}

// ---------- today counters (module off = 0) ----------
async function on() { return (await import('@/lib/platform/settings')).isModuleOn('inventory') }

export async function todayLowStock(places: Places) {
  if (!(await on())) return 0
  const rows = await prisma.invStock.findMany({ where: placeIn(places), select: { qty: true, minQty: true, item: { select: { minStock: true, isActive: true } } } })
  return rows.filter((s) => s.item.isActive && (s.minQty ?? s.item.minStock) > 0 && s.qty < (s.minQty ?? s.item.minStock)).length
}
export async function todayMissingParts(places: Places) {
  if (!(await on())) return 0
  return prisma.invUnit.count({ where: { ...placeIn(places), condition: { in: ['MISSING', 'DAMAGED'] }, locType: 'PLACE' } })
}
export async function todayMaintenance(places: Places) {
  if (!(await on())) return 0
  return prisma.invUnit.count({ where: { ...placeIn(places), locType: { in: ['PLACE', 'TEACHER'] }, nextMaintenanceAt: { lte: new Date() } } })
}
export async function todayOverdue(places: Places) {
  if (!(await on())) return 0
  return prisma.invUnit.count({ where: { ...placeIn(places), locType: { in: ['TEACHER', 'STUDENT'] }, dueBackAt: { lt: new Date() } } })
}
export async function todayCountsToApprove(places: Places) {
  if (!(await on())) return 0
  return prisma.invCount.count({ where: { ...placeIn(places), status: 'SUBMITTED' } })
}
export async function todayCountMissing(places: Places) {
  if (!(await on())) return 0
  return countsMissing(places)
}
export async function todayGroupsShort(places: Places) {
  if (!(await on())) return 0
  const rows = await (await import('./schedule')).groupShortages(places)
  return new Set(rows.map((r) => r.groupId)).size
}
/** Missing parts that came back with an instructor in the last 30 days (owner decision 4: shown to the manager, never deducted). */
export async function teacherMissingReport(places: Places, days = 30) {
  const s = await invSettings()
  if (!s.teacherMissingToManager) return []
  const rows = await prisma.invMove.findMany({
    where: { ...placeIn(places), kind: 'CHECKIN', fromType: 'TEACHER', at: { gte: new Date(Date.now() - days * 86400_000) } },
    select: { fromId: true, missing: true, unitId: true, at: true },
  })
  const { cleanMissing, missingCount } = await import('./rules')
  const by = new Map<string, { teacherId: string; returns: number; pieces: number }>()
  for (const r of rows) {
    const n = missingCount(cleanMissing(r.missing))
    if (!n || !r.fromId) continue
    const x = by.get(r.fromId) ?? { teacherId: r.fromId, returns: 0, pieces: 0 }
    x.returns++; x.pieces += n
    by.set(r.fromId, x)
  }
  const names = await (await import('./engine')).peopleNames([...by.keys()])
  return [...by.values()].map((x) => ({ ...x, name: names.get(x.teacherId) ?? '' })).sort((a, b) => b.pieces - a.pieces)
}

/** The morning summary to the people who manage stock (one message per place with something to do). Module off = nothing. */
export async function inventoryDailyJob() {
  if (!(await on())) return { sent: 0 }
  const { ALL_PLACES } = await import('@/lib/places/rules')
  const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
  const campuses = await prisma.invUnit.groupBy({ by: ['campusId'] })
  const stockPlaces = await prisma.invStock.groupBy({ by: ['campusId'] })
  let sent = 0
  for (const campusId of [...new Set([...campuses, ...stockPlaces].map((c) => c.campusId))]) {
    const p = { ...ALL_PLACES, all: false, campusIds: [campusId] }
    const [low, late, maint] = await Promise.all([todayLowStock(p), todayOverdue(p), todayMaintenance(p)])
    if (!low && !late && !maint) continue
    sent += await notifyUsers(await usersWithPermission('inventory', 'update', campusId), 'INVENTORY_ALERT', {
      title: 'Stock today', message: `${low} under the minimum, ${late} not back on time, ${maint} due for maintenance`,
      titleAr: 'المخزون النهارده', messageAr: `${low} تحت الحد الأدنى، ${late} مارجعتش في ميعادها، ${maint} محتاجة صيانة`,
    })
  }
  return { sent }
}
