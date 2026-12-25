/**
 * a03 month close — close / reopen a month (company or one branch), the checklist of things still waiting, the
 * automatic close (daily job), the list of months for the screen and "your work today". The guard that refuses
 * writes is lib/month-close/guard.ts; pure rules lib/month-close/rules.ts. Server-only.
 *
 * Who: month_close:create closes (Admin / Accountant by default), month_close:approve reopens (Super Admin).
 * A company-wide close needs every place; a branch close needs that branch.
 */

import { PENDING_PROOF } from '@/lib/fees/pending-proof'
import { staffNames } from '@/lib/contacts/contact-log'
import { Prisma } from '@prisma/client'
import { withNamedLock } from '@/lib/db/named-lock'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { allowsCampus, loadPlaces } from '@/lib/places/server'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { forgetLocks } from './guard'
import { monthReport, type MonthReport, hidePay } from './report'
import {
  ALL_SCOPE, addMonths, autoLockDue, canLockYm, cleanSettings, currentYm, DEFAULT_MONTH_CLOSE_SETTINGS, monthName, monthRange,
  pendingTotal, YM, ymOf, type MonthCloseSettings, type Pending,
} from './rules'

type Who = { id: string; role: string }
export class MonthCloseError extends Error { constructor(message: string, readonly status = 400) { super(message) } }

const KEY = 'monthClose.settings'
export const getMonthCloseSettings = () => getSetting<MonthCloseSettings>(KEY, DEFAULT_MONTH_CLOSE_SETTINGS)
export async function saveMonthCloseSettings(v: Partial<MonthCloseSettings>, userId: string) {
  const next = cleanSettings(v, await getMonthCloseSettings())
  await setSetting(KEY, next, userId)
  return next
}

const scopeKeyOf = (campusId: string | null) => campusId ?? ALL_SCOPE

/** May this person act on this scope? (company = every place) */
async function ownsScope(user: Who, campusId: string | null) {
  const p = await loadPlaces(user)
  return campusId ? allowsCampus(p, campusId) : p.all
}

export const canReadMonthClose = (role: string) => checkPermission(role, 'month_close', 'read') || checkPermission(role, 'financial_reports', 'read')

// ── checklist ────────────────────────────────────────────────────────────────

/** Things dated in the month that still wait for someone (closing would freeze them as they are). */
export async function pendingFor(ym: string, campusId: string | null): Promise<Pending> {
  const { from, to } = monthRange(ym)
  const inMonth = { gte: from, lt: to }
  const students = campusId ? { studentId: { in: (await prisma.student.findMany({ where: { campusId }, select: { id: true } })).map((s) => s.id).concat('__none__') } } : {}
  const invoicePlace = campusId ? { OR: [{ classSection: { campusId } }, { classSectionId: null, student: { campusId } }] } : {}
  const accIds = campusId ? (await prisma.moneyAccount.findMany({ where: { campusId }, select: { id: true } })).map((a) => a.id).concat('__none__') : null
  const [proofs, refunds, topUps, withdrawals, expenses, transfers, counts, slips, notPlaced] = await Promise.all([
    prisma.feeInvoice.count({ where: { ...PENDING_PROOF, proofUploadedAt: inMonth, ...invoicePlace } }),
    prisma.refund.count({ where: { status: 'PENDING', createdAt: inMonth, ...students } }),
    prisma.walletTopUp.count({ where: { status: 'PENDING', createdAt: inMonth, ...students } }),
    prisma.walletWithdrawal.count({ where: { status: 'PENDING', createdAt: inMonth, ...students } }),
    prisma.expense.count({ where: { isDeleted: false, isApproved: false, date: inMonth, ...(campusId ? { campusId } : {}) } }),
    prisma.moneyTransfer.count({ where: { status: 'PENDING', date: inMonth, ...(accIds ? { OR: [{ fromAccountId: { in: accIds } }, { toAccountId: { in: accIds } }] } : {}) } }),
    prisma.cashCount.count({ where: { status: 'PENDING', date: inMonth, ...(accIds ? { accountId: { in: accIds } } : {}) } }),
    campusId ? Promise.resolve(0) : prisma.salarySlip.count({ where: { isDeleted: false, approvalStatus: 'PENDING', status: { not: 'CANCELLED' }, salaryPeriodStart: inMonth } }),
    prisma.moneyMovement.count({ where: { accountId: null, date: inMonth, ...(campusId ? { campusId } : {}) } }),
  ])
  const out: Pending = { proofs, refunds, topUps, withdrawals, expenses, transfers, counts, slips, notPlaced }
  for (const k of Object.keys(out) as (keyof Pending)[]) if (!out[k]) delete out[k]
  return out
}

