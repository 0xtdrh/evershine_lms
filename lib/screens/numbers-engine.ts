/**
 * Screens batch 1 (S320 / S366 / S372): the key numbers above a list, worked out on the server for the person's places
 * (header place picker narrows them). Cached 2 min per person + screen + place so the numbers show at once (S372); the
 * «may leave» count reuses the churn engine and is cached 10 min (it is heavy).
 * Same sums as the home page (lib/insights) and today tasks (lib/today/server.ts) so a number is the same everywhere.
 */
import { feeStatusWhere } from '@/lib/students/money-summary'
import { overdueInvoiceWhere } from '@/lib/fees/overdue'
import { PENDING_PROOF } from '@/lib/fees/pending-proof'
import { prisma } from '@/lib/prisma'
import { cached } from '@/lib/cache/ttl'
import { checkPermission } from '@/lib/rbac'
import { cairoToday, cairoMidnight, cairoMonthStart } from '@/lib/dates/cairo'
import { getSetting } from '@/lib/settings/app-settings'
import { requestPlaces, studentWhere, groupWhere, invoiceWhere, type Places } from '@/lib/places/server'
import { campusWhere } from '@/lib/places/rules'
import { NUMBERS, changePct, changeByCount, cleanSetting, pickNumbers, type Need, type Screen } from './numbers'

type User = { id: string; role: string }
export interface NumberValue { key: string; en: string; ar: string; value: number; money?: boolean; change?: number | null; changeBy?: number | null; ids?: string[] }

const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY']
const DAY = 86_400_000
const num = (v: unknown) => Number(v ?? 0) || 0

/** Cairo month / day starts as UTC instants (summer time included, owner 6/12) */
function periods() {
  const today = cairoToday()
  const dayStart = cairoMidnight(today)
  const [y, m] = today.split('-').map(Number)
  const monthStart = cairoMonthStart(today.slice(0, 7))
  const prevYm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  const prevMonthStart = cairoMonthStart(prevYm)
  // «the same days of last month»: last month's start + as long as this month has run (never past this month's start)
  const prevSameEnd = new Date(Math.min(prevMonthStart.getTime() + (Date.now() - monthStart.getTime()), monthStart.getTime()))
  return { today, dayStart, monthStart, prevMonthStart, prevSameEnd }
}

export function allowedFor(role: string) {
  return (need: Need) => need === 'none'
    || (need === 'money' && checkPermission(role as never, 'fees', 'read'))
    || (need === 'risk' && OFFICE.includes(role) && checkPermission(role as never, 'students', 'read'))
}

/** S363: this month so far against the same days of last month */
async function monthPair(p: ReturnType<typeof periods>, count: (from: Date, to?: Date) => Promise<number>) {
  const [now, before] = await Promise.all([count(p.monthStart), count(p.prevMonthStart, p.prevSameEnd)])
  return { value: now, change: changePct(now, before), changeBy: changeByCount(now, before) }
}
/** S363: the last 7 days against the 7 days before */
async function weekPair(count: (from: Date, to?: Date) => Promise<number>) {
  const since = new Date(Date.now() - 7 * DAY), before = new Date(Date.now() - 14 * DAY)
  const [now, prev] = await Promise.all([count(since), count(before, since)])
  return { value: now, change: changePct(now, prev), changeBy: changeByCount(now, prev) }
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
      out[k] = { value: now, change: changePct(now, before), changeBy: changeByCount(now, before) }
    }
    if (k === 'OVERDUE') out[k] = { value: await prisma.student.count({ where: { AND: [base, feeStatusWhere('OVERDUE', p.today)] } as never }) }
    if (k === 'PARTIAL') out[k] = { value: await prisma.student.count({ where: { AND: [base, feeStatusWhere('PARTIALLY_PAID', p.today)] } as never }) }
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
    if (k === 'OVERDUE_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { ...overdueInvoiceWhere(p.today), ...invoiceWhere(places) } as never }) }
    if (k === 'PROOFS') out[k] = { value: await prisma.feeInvoice.count({ where: { ...PENDING_PROOF, ...invoiceWhere(places) } as never }) }
  }))
  return out
}

