/**
 * Screens batch 1 (S320 / S366 / S372): the key numbers above a list, worked out on the server for the person's places
 * (header place picker narrows them). Cached 2 min per person + screen + place so the numbers show at once (S372); the
 * «may leave» count reuses the churn engine and is cached 10 min (it is heavy).
 * Same sums as the home page (lib/insights) and today tasks (lib/today/server.ts) so a number is the same everywhere.
 */
import { prisma } from '@/lib/prisma'
import { cached } from '@/lib/cache/ttl'
import { checkPermission } from '@/lib/rbac'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting } from '@/lib/settings/app-settings'
import { requestPlaces, studentWhere, groupWhere, invoiceWhere, type Places } from '@/lib/places/server'
import { campusWhere } from '@/lib/places/rules'
import { NUMBERS, changePct, cleanSetting, pickNumbers, type Need, type Screen } from './numbers'

type User = { id: string; role: string }
export interface NumberValue { key: string; en: string; ar: string; value: number; money?: boolean; change?: number | null; ids?: string[] }

const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY']
const DAY = 86_400_000
const num = (v: unknown) => Number(v ?? 0) || 0

/** Cairo month / day starts as UTC instants (Cairo = UTC+2, like the business-growth engine) */
function periods() {
  const today = cairoToday()
  const dayStart = new Date(`${today}T00:00:00+02:00`)
  const [y, m] = today.split('-').map(Number)
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+02:00`)
  const prevYm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  const prevMonthStart = new Date(`${prevYm}-01T00:00:00+02:00`)
  // «the same days of last month»: last month's start + as long as this month has run (never past this month's start)
  const prevSameEnd = new Date(Math.min(prevMonthStart.getTime() + (Date.now() - monthStart.getTime()), monthStart.getTime()))
  return { today, dayStart, monthStart, prevMonthStart, prevSameEnd }
}

export function allowedFor(role: string) {
  return (need: Need) => need === 'none'
    || (need === 'money' && checkPermission(role as never, 'fees', 'read'))
    || (need === 'risk' && OFFICE.includes(role) && checkPermission(role as never, 'students', 'read'))
}

async function atRisk(user: User, places: Places, campusId: string | null) {
  return cached(`screen-risk:${user.id}:${campusId ?? ''}`, 10 * 60_000, async () => {
    const { churnRows } = await import('@/lib/churn/engine')
    return (await churnRows(places)).filter((r) => r.level === 'HIGH').length
  })
}

async function studentNumbers(keys: string[], user: User, places: Places, campusId: string | null) {
  const p = periods()
  const base = { isActive: true, ...studentWhere(places) }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'ACTIVE') out[k] = { value: await prisma.student.count({ where: { ...base, enrollmentStatus: 'ACTIVE' } as never }) }
    if (k === 'NEW_MONTH') {
      const [now, before] = await Promise.all([
        prisma.student.count({ where: { ...base, createdAt: { gte: p.monthStart } } as never }),
        prisma.student.count({ where: { ...base, createdAt: { gte: p.prevMonthStart, lt: p.prevSameEnd } } as never }),
      ])
      out[k] = { value: now, change: changePct(now, before) }
    }
    if (k === 'OVERDUE') out[k] = { value: await prisma.student.count({ where: { ...base, feeStatus: 'OVERDUE' } as never }) }
    if (k === 'PARTIAL') out[k] = { value: await prisma.student.count({ where: { ...base, feeStatus: 'PARTIALLY_PAID' } as never }) }
    if (k === 'NO_GROUP') out[k] = { value: await prisma.student.count({ where: { ...base, enrollmentStatus: 'ACTIVE', enrollments: { none: { status: 'ACTIVE' } } } as never }) }
    if (k === 'AT_RISK') out[k] = { value: await atRisk(user, places, campusId) }
  }))
  return out
}

async function groupNumbers(keys: string[], places: Places) {
  const base = { isActive: true, kind: 'GROUP', status: 'ACTIVE', cancelledAt: null, ...groupWhere(places) }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'RUNNING') out[k] = { value: await prisma.classSection.count({ where: { ...base, startDate: { not: null } } as never }) }
    if (k === 'SOON') out[k] = { value: await prisma.classSection.count({ where: { ...base, startDate: null } as never }) }
    if (k === 'BELOW_MIN') {
      // the same rule as the today task «groups below the minimum»
      const rows = await prisma.classSection.findMany({ where: { ...base, startAlertedAt: { not: null }, startDate: null, startConfirmedAt: null } as never, select: { id: true }, take: 500 })
      out[k] = { value: rows.length, ids: rows.map((r) => r.id) }
    }
    if (k === 'FULL') {
      const rows = await prisma.classSection.findMany({ where: { ...base, maxStudents: { not: null } } as never, select: { id: true, maxStudents: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } }, take: 2000 }) as unknown as { id: string; maxStudents: number; _count: { enrollments: number } }[]
      const full = rows.filter((r) => r._count.enrollments >= r.maxStudents)
      out[k] = { value: full.length, ids: full.map((r) => r.id) }
    }
    if (k === 'NO_TEACHER') out[k] = { value: await prisma.classSection.count({ where: { ...base, subjectOfferings: { none: { teacherId: { not: null } } } } as never }) }
  }))
  return out
}

async function collectionNumbers(keys: string[], places: Places) {
  const p = periods()
  const paid = { status: 'COMPLETED', invoice: invoiceWhere(places) }
  const sum = async (where: Record<string, unknown>) => num((await prisma.feePayment.aggregate({ where: { ...paid, ...where } as never, _sum: { amount: true } }))._sum.amount)
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'TODAY') out[k] = { value: await sum({ paymentDate: { gte: p.dayStart } }), money: true }
    if (k === 'MONTH') {
      const [now, before] = await Promise.all([sum({ paymentDate: { gte: p.monthStart } }), sum({ paymentDate: { gte: p.prevMonthStart, lt: p.prevSameEnd } })])
      out[k] = { value: now, money: true, change: changePct(now, before) }
    }
    if (k === 'OVERDUE_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: new Date(`${p.today}T00:00:00Z`) }, ...invoiceWhere(places) } as never }) }
    if (k === 'PROOFS') out[k] = { value: await prisma.feeInvoice.count({ where: { proofStatus: 'PENDING', ...invoiceWhere(places) } as never }) }
  }))
  return out
}

async function taskNumbers(keys: string[], user: User) {
  const today = cairoToday()
  const open = { status: { not: 'DONE' } }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'MINE_TODAY') out[k] = { value: await prisma.workTask.count({ where: { assigneeId: user.id, ...open, dueDate: { lte: today } } }) }
    if (k === 'LATE') out[k] = { value: await prisma.workTask.count({ where: { assigneeId: user.id, ...open, dueDate: { lt: today } } }) }
    if (k === 'GIVEN_OPEN') out[k] = { value: await prisma.workTask.count({ where: { createdById: user.id, assigneeId: { not: user.id }, ...open } }) }
    if (k === 'DONE_WEEK') {
      const since = new Date(Date.now() - 7 * DAY), before = new Date(Date.now() - 14 * DAY)
      const [now, prev] = await Promise.all([
        prisma.workTask.count({ where: { assigneeId: user.id, status: 'DONE', doneAt: { gte: since } } }),
        prisma.workTask.count({ where: { assigneeId: user.id, status: 'DONE', doneAt: { gte: before, lt: since } } }),
      ])
      out[k] = { value: now, change: changePct(now, prev) }
    }
  }))
  return out
}

// ── batch 3 (owner 4/12): attendance, invoices, waiting list, CRM, complaints ─────────────────────────────────────────
const addDaysIso = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

async function attendanceNumbers(keys: string[], user: User, places: Places) {
  const today = cairoToday()
  // the groups this person looks after: an instructor's own groups, else the running groups of their places
  let ids: string[]
  if (user.role === 'TEACHER') {
    const { getTeacherByUserId, getTeacherClassSectionIds } = await import('@/lib/academic/teacher-scope')
    const t = await getTeacherByUserId(user.id)
    ids = t ? await getTeacherClassSectionIds(t.id) : []
  } else {
    ids = (await prisma.classSection.findMany({ where: { isActive: true, status: 'ACTIVE', ...groupWhere(places) } as never, select: { id: true }, take: 3000 })).map((g) => g.id)
  }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  if (!ids.length) { for (const k of keys) out[k] = { value: 0 }; return out }
  const needOcc = keys.some((k) => k !== 'ABSENT_TODAY')
  const occ = needOcc ? await (await import('@/lib/groups/occurrences')).occurrencesFor({ groupIds: ids }, addDaysIso(today, -7), today) : []
  const todays = occ.flatMap((g) => g.occurrences.filter((o) => o.date === today && o.status !== 'CANCELLED' && o.status !== 'HOLIDAY'))
  for (const k of keys) {
    if (k === 'TODAY_SESSIONS') out[k] = { value: todays.length }
    if (k === 'TAKEN_TODAY') out[k] = { value: todays.filter((o) => o.status === 'HELD').length }
    if (k === 'MISSING_WEEK') out[k] = { value: occ.reduce((n, g) => n + g.occurrences.filter((o) => o.date < today && o.status === 'MISSING').length, 0) }
    if (k === 'ABSENT_TODAY') out[k] = { value: await prisma.enrollmentAttendanceRecord.count({ where: { attendanceDate: new Date(`${today}T00:00:00Z`), status: 'ABSENT', studentEnrollment: { classSectionId: { in: ids } } } as never }) }
  }
  return out
}

async function invoiceNumbers(keys: string[], places: Places) {
  const p = periods()
  const w = invoiceWhere(places)
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'OVERDUE_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: new Date(`${p.today}T00:00:00Z`) }, ...w } as never }) }
    if (k === 'UNPAID') out[k] = { value: await prisma.feeInvoice.count({ where: { status: 'ISSUED', ...w } as never }) }
    if (k === 'PARTIAL_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { status: 'PARTIALLY_PAID', ...w } as never }) }
    if (k === 'PROOFS') out[k] = { value: await prisma.feeInvoice.count({ where: { proofStatus: 'PENDING', ...w } as never }) }
  }))
  return out
}

async function waitingNumbers(keys: string[], places: Places) {
  const base = { status: 'WAITING', ...campusWhere(places) }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'WAITING') out[k] = { value: await prisma.waitingListEntry.count({ where: base as never }) }
    if (k === 'WAIT_LONG') out[k] = { value: await prisma.waitingListEntry.count({ where: { ...base, createdAt: { lt: new Date(Date.now() - 14 * DAY) } } as never }) }
    if (k === 'FOR_GROUP') out[k] = { value: await prisma.waitingListEntry.count({ where: { ...base, classSectionId: { not: null } } as never }) }
    if (k === 'NEW_WEEK') out[k] = { value: await prisma.waitingListEntry.count({ where: { ...base, createdAt: { gte: new Date(Date.now() - 7 * DAY) } } as never }) }
  }))
  return out
}

async function crmNumbers(keys: string[], user: User) {
  const crm = await import('@/lib/crm/engine')
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  const counts = keys.some((k) => k !== 'CRM_HOT') ? await crm.todayCounts(user as never) : null
  for (const k of keys) {
    if (k === 'CRM_LATE') out[k] = { value: counts!.late }
    if (k === 'CRM_MINE') out[k] = { value: counts!.mine }
    if (k === 'CRM_TASKS') out[k] = { value: counts!.tasks }
    if (k === 'CRM_HOT') out[k] = { value: await prisma.crmContact.count({ where: { AND: [await crm.whereFor(user as never), { status: 'OPEN', score: { gte: 60 } }] } as never }) }
  }
  return out
}

async function complaintNumbers(keys: string[], user: User, places: Places) {
  const where = places.all ? {} : { OR: [{ campusId: null }, campusWhere(places)] }
  const open = { status: { in: ['NEW', 'IN_PROGRESS'] }, ...where }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'C_OPEN') out[k] = { value: await prisma.complaint.count({ where: open as never }) }
    // the same rule as the today task «complaints past their deadline» (suggestions / praise have no deadline)
    if (k === 'C_LATE') out[k] = { value: await prisma.complaint.count({ where: { ...open, kind: { in: ['COMPLAINT', 'TECH', 'MONEY', 'ADMIN'] }, dueAt: { lt: new Date() } } as never }) }
    if (k === 'C_MINE') out[k] = { value: await prisma.complaint.count({ where: { ...open, assignedToId: user.id } as never }) }
    if (k === 'C_RESOLVED_WEEK') out[k] = { value: await prisma.complaint.count({ where: { ...where, resolvedAt: { gte: new Date(Date.now() - 7 * DAY) } } as never }) }
  }))
  return out
}

/** The person's numbers for a screen, in their order. */
export async function screenNumbers(user: User, screen: Screen, campusId?: string | null): Promise<NumberValue[]> {
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true } }) as { jobTitleId: string | null } | null
  const setting = cleanSetting(await getSetting('screens.numbers', { titles: {} }))
  const keys = pickNumbers(screen, { role: user.role, jobTitleId: me?.jobTitleId ?? null }, setting, allowedFor(user.role))
  if (!keys.length) return []
  return cached(`screen-numbers:${user.id}:${screen}:${campusId ?? ''}:${keys.join(',')}`, 2 * 60_000, async () => {
    const places = await requestPlaces(user, campusId)
    const vals = screen === 'students' ? await studentNumbers(keys, user, places, campusId ?? null)
      : screen === 'groups' ? await groupNumbers(keys, places)
      : screen === 'collection' ? await collectionNumbers(keys, places)
      : screen === 'attendance' ? await attendanceNumbers(keys, user, places)
      : screen === 'invoices' ? await invoiceNumbers(keys, places)
      : screen === 'waiting' ? await waitingNumbers(keys, places)
      : screen === 'crm' ? await crmNumbers(keys, user)
      : screen === 'complaints' ? await complaintNumbers(keys, user, places)
      : await taskNumbers(keys, user)
    return keys.map((k) => {
      const d = NUMBERS[screen].find((n) => n.key === k)!
      return { key: k, en: d.en, ar: d.ar, value: 0, ...vals[k] }
    })
  })
}