// ── the company waits for its branches (NB16, owner 13/12) ───────────────────

export interface BranchState { id: string; name: string; status: 'LOCKED' | 'OPEN' | 'NONE' }

/** Branches that had money in this month (a payment, invoice, expense or approved refund) with their own close. */
export async function branchesOf(ym: string): Promise<BranchState[]> {
  const { from, to } = monthRange(ym)
  const at = { gte: from, lt: to }
  const place = (id: string) => ({ OR: [{ classSection: { campusId: id } }, { classSectionId: null, student: { campusId: id } }] })
  const [refunded, campuses, locks] = await Promise.all([
    prisma.refund.findMany({ where: { status: 'APPROVED', approvedAt: at }, select: { invoiceId: true } }),
    prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.monthLock.findMany({ where: { ym }, select: { scopeKey: true, status: true } }),
  ])
  const out = await Promise.all(campuses.map(async (c): Promise<BranchState | null> => {
    const status = (locks.find((l) => l.scopeKey === c.id)?.status ?? 'NONE') as BranchState['status']
    const found = await Promise.all([
      prisma.feeInvoice.findFirst({ where: { createdAt: at, ...place(c.id) }, select: { id: true } }),
      prisma.feePayment.findFirst({ where: { paymentDate: at, invoice: place(c.id) }, select: { id: true } }),
      prisma.expense.findFirst({ where: { isDeleted: false, date: at, campusId: c.id }, select: { id: true } }),
      refunded.length ? prisma.feeInvoice.findFirst({ where: { id: { in: refunded.map((r) => r.invoiceId) }, ...place(c.id) }, select: { id: true } }) : null,
    ])
    return status !== 'NONE' || found.some(Boolean) ? { ...c, status } : null
  }))
  return out.filter((x): x is BranchState => !!x)
}

// ── close / reopen ───────────────────────────────────────────────────────────

async function tellFinance(campusId: string | null, title: string, message: string, titleAr: string, messageAr: string, relatedId: string) {
  try {
    const ids = await usersWithPermission('month_close', 'read', campusId)
    await notifyUsers(ids, 'MONTH_CLOSE', { title, message, titleAr, messageAr, relatedId })
  } catch (err) { console.error('[MONTH_CLOSE_NOTIFY]', err) }
}

/** Closing and reopening one month go one after the other. */
const oneMonth = <T>(ym: string, fn: () => Promise<T>) => withNamedLock(`tn-month:${ym}`, fn, () => { throw new MonthCloseError('This month is being closed or opened right now, try again · الشهر ده بيتقفل أو بيتفتح دلوقتي، جرّب تاني', 409) })

