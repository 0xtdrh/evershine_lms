/**
 * FIN-1 money accounts — accounts + balances, payment-method routes, movements, transfers (two people), end-of-day
 * cash counts (difference approved by a manager, small ones automatically), editable expense categories.
 * Places: a branch person sees the accounts of their branches; company accounts (no branch) only people with every place.
 * Permissions: treasury read / create (transfer, count) / approve / update (accounts, routes). Server-only.
 */

import { decisionGate } from '@/lib/approvals/engine'
import { movementNote } from './salary-note'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces } from '@/lib/places/server'
import { takeNumber } from '@/lib/ids/counter'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { TreasuryError } from './errors'
import { syncMovements } from './sync'
import { countOutcome, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_TREASURY_SETTINGS, openingStart, type TreasurySettings } from './rules'

type Who = { id: string; role: string }
export { TreasuryError }

const KEY = 'treasury.settings'
export const getTreasurySettings = () => getSetting<TreasurySettings>(KEY, DEFAULT_TREASURY_SETTINGS)
export async function saveTreasurySettings(v: Partial<TreasurySettings>, userId: string) {
  const next = { ...(await getTreasurySettings()), ...v }
  next.closeAfterHour = Math.min(23, Math.max(0, Math.round(next.closeAfterHour)))
  next.tolerance = Math.max(0, Number(next.tolerance) || 0)
  next.expenseApprovalFrom = Math.max(0, Number(next.expenseApprovalFrom) || 0)
  next.expenseApprovalOn = next.expenseApprovalOn !== false
  next.expenseWeeklyFrom = Math.max(0, Number(next.expenseWeeklyFrom) || 0)
  next.cashRefundFrom = Math.max(0, Number(next.cashRefundFrom) || 0)
  await setSetting(KEY, next, userId)
  return next
}

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => Number(v ?? 0)

/** Ids of the accounts this person may see (null = all). */
export async function visibleAccountWhere(user: Who) {
  const places = await loadPlaces(user)
  return places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }
}

export async function assertAccount(user: Who, id: string) {
  const acc = await prisma.moneyAccount.findFirst({ where: { id, ...(await visibleAccountWhere(user)) } })
  if (!acc) throw new TreasuryError('Account not found in your places')
  return acc
}

/** Balance of each account (opening + in − out from the opening date) — one query for all. */
async function balances(ids: string[], openings: Map<string, Date>): Promise<Map<string, { in: number; out: number }>> {
  const out = new Map<string, { in: number; out: number }>()
  if (!ids.length) return out
  const rows = await prisma.moneyMovement.findMany({ where: { accountId: { in: ids } }, select: { accountId: true, direction: true, amount: true, date: true } })
  for (const m of rows) {
    if (!m.accountId) continue
    const from = openings.get(m.accountId)
    if (from && m.date < openingStart(from)) continue
    const b = out.get(m.accountId) ?? { in: 0, out: 0 }
    if (m.direction === 'IN') b.in += num(m.amount); else b.out += num(m.amount)
    out.set(m.accountId, b)
  }
  return out
}