async function taskNumbers(keys: string[], user: User) {
  const today = cairoToday()
  const open = { status: { not: 'DONE' } }
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'MINE_TODAY') out[k] = { value: await prisma.workTask.count({ where: { assigneeId: user.id, ...open, dueDate: { lte: today } } }) }
    // final test 12/12 (WK01): same «late» as the task list — the date passed OR the automatic deadline (hours) passed
    if (k === 'LATE') out[k] = { value: await prisma.workTask.count({ where: { assigneeId: user.id, ...open, AND: [{ OR: [{ dueDate: { lt: today } }, { deadlineAt: { lt: new Date() } }] }, { OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: today } }] }] } }) }
    if (k === 'GIVEN_OPEN') out[k] = { value: await prisma.workTask.count({ where: { createdById: user.id, assigneeId: { not: user.id }, ...open } }) }
    if (k === 'DONE_WEEK') {
      const since = new Date(Date.now() - 7 * DAY), before = new Date(Date.now() - 14 * DAY)
      const [now, prev] = await Promise.all([
        prisma.workTask.count({ where: { assigneeId: user.id, status: 'DONE', doneAt: { gte: since } } }),
        prisma.workTask.count({ where: { assigneeId: user.id, status: 'DONE', doneAt: { gte: before, lt: since } } }),
      ])
      out[k] = { value: now, change: changePct(now, prev), changeBy: changeByCount(now, prev) }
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
    // the calendar's rule: running groups + groups finished in the last week (a session held today in a group that moved
    // to its next month today still counts)
    const since = new Date(`${addDaysIso(today, -7)}T00:00:00Z`)
    ids = (await prisma.classSection.findMany({ where: { isActive: true, OR: [{ status: 'ACTIVE' }, { status: 'COMPLETED', completedAt: { gte: since } }], ...groupWhere(places) } as never, select: { id: true }, take: 3000 })).map((g) => g.id)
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
    if (k === 'OVERDUE_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { ...overdueInvoiceWhere(p.today), ...w } as never }) }
    if (k === 'UNPAID') out[k] = { value: await prisma.feeInvoice.count({ where: { status: 'ISSUED', ...w } as never }) }
    if (k === 'PARTIAL_INV') out[k] = { value: await prisma.feeInvoice.count({ where: { status: 'PARTIALLY_PAID', ...w } as never }) }
    if (k === 'PROOFS') out[k] = { value: await prisma.feeInvoice.count({ where: { ...PENDING_PROOF, ...w } as never }) }
  }))
  return out
}

async function waitingNumbers(keys: string[], places: Places) {
  const { waitingCount } = await import('@/lib/waiting/count')
  const base = campusWhere(places)
  const out: Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>> = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'WAITING') out[k] = { value: await waitingCount(base) }
    if (k === 'WAIT_LONG') out[k] = { value: await waitingCount({ ...base, createdAt: { lt: new Date(Date.now() - 14 * DAY) } }) }
    if (k === 'FOR_GROUP') out[k] = { value: await waitingCount({ ...base, classSectionId: { not: null } }) }
    if (k === 'NEW_WEEK') out[k] = await weekPair((from, to) => waitingCount({ ...base, createdAt: { gte: from, ...(to ? { lt: to } : {}) } }))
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
    if (k === 'C_RESOLVED_WEEK') out[k] = await weekPair((from, to) => prisma.complaint.count({ where: { ...where, resolvedAt: { gte: from, ...(to ? { lt: to } : {}) } } as never }))
  }))
  return out
}

// ── 3-ج (owner 5/12): renewals, wallet, refunds, expenses, treasury, staff, leaves, announcements, session reports, results ──
type Out = Record<string, Omit<NumberValue, 'key' | 'en' | 'ar'>>
const inIds = (ids: string[] | null) => (ids ? { in: ids.length ? ids : ['__none__'] } : undefined)
const sumOf = (r: { _sum: { amount: unknown } }) => Math.round(num(r._sum.amount) * 100) / 100

async function studentScope(places: Places) {
  if (places.all) return {}
  const { visibleStudentIds } = await import('@/lib/places/server')
  return { studentId: inIds(await visibleStudentIds(places)) }
}

async function renewalNumbers(keys: string[], places: Places) {
  // the running groups of the person's places (the same list the renewals screen shows)
  const groups = (await prisma.classSection.findMany({ where: { isActive: true, status: 'ACTIVE', ...groupWhere(places) } as never, select: { id: true }, take: 5000 })).map((g) => g.id)
  const out: Out = {}
  const map: Record<string, string> = { RN_WAITING: 'PENDING', RN_YES: 'YES', RN_NO: 'NO' }
  await Promise.all(keys.map(async (k) => { out[k] = { value: await prisma.renewalRequest.count({ where: { status: map[k], classSectionId: inIds(groups) } as never }) } }))
  return out
}

