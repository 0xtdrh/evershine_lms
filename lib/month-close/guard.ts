/**
 * a03 month close — ONE guard for every money table (wired in lib/prisma.ts, like the change log): a create / update /
 * delete of a row dated in a closed month is refused with MonthLockedError, whoever does it (screen, import, job).
 * Rules (which column dates a row, what may still change): lib/month-close/rules.ts → GUARDED.
 * Costs nothing while no month is closed; otherwise only rows old enough to be in a closed month are read first.
 * Uses the plain client for its reads (no loops). RELATIVE imports only (tsx scripts load lib/prisma.ts).
 */

import type { PrismaClient } from '@prisma/client'
import { canLockYm, GUARDED, isLocked, latestLockedEnd, refusalMessage, rowYm, touchesClosedFields, type LockRow } from './rules'
import { MonthLockedError, noteRefusal } from './refusal'
import { inTx } from '../db/tx-scope'

const TTL = 15_000
let cache: { at: number; locks: LockRow[] } | null = null
/** goes up with every close / reopen: an answer read before it is not kept */
let turn = 0
let base: PrismaClient | null = null
/** Inside a save: the save's own connection, never a second one (lib/db/tx-scope.ts). */
const db = () => inTx<PrismaClient>() ?? base

/** Call after closing / reopening a month (this server; others see it within 15 s). */
export function forgetLocks() { cache = null; turn++ }

async function locks(): Promise<LockRow[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.locks
  const save = inTx<PrismaClient>(), reader = save ?? base, asked = turn
  if (!reader) return []
  try {
    const rows = await reader.monthLock.findMany({ where: { status: 'LOCKED' }, select: { ym: true, scopeKey: true } })
    // a save sees the data as it was when the save began, maybe before a close that has just finished: its answer is for
    // itself only. The same for an answer asked before the last forgetLocks()
    if (!save && asked === turn) cache = { at: Date.now(), locks: rows }
    return rows
  } catch (e) {
    // the table is not there yet (schema push pending) — never block writes because of the guard itself.
    // Any other failure (no free connection…): the last known answer, else the write is refused — never «nothing is closed»
    if ((e as { code?: string }).code === 'P2021') cache = { at: Date.now(), locks: [] }
    else if (!cache) throw e
  }
  return cache!.locks
}

type Row = Record<string, unknown>
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const idOf = (data: Row, field: string): string | null => {
  const v = data[field]
  if (typeof v === 'string') return v
  const rel = data[field.replace(/Id$/, '')] as { connect?: { id?: string } } | undefined
  return rel?.connect?.id ?? null
}

async function studentCampus(id: string | null) {
  if (!id || !base) return null
  return (await db()!.student.findUnique({ where: { id }, select: { campusId: true } }))?.campusId ?? null
}
async function invoiceCampus(id: string | null) {
  if (!id || !base) return null
  const inv = await db()!.feeInvoice.findUnique({ where: { id }, select: { studentId: true, classSection: { select: { campusId: true } } } })
  return inv ? inv.classSection?.campusId ?? (await studentCampus(inv.studentId)) : null
}
async function groupCampus(id: string | null) {
  if (!id || !base) return null
  return (await db()!.classSection.findUnique({ where: { id }, select: { campusId: true } }))?.campusId ?? null
}
async function accountCampus(id: string | null) {
  if (!id || !base) return null
  return (await db()!.moneyAccount.findUnique({ where: { id }, select: { campusId: true } }))?.campusId ?? null
}