export const lockMonth = (user: Who | null, ym: string, campusId: string | null, opts: { auto?: boolean } = {}) => oneMonth(ym, () => lockMonthOnce(user, ym, campusId, opts))
async function lockMonthOnce(user: Who | null, ym: string, campusId: string | null, opts: { auto?: boolean }) {
  if (!YM.test(ym)) throw new MonthCloseError('Month must be YYYY-MM · الشهر لازم يبقى YYYY-MM')
  if (!canLockYm(ym)) throw new MonthCloseError('Only a month that is over can be closed · ينفع تقفل شهر خلص بس')
  if (user) {
    if (!checkPermission(user.role, 'month_close', 'create')) throw new MonthCloseError('You may not close months · مش من صلاحيتك تقفل الشهر', 403)
    if (!(await ownsScope(user, campusId))) throw new MonthCloseError(campusId ? 'This branch is not yours · الفرع ده مش بتاعك' : 'Closing the whole company needs access to every branch · قفل الشركة كلها محتاج صلاحية على كل الفروع', 403)
  }
  if (campusId && !(await prisma.campus.findUnique({ where: { id: campusId }, select: { id: true } }))) throw new MonthCloseError('Branch not found', 404)
  const scopeKey = scopeKeyOf(campusId)
  const existing = await prisma.monthLock.findUnique({ where: { ym_scopeKey: { ym, scopeKey } } })
  if (existing?.status === 'LOCKED') throw new MonthCloseError('This month is already closed · الشهر ده مقفول بالفعل', 409)
  if (!campusId) {
    const open = (await branchesOf(ym)).filter((b) => b.status !== 'LOCKED').map((b) => b.name)
    if (open.length) throw new MonthCloseError(`Close every branch first. Still open: ${open.join(', ')} · اقفل كل الفروع الأول. لسه مفتوح: ${open.join('، ')}`, 409)
  }

  const data = { status: 'LOCKED', auto: !!opts.auto, lockedAt: new Date(), lockedById: user?.id ?? null, reopenedAt: null, reopenedById: null, reopenReason: null, campusId }
  // night 25/12: closed FIRST (a save running now is waited for, lib/month-close/guard.ts), then the report is made: made before,
  // it missed what was saved while it was being counted
  const row = existing
    ? await prisma.monthLock.update({ where: { id: existing.id }, data: { ...data, snapshot: Prisma.DbNull } })
    : await prisma.monthLock.create({ data: { ym, scopeKey, ...data } })
  forgetLocks()
  try {
    await prisma.monthLock.update({ where: { id: row.id }, data: { snapshot: (await monthReport(ym, campusId)) as unknown as Prisma.InputJsonValue } })
  } catch (e) {
    // no report = not closed: as it was before
    await (existing ? prisma.monthLock.update({ where: { id: row.id }, data: { status: existing.status, auto: existing.auto, lockedAt: existing.lockedAt, lockedById: existing.lockedById, reopenedAt: existing.reopenedAt, reopenedById: existing.reopenedById, reopenReason: existing.reopenReason, snapshot: existing.snapshot ?? Prisma.DbNull } }) : prisma.monthLock.delete({ where: { id: row.id } }))
    forgetLocks()
    throw e
  }
  await prisma.monthLockEvent.create({ data: { ym, scopeKey, action: opts.auto ? 'AUTO_LOCK' : 'LOCK', byId: user?.id ?? null } })
  const place = campusId ? (await prisma.campus.findUnique({ where: { id: campusId }, select: { name: true } }))?.name ?? '' : ''
  await tellFinance(campusId,
    `${monthName(ym, 'en')} closed${place ? ` — ${place}` : ''}`, opts.auto ? 'Closed automatically. Its monthly report is saved.' : 'Its monthly report is saved.',
    `اتقفل شهر ${monthName(ym, 'ar')}${place ? ` — ${place}` : ''}`, opts.auto ? 'اتقفل تلقائياً، والتقرير الشهري بتاعه اتحفظ.' : 'التقرير الشهري بتاعه اتحفظ.', row.id)
  return row
}