async function walletNumbers(keys: string[], places: Places) {
  const p = periods()
  const sc = await studentScope(places)
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'W_PREPAID') {
      const { prepaidTotal } = await import('@/lib/wallet/engine')
      out[k] = { value: await prepaidTotal(null, (sc as { studentId?: { in: string[] } }).studentId?.in ?? null), money: true }
    }
    if (k === 'W_TOPUPS') out[k] = { value: await prisma.walletTopUp.count({ where: { status: 'PENDING', ...sc } as never }) }
    if (k === 'W_WITHDRAW') out[k] = { value: await prisma.walletWithdrawal.count({ where: { status: 'PENDING', ...sc } as never }) }
    // money put in by the family today (not the automatic top-up a normal payment makes)
    if (k === 'W_TODAY') out[k] = { value: sumOf(await prisma.walletTopUp.aggregate({ where: { status: 'APPROVED', source: { not: 'PAYMENT' }, approvedAt: { gte: p.dayStart }, ...sc } as never, _sum: { amount: true } }) as never), money: true }
  }))
  return out
}

async function refundNumbers(keys: string[], places: Places) {
  const p = periods()
  const sc = await studentScope(places)
  const month = { status: 'APPROVED', approvedAt: { gte: p.monthStart }, ...sc }
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'RF_PENDING') out[k] = { value: await prisma.refund.count({ where: { status: 'PENDING', ...sc } as never }) }
    if (k === 'RF_MONTH') {
      const [now, before] = await Promise.all([
        prisma.refund.aggregate({ where: month as never, _sum: { amount: true } }),
        prisma.refund.aggregate({ where: { status: 'APPROVED', approvedAt: { gte: p.prevMonthStart, lt: p.prevSameEnd }, ...sc } as never, _sum: { amount: true } }),
      ])
      out[k] = { value: sumOf(now as never), money: true, change: changePct(sumOf(now as never), sumOf(before as never)) }
    }
    if (k === 'RF_COUNT_MONTH') out[k] = await monthPair(p, (from, to) => prisma.refund.count({ where: { status: 'APPROVED', approvedAt: { gte: from, ...(to ? { lt: to } : {}) }, ...sc } as never }))
    if (k === 'RF_WALLET_MONTH') out[k] = { value: sumOf(await prisma.refund.aggregate({ where: { ...month, method: 'WALLET' } as never, _sum: { amount: true } }) as never), money: true }
  }))
  return out
}

async function expenseNumbers(keys: string[], places: Places) {
  const p = periods()
  const base = { isDeleted: false, isApproved: true, ...campusWhere(places) }
  const sum = async (from: Date, to?: Date) => sumOf(await prisma.expense.aggregate({ where: { ...base, date: { gte: from, ...(to ? { lt: to } : {}) } } as never, _sum: { amount: true } }) as never)
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'EX_TODAY') out[k] = { value: await sum(p.dayStart), money: true }
    if (k === 'EX_MONTH') {
      const [now, before] = await Promise.all([sum(p.monthStart), sum(p.prevMonthStart, p.prevSameEnd)])
      out[k] = { value: now, money: true, change: changePct(now, before) }
    }
    if (k === 'EX_COUNT_MONTH') out[k] = await monthPair(p, (from, to) => prisma.expense.count({ where: { ...base, date: { gte: from, ...(to ? { lt: to } : {}) } } as never }))
    if (k === 'EX_LAST_MONTH') out[k] = { value: await sum(p.prevMonthStart, p.monthStart), money: true }
  }))
  return out
}

async function treasuryNumbers(keys: string[], user: User, places: Places) {
  const accounts = (await prisma.moneyAccount.findMany({ where: { kind: { not: 'PARTNER' }, ...(places.all ? {} : { campusId: inIds(places.campusIds) }) } as never, select: { id: true } })).map((a) => a.id)
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'TR_TOTAL') {
      const { accountsOverview } = await import('@/lib/treasury/engine')
      const o = await accountsOverview(user as never)
      out[k] = { value: Math.round(o.accounts.filter((a) => a.kind !== 'PARTNER').reduce((n, a) => n + a.balance, 0) * 100) / 100, money: true }
    }
    if (k === 'TR_TRANSFERS') out[k] = { value: await prisma.moneyTransfer.count({ where: { status: 'PENDING', fromAccountId: inIds(accounts) } as never }) }
    if (k === 'TR_COUNTS') out[k] = { value: await prisma.cashCount.count({ where: { status: 'PENDING', accountId: inIds(accounts) } as never }) }
    if (k === 'TR_NOT_PLACED') out[k] = { value: await prisma.moneyMovement.count({ where: { accountId: null, ...(places.all ? {} : { campusId: inIds(places.campusIds) }) } as never }) }
  }))
  return out
}