/** The branches a row belongs to ([] = a company row). */
async function campusesOf(model: string, r: Row): Promise<(string | null)[]> {
  switch (model) {
    case 'FeePayment': return [(await invoiceCampus(idOf(r, 'invoiceId'))) ?? (await studentCampus(idOf(r, 'studentId')))]
    case 'Refund': return [(await invoiceCampus(idOf(r, 'invoiceId'))) ?? (await studentCampus(idOf(r, 'studentId')))]
    case 'FeeInvoice': return [(await groupCampus(idOf(r, 'classSectionId'))) ?? (await studentCampus(idOf(r, 'studentId')))]
    case 'Expense': return [idOf(r, 'campusId')]
    case 'WalletTopUp': case 'WalletWithdrawal': return [await studentCampus(idOf(r, 'studentId'))]
    case 'MoneyTransfer': return [await accountCampus(idOf(r, 'fromAccountId')), await accountCampus(idOf(r, 'toAccountId'))]
    case 'CashCount': return [await accountCampus(idOf(r, 'accountId'))]
    case 'GroupSessionLog': return [await groupCampus(idOf(r, 'classSectionId'))]
    case 'EnrollmentAttendanceRecord': {
      const eid = idOf(r, 'studentEnrollmentId')
      if (!eid || !base) return [null]
      return [await groupCampus((await db()!.studentEnrollment.findUnique({ where: { id: eid }, select: { classSectionId: true } }))?.classSectionId ?? null)]
    }
    case 'PartnerStatementPayment': {
      const sid = idOf(r, 'statementId')
      if (!sid || !base) return []
      return [(await db()!.partnerStatement.findUnique({ where: { id: sid }, select: { campusId: true } }))?.campusId ?? null]
    }
    case 'EventHostPayment': {
      const hid = idOf(r, 'hostId')
      if (!hid || !base) return []
      return [(await db()!.eventHost.findUnique({ where: { id: hid }, select: { event: { select: { campusId: true } } } }))?.event.campusId ?? null]
    }
    default: return []
  }
}

/**
 * Is this past month closed at this very moment (never the cache)? Inside a save the row is read with a lock (FOR UPDATE, not FOR SHARE: TiDB refuses that), so a
 * close pressed now waits until the save ends and its report has it; without the lock the save landed in a closed month.
 */
async function lockedNow(ym: string): Promise<LockRow[]> {
  const save = inTx<PrismaClient>()
  if (!save && !base) return []
  try {
    if (save) return await save.$queryRaw<LockRow[]>`SELECT ym, scopeKey FROM MonthLock WHERE ym = ${ym} AND status = 'LOCKED' FOR UPDATE`
    return await base!.monthLock.findMany({ where: { ym, status: 'LOCKED' }, select: { ym: true, scopeKey: true } })
  } catch (e) {
    if ((e as { code?: string }).code === 'P2021' || (e as { meta?: { code?: string } }).meta?.code === '1146') return [] // the table is not there yet
    throw e
  }
}

type Ask = (ym: string) => LockRow[] | Promise<LockRow[]>
/** One write asks the database once per month, however many rows it has. */
function askOnce(): Ask {
  const got = new Map<string, Promise<LockRow[]>>()
  return (ym) => { const p = got.get(ym) ?? lockedNow(ym); got.set(ym, p); return p }
}

/** Throws MonthLockedError when this row sits in a closed month. */
async function check(model: string, row: Row, ask: Ask) {
  const ym = rowYm(model, row)
  if (!ym || !canLockYm(ym)) return // only a month that is over can be closed: rows of today cost nothing
  const all = await ask(ym)
  if (!all.some((l) => l.ym === ym)) return
  const campuses = GUARDED[model].companyOnly ? [] : await campusesOf(model, row)
  if (isLocked(all, ym, campuses)) {
    const err = new MonthLockedError(ym, refusalMessage(ym))
    noteRefusal(err)
    throw err
  }
}

/**
 * For screens that edit by hand what the guard lets through (invoices): the refusal message when the row's month is
 * closed, else null. `row` needs the date column(s) and the ids used to find its branch (e.g. createdAt, classSectionId, studentId).
 */
export async function closedMonthMessage(model: keyof typeof GUARDED, row: Row): Promise<string | null> {
  const all = await locks()
  if (!all.length) return null
  try { await check(model, row, () => all); return null } catch (e) {
    if (e instanceof MonthLockedError) return e.message
    throw e
  }
}