export const reopenMonth = (user: Who, ym: string, campusId: string | null, reason: string) => oneMonth(ym, () => reopenMonthOnce(user, ym, campusId, reason))
async function reopenMonthOnce(user: Who, ym: string, campusId: string | null, reason: string) {
  if (!checkPermission(user.role, 'month_close', 'approve')) throw new MonthCloseError('Only a Super Admin can reopen a month · الـ Super Admin بس يقدر يفتح الشهر', 403)
  if (!reason || reason.trim().length < 5) throw new MonthCloseError('Write why the month is reopened · اكتب سبب فتح الشهر')
  if (!(await ownsScope(user, campusId))) throw new MonthCloseError('This branch is not yours · الفرع ده مش بتاعك', 403)
  const scopeKey = scopeKeyOf(campusId)
  // a company close covers every branch: opening a branch alone would change nothing
  if (campusId && (await prisma.monthLock.findUnique({ where: { ym_scopeKey: { ym, scopeKey: ALL_SCOPE } }, select: { status: true } }))?.status === 'LOCKED') {
    throw new MonthCloseError('The whole company is closed for this month: reopen the company first, then the branch · الشركة كلها مقفولة في الشهر ده: افتح الشركة الأول وبعدها الفرع', 409)
  }
  const row = await prisma.monthLock.findUnique({ where: { ym_scopeKey: { ym, scopeKey } } })
  if (!row || row.status !== 'LOCKED') throw new MonthCloseError('This month is not closed · الشهر ده مش مقفول', 409)
  const out = await prisma.monthLock.update({ where: { id: row.id }, data: { status: 'OPEN', reopenedAt: new Date(), reopenedById: user.id, reopenReason: reason.trim() } })
  await prisma.monthLockEvent.create({ data: { ym, scopeKey, action: 'REOPEN', reason: reason.trim(), byId: user.id } })
  forgetLocks()
  await tellFinance(campusId, `${monthName(ym, 'en')} reopened`, reason.trim(), `اتفتح شهر ${monthName(ym, 'ar')} تاني`, reason.trim(), row.id)
  return out
}

/** Daily job: on the set day, when nothing is waiting: every branch, then the company. A branch reopened on purpose stops it. */
export async function autoCloseLastMonth(now: Date = new Date()): Promise<{ closed: string | null; pending: number }> {
  const settings = await getMonthCloseSettings()
  if (!settings.autoLock) return { closed: null, pending: 0 }
  const ym = addMonths(currentYm(now), -1)
  const row = await prisma.monthLock.findUnique({ where: { ym_scopeKey: { ym, scopeKey: ALL_SCOPE } }, select: { status: true } })
  if (row) return { closed: null, pending: 0 }
  const pending = await pendingFor(ym, null)
  if (!autoLockDue({ settings, now, lastMonthRow: row, pending })) return { closed: null, pending: pendingTotal(pending) }
  const branches = await branchesOf(ym)
  if (branches.some((b) => b.status === 'OPEN')) return { closed: null, pending: 0 }
  for (const b of branches) if (b.status === 'NONE') await lockMonth(null, ym, b.id, { auto: true })
  await lockMonth(null, ym, null, { auto: true })
  return { closed: ym, pending: 0 }
}

// ── screen data ──────────────────────────────────────────────────────────────

export interface MonthRow {
  ym: string
  scopeKey: string
  campusId: string | null
  placeName: string
  status: 'LOCKED' | 'OPEN' | 'NONE'
  /** closed for this branch because the whole company is closed */
  byCompany: boolean
  auto: boolean
  lockedAt: string | null
  lockedBy: string | null
  reopenedAt: string | null
  reopenReason: string | null
}

/** The Cairo month (YYYY-MM) of the first payment, invoice or expense; null = nothing yet. */
async function firstActivityYm(): Promise<string | null> {
  const [pay, inv, exp] = await Promise.all([
    prisma.feePayment.findFirst({ orderBy: { paymentDate: 'asc' }, select: { paymentDate: true } }),
    prisma.feeInvoice.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.expense.findFirst({ orderBy: { date: 'asc' }, select: { date: true } }),
  ])
  const dates = [pay?.paymentDate, inv?.createdAt, exp?.date].filter((d): d is Date => !!d)
  if (!dates.length) return null
  return ymOf(new Date(Math.min(...dates.map((x) => x.getTime()))))
}