// partner people have their own screen and are not in the staff list, so they are not counted here either
const PORTAL_ROLES = ['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER']
async function staffNumbers(keys: string[], user: User) {
  const p = periods()
  const { visibleUserIds } = await import('@/lib/places/server')
  const ids = await visibleUserIds(user as never)
  const base = { role: { notIn: PORTAL_ROLES }, ...(ids ? { id: inIds(ids) } : {}) }
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'ST_ALL') out[k] = { value: await prisma.user.count({ where: { ...base, isActive: true } as never }) }
    if (k === 'ST_TEACHERS') out[k] = { value: await prisma.user.count({ where: { ...base, isActive: true, role: 'TEACHER' } as never }) }
    if (k === 'ST_NEW_MONTH') out[k] = await monthPair(p, (from, to) => prisma.user.count({ where: { ...base, createdAt: { gte: from, ...(to ? { lt: to } : {}) } } as never }))
    if (k === 'ST_STOPPED') out[k] = { value: await prisma.user.count({ where: { ...base, isActive: false } as never }) }
  }))
  return out
}

/** S1126: partners — a person who does not see every place counts only partners with a place of theirs. */
async function partnerNumbers(keys: string[], user: User, places: Places) {
  const placeOk = places.all ? {} : { places: { some: { id: inIds(places.campusIds) } } }
  const pIds = places.all ? null : (await prisma.partner.findMany({ where: placeOk as never, select: { id: true } })).map((x) => x.id)
  const byP = pIds ? { partnerId: { in: pIds.length ? pIds : ['__none__'] } } : {}
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'PT_ACTIVE') out[k] = { value: await prisma.partner.count({ where: { isActive: true, ...placeOk } as never }) }
    if (k === 'PT_KIDS') out[k] = { value: await prisma.studentEnrollment.count({ where: { status: 'ACTIVE', classSection: { status: 'ACTIVE', campus: { kind: 'PARTNER', ...(places.all ? {} : { id: inIds(places.campusIds) }) } } } as never }) }
    if (k === 'PT_DRAFTS') out[k] = { value: await prisma.partnerStatement.count({ where: { status: 'DRAFT', ...byP } }) }
    if (k === 'PT_REQUESTS') out[k] = { value: await prisma.partnerRequest.count({ where: { status: 'OPEN', side: 'PARTNER', ...byP } }) }
    // partner money also needs partner_finance (fees:read alone is not enough)
    if (k === 'PT_OWED' && checkPermission(user.role as never, 'partner_finance' as never, 'read' as never)) {
      const rows = await (await import('@/lib/partners/statement-engine')).openBalances()
      out[k] = { value: Math.round(rows.filter((r) => !pIds || pIds.includes(r.partnerId)).reduce((s, r) => s + (r.rest > 0 ? r.rest : 0), 0)), money: true }
    }
  }))
  return out
}

async function leaveNumbers(keys: string[], user: User) {
  const { visibleUserIds } = await import('@/lib/places/server')
  const seen = await visibleUserIds(user as never)
  const mine = seen ? { applicantId: { in: seen } } : {}
  const p = periods()
  const day = new Date(`${p.today}T12:00:00Z`)
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'LV_PENDING') out[k] = { value: await prisma.leaveRequest.count({ where: { ...mine, status: 'PENDING' } }) }
    if (k === 'LV_TODAY') out[k] = { value: await prisma.leaveRequest.count({ where: { ...mine, status: 'APPROVED', startDate: { lte: day }, endDate: { gte: new Date(`${p.today}T00:00:00Z`) } } }) }
    if (k === 'LV_MONTH') out[k] = { value: await prisma.leaveRequest.count({ where: { ...mine, status: 'APPROVED', startDate: { gte: p.monthStart } } }) }
  }))
  return out
}