export async function accountsOverview(user: Who) {
  await syncMovements(true) // money pages show the balance as it is now (the sync is a few cheap queries)
  const where = await visibleAccountWhere(user)
  const accounts = await prisma.moneyAccount.findMany({ where, orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }, { name: 'asc' }] })
  const sums = await balances(accounts.map((a) => a.id), new Map(accounts.map((a) => [a.id, a.openingDate])))
  const campuses = new Map((await prisma.campus.findMany({ where: { id: { in: accounts.map((a) => a.campusId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const today = new Date(`${cairoToday()}T00:00:00.000Z`)
  const counts = await prisma.cashCount.findMany({ where: { accountId: { in: accounts.map((a) => a.id) }, date: today }, select: { accountId: true, status: true } })
  const places = await loadPlaces(user)
  const unplaced = await prisma.moneyMovement.groupBy({
    by: ['direction'], where: { accountId: null, ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) }, _sum: { amount: true }, _count: { _all: true },
  })
  return {
    accounts: accounts.map((a) => {
      const s = sums.get(a.id) ?? { in: 0, out: 0 }
      return {
        id: a.id, name: a.name, kind: a.kind, campusId: a.campusId, campus: a.campusId ? campuses.get(a.campusId) ?? '' : null,
        openingBalance: num(a.openingBalance), openingDate: a.openingDate, isActive: a.isActive, notes: a.notes,
        in: r2(s.in), out: r2(s.out), balance: r2(num(a.openingBalance) + s.in - s.out),
        countedToday: counts.find((c) => c.accountId === a.id)?.status ?? null,
      }
    }),
    unplaced: {
      count: unplaced.reduce((n, u) => n + u._count._all, 0),
      in: r2(num(unplaced.find((u) => u.direction === 'IN')?._sum.amount)),
      out: r2(num(unplaced.find((u) => u.direction === 'OUT')?._sum.amount)),
    },
  }
}

export interface AccountInput { name: string; kind: string; campusId?: string | null; openingBalance?: number; openingDate?: string | null; isActive?: boolean; notes?: string | null; sortOrder?: number }

export async function saveAccount(user: Who, input: AccountInput, id?: string) {
  if (!checkPermission(user.role, 'treasury', 'update')) throw new TreasuryError('You cannot manage accounts')
  const places = await loadPlaces(user)
  if (input.campusId ? !places.all && !places.campusIds.includes(input.campusId) : !places.all) throw new TreasuryError('Choose one of your branches (company accounts need every place)')
  if (id) await assertAccount(user, id)
  // hunt 8/12 (bad scenarios): an edit that leaves a field out keeps it (it used to reset the opening balance to 0 and the
  // opening date to today, so the balance jumped); an account is hidden only when it holds no money and no payment method
  // still sends money into it (payments kept landing in a hidden box and its money vanished from the totals).
  const was = id ? await prisma.moneyAccount.findUnique({ where: { id } }) : null
  if (was && was.isActive && input.isActive === false) {
    if (Math.abs(await accountBalance(was.id)) >= 0.01) throw new TreasuryError('Move the money out first: this account still holds a balance · حوّل الرصيد الأول، الحساب لسه فيه فلوس')
    if (await prisma.accountRoute.count({ where: { accountId: was.id } })) throw new TreasuryError('A payment method still sends money here: change it in «Where each payment goes» first · فيه طريقة دفع لسه بتودّي فلوس هنا، غيّرها الأول')
  }
  const data = {
    name: input.name.trim().slice(0, 100), kind: input.kind, campusId: input.campusId || null,
    openingBalance: input.openingBalance ?? (was ? was.openingBalance : 0),
    openingDate: input.openingDate ? new Date(`${input.openingDate}T00:00:00.000Z`) : was ? was.openingDate : new Date(`${cairoToday()}T00:00:00.000Z`),
    isActive: input.isActive ?? (was ? was.isActive : true),
    notes: input.notes !== undefined ? input.notes?.slice(0, 300) || null : was ? was.notes : null,
    sortOrder: input.sortOrder ?? (was ? was.sortOrder : 0),
  }
  return id ? prisma.moneyAccount.update({ where: { id }, data }) : prisma.moneyAccount.create({ data })
}

// ── routes: payment method (+ branch) → account ───────────────────────────────────────────────────────────────

export async function listRoutes(user: Who) {
  const [methods, routes, accounts, places] = await Promise.all([
    prisma.paymentMethod.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, select: { name: true } }),
    prisma.accountRoute.findMany({ select: { id: true, method: true, campusId: true, accountId: true } }),
    prisma.moneyAccount.findMany({ where: { isActive: true, ...(await visibleAccountWhere(user)) }, select: { id: true, name: true, campusId: true } }),
    loadPlaces(user),
  ])
  const extra = ['Cash', 'Bank Transfer'].filter((m) => !methods.some((x) => x.name === m))
  const campuses = await prisma.campus.findMany({ where: { isActive: true, ...(places.all ? {} : { id: { in: places.campusIds } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
  return { methods: [...methods.map((m) => m.name), ...extra], campuses, accounts, routes: routes.filter((r) => places.all || (r.campusId && places.campusIds.includes(r.campusId))) }
}

export async function setRoute(user: Who, method: string, campusId: string | null, accountId: string | null) {
  if (!checkPermission(user.role, 'treasury', 'update')) throw new TreasuryError('You cannot manage accounts')
  const places = await loadPlaces(user)
  if (campusId ? !places.all && !places.campusIds.includes(campusId) : !places.all) throw new TreasuryError('This branch is not yours')
  if (accountId) await assertAccount(user, accountId)
  await prisma.accountRoute.deleteMany({ where: { method, campusId } })
  if (accountId) await prisma.accountRoute.create({ data: { method: method.slice(0, 50), campusId, accountId } })
  await syncMovements(true) // place movements that were waiting for this route
}

// ── movements ───────────────────────────────────────────────────────────────────────────────────────────────

export async function movements(user: Who, opts: { accountId?: string | null; unplaced?: boolean; from?: string | null; to?: string | null }) {
  await syncMovements(true)
  const places = await loadPlaces(user)
  const range = opts.from || opts.to ? { date: { ...(opts.from && { gte: new Date(`${opts.from}T00:00:00.000Z`) }), ...(opts.to && { lt: new Date(new Date(`${opts.to}T00:00:00.000Z`).getTime() + 86_400_000) }) } } : {}
  let where: Record<string, unknown>
  if (opts.unplaced) where = { accountId: null, ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) }
  else if (opts.accountId) { await assertAccount(user, opts.accountId); where = { accountId: opts.accountId } }
  else where = { account: await visibleAccountWhere(user) }
  const rows = await prisma.moneyMovement.findMany({ where: { ...where, ...range }, orderBy: { date: 'desc' }, take: 1000, include: { account: { select: { name: true } } } })
  return rows.map((m) => ({ id: m.id, date: m.date, direction: m.direction, amount: num(m.amount), kind: m.kind, method: m.method, note: movementNote(user.role, m.kind, m.note), account: m.account?.name ?? null, campusId: m.campusId }))
}

// ── transfers ───────────────────────────────────────────────────────────────────────────────────────────────

async function accountBalance(id: string) {
  const a = await prisma.moneyAccount.findUnique({ where: { id } })
  if (!a) return 0
  const s = (await balances([id], new Map([[id, a.openingDate]]))).get(id) ?? { in: 0, out: 0 }
  return r2(num(a.openingBalance) + s.in - s.out)
}

/** Accounts a person may send money TO: their own accounts, plus active company accounts when the setting allows it. */
export async function transferDestinations(user: Who) {
  const [places, settings] = await Promise.all([loadPlaces(user), getTreasurySettings()])
  const where = places.all ? { isActive: true } : { isActive: true, OR: [await visibleAccountWhere(user), ...(settings.branchToCompany ? [{ campusId: null }] : [])] }
  const rows = await prisma.moneyAccount.findMany({ where, select: { id: true, name: true, kind: true, campusId: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })
  return rows.map((a) => ({ ...a, company: !a.campusId }))
}

/** Company account the sender cannot see = a branch → company transfer (needs a person who sees every place). */
async function crossesToCompany(user: Who, toAccountId: string) {
  const to = await prisma.moneyAccount.findUniqueOrThrow({ where: { id: toAccountId } })
  const places = await loadPlaces(user)
  const visible = places.all || (!!to.campusId && places.campusIds.includes(to.campusId))
  if (visible) return { to, cross: false }
  if (to.campusId) throw new TreasuryError('Account not found in your places')
  if (!(await getTreasurySettings()).branchToCompany) throw new TreasuryError('Sending money to company accounts is switched off (Accounts & Cash → Settings)')
  return { to, cross: true }
}

async function companyApprovers(exclude: string) {
  const ids = (await usersWithPermission('treasury', 'approve')).filter((x) => x !== exclude)
  if (!ids.length) return []
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, role: true } })
  const out: string[] = []
  for (const u of users) if ((await loadPlaces(u)).all) out.push(u.id)
  return out
}

export async function createTransfer(user: Who, input: { fromAccountId: string; toAccountId: string; amount: number; date?: string | null; note?: string | null }) {
  return withNamedLock(`tn-box:${input.fromAccountId}`, () => createTransferOnce(user, input), () => { throw new TreasuryError('This account is being used right now, try again · الحساب ده بيتحرك دلوقتي، جرّب تاني') }, 20)
}

async function createTransferOnce(user: Who, input: { fromAccountId: string; toAccountId: string; amount: number; date?: string | null; note?: string | null }) {
  if (!checkPermission(user.role, 'treasury', 'create')) throw new TreasuryError('You cannot move money')
  if (input.fromAccountId === input.toAccountId) throw new TreasuryError('Choose two different accounts')
  if (!(input.amount > 0)) throw new TreasuryError('The amount must be more than 0')
  const from = await assertAccount(user, input.fromAccountId)
  const { cross } = await crossesToCompany(user, input.toAccountId)
  await syncMovements(true)
  if (from.kind === 'CASH' && (await accountBalance(from.id)) + 0.001 < input.amount) throw new TreasuryError('There is not that much in this cash box')
  const settings = await getTreasurySettings()
  const pending = settings.transferNeedsApproval || cross
  const t = await prisma.$transaction(async (tx) => {
    const number = await takeNumber(tx, { prefix: `TN-TRF-${new Date().getFullYear()}-`, pad: 5, table: 'MoneyTransfer', column: 'number' })
    return tx.moneyTransfer.create({
      data: { number, fromAccountId: from.id, toAccountId: input.toAccountId, amount: input.amount, date: input.date ? new Date(`${input.date}T12:00:00.000Z`) : new Date(), note: input.note?.slice(0, 300) || null, status: pending ? 'PENDING' : 'APPROVED', createdById: user.id, ...(pending ? {} : { approvedById: user.id, approvedAt: new Date() }) },
    })
  })
  if (t.status === 'APPROVED') await postTransfer(t.id)
  else {
    const approvers = cross ? await companyApprovers(user.id) : (await usersWithPermission('treasury', 'approve', from.campusId)).filter((x) => x !== user.id)
    await notifyUsers(approvers, 'TREASURY_APPROVAL', { title: `Transfer to approve: ${t.number}`, message: `${num(t.amount)} EGP`, titleAr: `تحويل مستني موافقتك: ${t.number}`, messageAr: `${num(t.amount)} ج.م`, relatedId: t.id })
  }
  return t
}

async function postTransfer(id: string) {
  const t = await prisma.moneyTransfer.findUniqueOrThrow({ where: { id } })
  const [from, to] = await Promise.all([prisma.moneyAccount.findUnique({ where: { id: t.fromAccountId } }), prisma.moneyAccount.findUnique({ where: { id: t.toAccountId } })])
  await prisma.moneyMovement.createMany({
    data: [
      { accountId: t.fromAccountId, direction: 'OUT', amount: t.amount, date: t.date, kind: 'TRANSFER', campusId: from?.campusId ?? null, note: `${t.number} → ${to?.name ?? ''}`, transferId: t.id },
      { accountId: t.toAccountId, direction: 'IN', amount: t.amount, date: t.date, kind: 'TRANSFER', campusId: to?.campusId ?? null, note: `${t.number} ← ${from?.name ?? ''}`, transferId: t.id },
    ],
  })
}

export async function decideTransfer(user: Who, id: string, action: 'approve' | 'reject' | 'cancel') {
  const t = await prisma.moneyTransfer.findUnique({ where: { id } })
  if (!t || t.status !== 'PENDING') throw new TreasuryError('Nothing to decide')
  await assertAccount(user, t.fromAccountId)
  if (action === 'cancel') {
    if (t.createdById !== user.id) throw new TreasuryError('Only the person who made it can cancel it')
  } else {
    if (!checkPermission(user.role, 'treasury', 'approve')) throw new TreasuryError('You cannot approve transfers')
    // the approver must see both ends (a branch → company deposit is approved by someone who sees every place)
    await assertAccount(user, t.toAccountId)
    if (t.createdById === user.id && user.role !== 'SUPER_ADMIN') throw new TreasuryError('Another person must approve your transfer')
    if (action === 'approve') await decisionGate(user, { power: null, kind: 'TRANSFER', amount: Number(t.amount), entityType: 'MoneyTransfer', entityId: id })
  }
  const status = action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'CANCELLED'
  const decide = async () => {
    if (status === 'APPROVED') {
      const from = await prisma.moneyAccount.findUnique({ where: { id: t.fromAccountId }, select: { kind: true } })
      if (from?.kind === 'CASH') {
        await syncMovements(true)
        if ((await accountBalance(t.fromAccountId)) + 0.001 < Number(t.amount)) throw new TreasuryError('There is not that much in this cash box now · الخزنة مافيهاش المبلغ ده دلوقتي')
      }
    }
    const upd = await prisma.moneyTransfer.updateMany({ where: { id, status: 'PENDING' }, data: { status, approvedById: user.id, approvedAt: new Date() } })
    if (upd.count && status === 'APPROVED') await postTransfer(id)
  }
  if (status !== 'APPROVED') return decide()
  await withNamedLock(`tn-box:${t.fromAccountId}`, decide, () => { throw new TreasuryError('This account is being used right now, try again · الحساب ده بيتحرك دلوقتي، جرّب تاني') }, 20)
}

export async function listTransfers(user: Who) {
  const where = await visibleAccountWhere(user)
  const ids = (await prisma.moneyAccount.findMany({ where, select: { id: true } })).map((a) => a.id)
  const rows = await prisma.moneyTransfer.findMany({ where: { OR: [{ fromAccountId: { in: ids } }, { toAccountId: { in: ids } }] }, orderBy: { createdAt: 'desc' }, take: 200 })
  const names = new Map((await prisma.moneyAccount.findMany({ where: { id: { in: rows.flatMap((r) => [r.fromAccountId, r.toAccountId]) } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]))
  return rows.map((t) => ({ ...t, amount: num(t.amount), from: names.get(t.fromAccountId) ?? '', to: names.get(t.toAccountId) ?? '', mine: t.createdById === user.id }))
}

// ── end-of-day cash count ───────────────────────────────────────────────────────────────────────────────────

export async function createCount(user: Who, input: { accountId: string; counted: number; note?: string | null }) {
  return withNamedLock(`tn-box:${input.accountId}`, () => createCountOnce(user, input), () => { throw new TreasuryError('This account is being used right now, try again · الحساب ده بيتحرك دلوقتي، جرّب تاني') }, 20)
}

async function createCountOnce(user: Who, input: { accountId: string; counted: number; note?: string | null }) {
  if (!checkPermission(user.role, 'treasury', 'create') && !checkPermission(user.role, 'cash_count', 'create')) throw new TreasuryError('You cannot count cash')
  const acc = await assertAccount(user, input.accountId)
  if (!(input.counted >= 0)) throw new TreasuryError('Write the amount you counted')
  await syncMovements(true)
  const expected = await accountBalance(acc.id)
  const settings = await getTreasurySettings()
  const { difference, autoApprove } = countOutcome(expected, input.counted, settings.tolerance)
  const c = await prisma.$transaction(async (tx) => {
    const row = await tx.cashCount.create({
      data: { accountId: acc.id, date: new Date(`${cairoToday()}T00:00:00.000Z`), expected, counted: input.counted, difference, note: input.note?.slice(0, 300) || null, status: autoApprove ? 'APPROVED' : 'PENDING', countedById: user.id, ...(autoApprove ? { approvedById: user.id, approvedAt: new Date() } : {}) },
    })
    if (autoApprove) await postCount(row.id, tx)
    return row
  })
  if (!autoApprove) {
    const approvers = (await usersWithPermission('treasury', 'approve', acc.campusId)).filter((x) => x !== user.id)
    await notifyUsers(approvers, 'TREASURY_APPROVAL', { title: `Cash count difference: ${acc.name}`, message: `${difference} EGP`, titleAr: `فرق في جرد ${acc.name}`, messageAr: `${difference} ج.م`, relatedId: c.id })
  }
  // J01: a blind count — who may not see balances is not told the expected amount in the answer either (night 25/12)
  const sees = checkPermission(user.role, 'treasury', 'read')
  return { ...c, expected: sees ? expected : null, difference: sees ? difference : null }
}

/** The difference as one movement — always in the SAME transaction as the approval, so an approved count is never left without it. */
async function postCount(id: string, db: Prisma.TransactionClient) {
  const c = await db.cashCount.findUniqueOrThrow({ where: { id } })
  const diff = num(c.difference)
  if (!diff) return
  const acc = await db.moneyAccount.findUnique({ where: { id: c.accountId }, select: { campusId: true } })
  await db.moneyMovement.create({ data: { accountId: c.accountId, direction: diff > 0 ? 'IN' : 'OUT', amount: Math.abs(diff), date: new Date(), kind: 'ADJUST', campusId: acc?.campusId ?? null, note: c.note ? `Count difference — ${c.note}` : 'Count difference', cashCountId: c.id } })
}

export async function decideCount(user: Who, id: string, action: 'approve' | 'reject') {
  if (!checkPermission(user.role, 'treasury', 'approve')) throw new TreasuryError('You cannot approve counts')
  const c = await prisma.cashCount.findUnique({ where: { id } })
  if (!c || c.status !== 'PENDING') throw new TreasuryError('Nothing to decide')
  await assertAccount(user, c.accountId)
  if (c.countedById === user.id && user.role !== 'SUPER_ADMIN') throw new TreasuryError('Another person must approve your count')
  if (action === 'approve') await decisionGate(user, { power: null, kind: 'BOX', amount: Math.abs(Number(c.difference)), entityType: 'CashCount', entityId: id })
  await withNamedLock(`tn-box:${c.accountId}`, async () => {
    // night 25/12: a newer count of the same box already holds this difference — approving both would book it twice
    if (action === 'approve' && (await prisma.cashCount.count({ where: { accountId: c.accountId, id: { not: id }, createdAt: { gt: c.createdAt }, status: { not: 'REJECTED' } } }))) throw new TreasuryError('This box was counted again after this one: decide the newer count, and refuse this one · الخزنة اتجردت تاني بعد الجرد ده: وافق على الأحدث وارفض ده')
    await prisma.$transaction(async (tx) => {
      const upd = await tx.cashCount.updateMany({ where: { id, status: 'PENDING' }, data: { status: action === 'approve' ? 'APPROVED' : 'REJECTED', approvedById: user.id, approvedAt: new Date() } })
      if (upd.count && action === 'approve') await postCount(id, tx)
    })
  }, () => { throw new TreasuryError('This account is being used right now, try again · الحساب ده بيتحرك دلوقتي، جرّب تاني') }, 20)
}

export async function listCounts(user: Who) {
  const ids = (await prisma.moneyAccount.findMany({ where: await visibleAccountWhere(user), select: { id: true, name: true } }))
  const names = new Map(ids.map((a) => [a.id, a.name]))
  const rows = await prisma.cashCount.findMany({ where: { accountId: { in: ids.map((a) => a.id) } }, orderBy: { createdAt: 'desc' }, take: 200 })
  // J01: someone who only counts never sees what the system expected (a blind count) — only what they counted
  const sees = checkPermission(user.role, 'treasury', 'read')
  return rows.map((c) => ({ ...c, expected: sees ? num(c.expected) : null, counted: num(c.counted), difference: sees ? num(c.difference) : null, account: names.get(c.accountId) ?? '', mine: c.countedById === user.id }))
}

/** J01: the cash boxes this person may count, counted today or not; the balance only for people who see balances. */
export async function countBoxes(user: Who) {
  const boxes = await prisma.moneyAccount.findMany({ where: { AND: [await visibleAccountWhere(user), { kind: 'CASH', isActive: true }] }, select: { id: true, name: true, campusId: true }, orderBy: { name: 'asc' } })
  const campusName = new Map((await prisma.campus.findMany({ where: { id: { in: boxes.map((b) => b.campusId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const today = new Date(`${cairoToday()}T00:00:00.000Z`)
  const done = new Set((await prisma.cashCount.findMany({ where: { accountId: { in: boxes.map((b) => b.id) }, date: today }, select: { accountId: true } })).map((c) => c.accountId))
  const sees = checkPermission(user.role, 'treasury', 'read')
  if (sees) await syncMovements(false)
  return Promise.all(boxes.map(async (b) => ({ id: b.id, name: b.name, campus: b.campusId ? campusName.get(b.campusId) ?? null : null, countedToday: done.has(b.id), balance: sees ? await accountBalance(b.id) : null })))
}

// ── expense categories ──────────────────────────────────────────────────────────────────────────────────────

export async function expenseCategories(includeHidden = false) {
  if (!(await prisma.expenseCategoryDef.count())) {
    await prisma.expenseCategoryDef.createMany({ data: DEFAULT_EXPENSE_CATEGORIES.map((c, i) => ({ ...c, sortOrder: i })), skipDuplicates: true }).catch(() => undefined) // two first visits together: the other one plants them
  }
  return prisma.expenseCategoryDef.findMany({ where: includeHidden ? {} : { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }] })
}

export async function saveExpenseCategory(input: { nameEn: string; nameAr: string; isActive?: boolean; sortOrder?: number }, id?: string) {
  const data = { nameEn: input.nameEn.trim().slice(0, 80), nameAr: input.nameAr.trim().slice(0, 80), isActive: input.isActive ?? true, sortOrder: input.sortOrder ?? 50 }
  if (id) return prisma.expenseCategoryDef.update({ where: { id }, data })
  const key = `C-${Date.now().toString(36).toUpperCase()}`
  return prisma.expenseCategoryDef.create({ data: { ...data, key } })
}