/** The last N finished months × the scopes this person may see (company first, when they have every place). */
export async function listMonths(user: Who, months = 12): Promise<{ scopes: { campusId: string | null; name: string }[]; rows: MonthRow[] }> {
  const p = await loadPlaces(user)
  const campuses = await prisma.campus.findMany({ where: { isActive: true, ...(p.all ? {} : { id: { in: p.campusIds.length ? p.campusIds : ['__none__'] } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
  const scopes = [...(p.all ? [{ campusId: null, name: 'ALL' }] : []), ...campuses.map((c) => ({ campusId: c.id as string | null, name: c.name }))]
  const now = currentYm()
  const all = Array.from({ length: Math.min(36, Math.max(1, months)) }, (_, i) => addMonths(now, -(i + 1)))
  const locks = await prisma.monthLock.findMany({ where: { ym: { in: all } } })
  // owner K03 (18/11): months before the company's first money / invoice are not listed (they were all "open")
  const first = await firstActivityYm()
  const yms = all.filter((ym) => (first !== null && ym >= first) || locks.some((l) => l.ym === ym))
  const names = await staffNames(locks.map((l) => l.lockedById).filter((x): x is string => !!x))
  const rows: MonthRow[] = []
  for (const ym of yms) {
    const company = locks.find((l) => l.ym === ym && l.scopeKey === ALL_SCOPE)
    for (const s of scopes) {
      const key = scopeKeyOf(s.campusId)
      const own = locks.find((l) => l.ym === ym && l.scopeKey === key)
      const byCompany = !!s.campusId && company?.status === 'LOCKED'
      const l = byCompany && own?.status !== 'LOCKED' ? company! : own
      rows.push({
        ym, scopeKey: key, campusId: s.campusId, placeName: s.name,
        status: byCompany ? 'LOCKED' : (own?.status as 'LOCKED' | 'OPEN' | undefined) ?? 'NONE', byCompany,
        auto: !!l?.auto, lockedAt: l?.lockedAt?.toISOString() ?? null, lockedBy: l?.lockedById ? names.get(l.lockedById) ?? null : l ? 'TechNova (auto)' : null,
        reopenedAt: own?.reopenedAt?.toISOString() ?? null, reopenReason: own?.reopenReason ?? null,
      })
    }
  }
  return { scopes, rows }
}

export async function monthHistory(ym: string) {
  const events = await prisma.monthLockEvent.findMany({ where: { ym }, orderBy: { createdAt: 'desc' }, take: 50 })
  const names = await staffNames(events.map((e) => e.byId).filter((x): x is string => !!x))
  return events.map((e) => ({ ...e, by: e.byId ? names.get(e.byId) ?? null : null }))
}

/** The report: frozen copy when the month is closed for that scope (unless `live`), else computed now. */
export async function reportFor(user: Who, ym: string, campusId: string | null, live = false): Promise<{ report: MonthReport; frozen: boolean; lockedAt: string | null }> {
  if (!YM.test(ym)) throw new MonthCloseError('Month must be YYYY-MM · الشهر لازم يبقى YYYY-MM')
  if (!canReadMonthClose(user.role)) throw new MonthCloseError('Not allowed', 403)
  if (!(await ownsScope(user, campusId))) throw new MonthCloseError(campusId ? 'This branch is not yours · الفرع ده مش بتاعك' : 'The company report needs access to every branch · تقرير الشركة محتاج صلاحية على كل الفروع', 403)
  const out = await (async () => {
    if (!live) {
      const row = await prisma.monthLock.findUnique({ where: { ym_scopeKey: { ym, scopeKey: scopeKeyOf(campusId) } } })
      if (row?.status === 'LOCKED' && row.snapshot) return { report: row.snapshot as unknown as MonthReport, frozen: true, lockedAt: row.lockedAt.toISOString() }
    }
    return { report: await monthReport(ym, campusId), frozen: false, lockedAt: null }
  })()
  // hunt 8/12: salaries + profit only for people who may read salaries (a branch manager sees income, never profit)
  return checkPermission(user.role, 'salaries', 'read') ? out : { ...out, report: hidePay(out.report) }
}

/** "Your work today": 1 when last month is still open for this person's scope, from the reminder day on. */
export async function lastMonthOpenCount(user: Who, now: Date = new Date()): Promise<number> {
  if (!checkPermission(user.role, 'month_close', 'create')) return 0
  const s = await getMonthCloseSettings()
  const day = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric' }).format(now))
  if (day < s.remindDay) return 0
  const ym = addMonths(currentYm(now), -1)
  const p = await loadPlaces(user)
  const locks = await prisma.monthLock.findMany({ where: { ym, status: 'LOCKED' }, select: { scopeKey: true } })
  if (locks.some((l) => l.scopeKey === ALL_SCOPE)) return 0
  if (p.all) return 1
  return p.campusIds.some((c) => !locks.some((l) => l.scopeKey === c)) ? 1 : 0
}