async function announcementNumbers(keys: string[], user: User, places: Places) {
  const p = periods()
  // an instructor counts only what they sent; office roles count their places
  const where = user.role === 'TEACHER' ? { createdBy: user.id } : places.all ? {} : { OR: [{ campusId: null }, { campusId: inIds(places.campusIds) }] }
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'AN_PENDING') out[k] = { value: await prisma.announcement.count({ where: { status: 'PENDING', isActive: true, ...where } as never }) }
    if (k === 'AN_MONTH') out[k] = await monthPair(p, (from, to) => prisma.announcement.count({ where: { status: 'PUBLISHED', isActive: true, publishedAt: { gte: from, ...(to ? { lt: to } : {}) }, ...where } as never }))
    // people who still have to press «I read it» on what I sent
    if (k === 'AN_ACK_WAIT') out[k] = { value: await prisma.announcementRecipient.count({ where: { ackAt: null, announcement: { requireAck: true, isActive: true, status: 'PUBLISHED', createdBy: user.id } } as never }) }
  }))
  return out
}

async function teacherGroupIds(user: User, places: Places) {
  if (user.role === 'TEACHER') {
    const { getTeacherByUserId, getTeacherClassSectionIds } = await import('@/lib/academic/teacher-scope')
    const t = await getTeacherByUserId(user.id)
    return t ? await getTeacherClassSectionIds(t.id) : []
  }
  if (places.all) return null
  return (await prisma.classSection.findMany({ where: groupWhere(places) as never, select: { id: true }, take: 10000 })).map((g) => g.id)
}

async function sessionReportNumbers(keys: string[], user: User, places: Places) {
  const p = periods()
  const g = await teacherGroupIds(user, places)
  const sc = g ? { classSectionId: inIds(g) } : {}
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'SR_DRAFT') out[k] = { value: await prisma.sessionReport.count({ where: { status: 'DRAFT', ...sc } as never }) }
    if (k === 'SR_TODAY') out[k] = { value: await prisma.sessionReport.count({ where: { createdAt: { gte: p.dayStart }, ...sc } as never }) }
    if (k === 'SR_SENT_WEEK') out[k] = await weekPair((from, to) => prisma.sessionReport.count({ where: { status: 'SENT', sentAt: { gte: from, ...(to ? { lt: to } : {}) }, ...sc } as never }))
  }))
  return out
}

async function levelResultNumbers(keys: string[], user: User, places: Places) {
  const p = periods()
  const g = await teacherGroupIds(user, places)
  const sc = { computedAt: { gte: p.monthStart }, ...(g ? { studentEnrollment: { classSectionId: inIds(g) } } : {}) }
  const out: Out = {}
  await Promise.all(keys.map(async (k) => {
    if (k === 'LR_MONTH') out[k] = { value: await prisma.studentLevelResult.count({ where: sc as never }) }
    if (k === 'LR_PASSED') out[k] = { value: await prisma.studentLevelResult.count({ where: { ...sc, passed: true } as never }) }
    if (k === 'LR_FAILED') out[k] = { value: await prisma.studentLevelResult.count({ where: { ...sc, passed: false } as never }) }
    if (k === 'LR_NO_NOTE') out[k] = { value: await prisma.studentLevelResult.count({ where: { ...sc, OR: [{ instructorFeedback: null }, { instructorFeedback: '' }] } as never }) }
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
      : screen === 'renewals' ? await renewalNumbers(keys, places)
      : screen === 'wallet' ? await walletNumbers(keys, places)
      : screen === 'refunds' ? await refundNumbers(keys, places)
      : screen === 'expenses' ? await expenseNumbers(keys, places)
      : screen === 'treasury' ? await treasuryNumbers(keys, user, places)
      : screen === 'staff' ? await staffNumbers(keys, user)
      : screen === 'leaves' ? await leaveNumbers(keys, user)
      : screen === 'partners' ? await partnerNumbers(keys, user, places)
      : screen === 'announcements' ? await announcementNumbers(keys, user, places)
      : screen === 'sessionReports' ? await sessionReportNumbers(keys, user, places)
      : screen === 'levelResults' ? await levelResultNumbers(keys, user, places)
      : await taskNumbers(keys, user)
    return keys.map((k) => {
      const d = NUMBERS[screen].find((n) => n.key === k)!
      return { key: k, en: d.en, ar: d.ar, value: 0, ...vals[k] }
    })
  })
}