type Op = { model?: string; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }

/** A unique-key `where` of update / upsert may use a compound key (`studentEnrollmentId_attendanceDate: { … }`), which
 * findMany does not accept: it is spread into its plain fields (S1316, attendance is saved that way). */
export function flatWhere(where: Row | undefined): Row {
  const out: Row = {}
  for (const [k, v] of Object.entries(where ?? {})) {
    const compound = /^[a-z][A-Za-z0-9]*(_[a-z][A-Za-z0-9]*)+$/.test(k) && v !== null && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)
    if (compound && k.split('_').every((f) => f in (v as Row))) Object.assign(out, v as Row)
    else out[k] = v
  }
  return out
}

/** the fields a row's branch is found by */
const WHERE = ['invoiceId', 'studentId', 'classSectionId', 'campusId', 'fromAccountId', 'toAccountId', 'accountId', 'studentEnrollmentId', 'statementId', 'hostId']

async function guarded({ model, operation, args, query }: Op): Promise<unknown> {
  const rule = model ? GUARDED[model] : undefined
  if (!model || !rule) return query(args)
  const a = (args ?? {}) as { where?: Row; data?: Row | Row[]; create?: Row; update?: Row }
  const ask = askOnce()
  if (operation === 'create' || operation === 'createMany') {
    const seen = new Set<string>()
    for (const d of (Array.isArray(a.data) ? a.data : [a.data ?? {}]) as Row[]) {
      const same = `${rowYm(model, d)}|${WHERE.map((f) => idOf(d, f)).join('|')}` // a list of rows of one place is asked once
      if (!seen.has(same)) await check(model, d, ask)
      seen.add(same)
    }
    return query(args)
  }
  const all = await locks()
  if (!all.length) return query(args)
  const end = latestLockedEnd(all)!
  const delegate = (db() as unknown as Record<string, { findMany: (x: unknown) => Promise<Row[]> }>)[lowerFirst(model)]
  // rows that are old enough to be in a closed month (a newer row can never be)
  const oldRows = async (where: Row | undefined) => {
    const or = rule.dates.map((f) => ({ [f]: { lte: end } }))
    return delegate.findMany({ where: { AND: [flatWhere(where), { OR: or }] }, take: 500 })
  }

  switch (operation) {
    case 'delete': case 'deleteMany':
      for (const r of await oldRows(a.where)) await check(model, r, ask)
      break
    case 'update': case 'updateMany': case 'upsert': {
      const data = ((operation === 'upsert' ? a.update : a.data) ?? {}) as Row
      // invoices are updated all the time by payments / refunds: no extra read for them
      if (rule.createDeleteOnly && operation !== 'upsert') break
      const before = await oldRows(a.where)
      if (operation === 'upsert' && !before.length && !(await delegate.findMany({ where: flatWhere(a.where), take: 1 })).length) await check(model, (a.create ?? {}) as Row, ask)
      if (rule.createDeleteOnly) break
      for (const r of before) if (touchesClosedFields(model, data, r)) await check(model, r, ask)
      // moving a row INTO a closed month (e.g. changing an expense's date back)
      const newYm = rule.dates.some((f) => data[f] !== undefined) ? rowYm(model, data) : null
      if (newYm && canLockYm(newYm)) {
        const rows = await delegate.findMany({ where: flatWhere(a.where), take: 500 })
        for (const r of rows.length ? rows : [{}]) await check(model, { ...r, ...data }, ask)
      }
      break
    }
  }
  return query(args)
}

/** Wraps a client so writes into a closed month are refused. `client` (plain) is used for the guard's reads. */
export function withMonthGuard(client: PrismaClient): PrismaClient {
  base = client
  const extend = (client as unknown as { $extends: (ext: unknown) => unknown }).$extends
  return extend.call(client, { query: { $allModels: { $allOperations: guarded } } }) as unknown as PrismaClient
}
