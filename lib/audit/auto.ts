/**
 * 2026-10-18 "who changed what": every create / update / delete on the important tables is written to AuditLog with
 * the old and new value of each changed field — automatically, from one Prisma query extension, so no route has to
 * remember it. Who = the signed-in person of the request (lib/permission-context.ts); system jobs (no person) are not
 * logged. Secrets (passwords, tokens) are never stored. A logging failure never breaks the change itself.
 * Server-only. Pure helpers (diffRecords, sanitize) are tested in tests/audit-auto.test.ts.
 */

import { Prisma, type PrismaClient } from '@prisma/client'
import { inTx } from '../db/tx-scope'

/** Tables whose changes are kept (Prisma model names). */
export const AUDITED_MODELS = new Set([
  'StaffDeputy', 'QualityVisit', 'StaffExit', 'StaffApplicationRequest', 'PayDeal', 'StaffAdvance', 'PayExtra', 'NewStudentCredit', 'FamilyPackage', 'PackageSubscription', 'MakeupBooking',
  'InvItem', 'InvUnit', 'InvStock', 'InvNeed', 'InvCount', 'InvSupplier', 'InvOrder', 'InvRentAsk', 'WeekFile', 'LiveObservation', 'DailyGame', 'AdLink', 'LessonExam',
  'FormDef', 'Student', 'Guardian', 'ClassSection', 'StudentEnrollment', 'FeeInvoice', 'FeePayment', 'Teacher', 'Expense', 'Campus',
  'Level', 'AcademicSubject', 'Track', 'User', 'DiscountAssignment', 'DiscountType', 'Refund', 'SalarySlip', 'MoneyAccount',
  'AccountRoute', 'FeeType', 'FeeRule', 'Holiday', 'PaymentMethod', 'PaymentAccount', 'AppSetting', 'RolePermission',
  'UserPermissionOverride', 'LocationPermissionOverride', 'SchoolDesk', 'Incident', 'Partner', 'PartnerDeal',
  // S1124 (owner 18/12): every partner record that changes money or the work
  'PartnerStatement', 'PartnerStatementPayment', 'PartnerContract', 'PartnerProgramme', 'PartnerRequest', 'PartnerCollection', 'PartnerPackage', 'PartnerUserLink', 'CurriculumEdition', 'Agreement',
  'GroupRule', 'WalletTopUp', 'MoneyTransfer', 'CashCount', 'Budget', 'ExpenseCategoryDef', 'JobTitle', 'JobTitlePermission', 'TemporaryGrant', 'StaffFile',
  // events batch 5: who a private event is for, its money, and what went wrong on a day
  'EventHost', 'EventHostPayment', 'EventIncident',
  // security night 25/12: an instructor's rate in one group / one place and his bonuses changed with no trace of who did it
  'SubjectOffering', 'TeacherPlacePay', 'TeacherPayAdjustment',
  // rule 37 (25/12): money rules, prices, who sees which place, and what is taken off / added to an invoice
  'WalletRule', 'RefundRule', 'BookingRule', 'FeePolicy', 'TeacherPenaltyPolicy', 'PlacePrice', 'OneToOnePrice', 'EventPrice', 'StudentFeeCharge', 'InvoiceInstallment',
  'WalletWithdrawal', 'EnrolmentCode', 'CourseUnlock', 'PackageTemplate', 'PackageOffer', 'PartnerAddonOrder', 'UserPlaceAccess', 'UserGroupAccess', 'Admin', 'GuardianInvite', 'PickupPerson',
  'TeacherAbsence', 'SubstituteAssignment',
])

/** Screens that save «delete all, write all again»: a bare count says nothing, so the rows themselves are kept (the first 50). */
export const KEEP_ROWS = new Set(['WalletRule', 'RefundRule', 'BookingRule', 'PlacePrice', 'EventPrice', 'UserPlaceAccess', 'UserGroupAccess', 'StudentFeeCharge', 'InvoiceInstallment', 'TeacherPlacePay'])
const MAX_ROWS = 50

const SECRET = /password|token|secret|otp|hash/i
const SKIP_FIELDS = new Set(['updatedAt', 'createdAt'])
const MAX_VALUE = 500

function plain(v: unknown): unknown {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v.toISOString()
  if (Prisma.Decimal.isDecimal(v)) return Number(v)
  if (typeof v === 'string') return v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE)}…` : v
  if (typeof v === 'object') { const s = JSON.stringify(v); return s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE)}…` : JSON.parse(s) }
  return v
}

/** A record without secrets, long texts cut, dates / decimals as plain values. */
export function sanitize(rec: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!rec) return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(rec)) {
    if (v instanceof Uint8Array) continue // a picture is not a readable change
    if (SECRET.test(k) || SKIP_FIELDS.has(k) || (v !== null && typeof v === 'object' && !(v instanceof Date) && !Prisma.Decimal.isDecimal(v) && !Array.isArray(v) && 'id' in (v as object))) continue // relations left out
    out[k] = plain(v)
  }
  return out
}

/** Fields that changed: { field: [old, new] } (only fields present in both; secrets left out). */
export function diffRecords(before: Record<string, unknown> | null, after: Record<string, unknown> | null): Record<string, [unknown, unknown]> {
  const b = sanitize(before) ?? {}, a = sanitize(after) ?? {}
  const out: Record<string, [unknown, unknown]> = {}
  for (const k of Object.keys(a)) {
    if (!(k in b)) continue
    if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) out[k] = [b[k], a[k]]
  }
  return out
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const WRITE_OPS = new Set(['create', 'update', 'delete', 'upsert', 'createMany', 'updateMany', 'deleteMany'])
type Write = (userId: string, action: string, entityType: string, entityId: string | null, changes: unknown) => void
let writeLog: Write = () => {}

/** One audited write: runs it, then logs who / what / old → new. */
async function audited(userId: string, model: string, operation: string, args: unknown, run: (a: unknown) => Promise<unknown>, findBefore: (where: unknown) => Promise<Record<string, unknown> | null>, findRows: (where: unknown) => Promise<Record<string, unknown>[]>): Promise<unknown> {
  const a = args as { where?: unknown; data?: Record<string, unknown> }
  const clean = (r: Record<string, unknown> | null) => { const c = sanitize(r); if (c && model === 'EnrolmentCode') delete c.code; return c } // a code is worth money: never readable from the log
  if (operation === 'update' || operation === 'delete' || operation === 'upsert') {
    const before = a.where ? await findBefore(a.where).catch(() => null) : null
    const result = (await run(args)) as Record<string, unknown> | null
    const id = (result?.id as string | undefined) ?? (before?.id as string | undefined) ?? null
    if (operation === 'delete') writeLog(userId, 'DELETE', model, id, { auto: true, before: clean(before) })
    else if (!before) writeLog(userId, 'CREATE', model, id, { auto: true, after: clean(result) })
    else {
      // a write that selects only a few fields: rebuild the new record from the old one + the plain values written
      const written: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(a.data ?? {})) {
        if (v === null || v instanceof Date || Prisma.Decimal.isDecimal(v) || typeof v !== 'object') written[k] = v
      }
      const changed = diffRecords(before, { ...before, ...written, ...(result ?? {}) })
      if (Object.keys(changed).length) writeLog(userId, 'UPDATE', model, id, { auto: true, changed })
    }
    return result
  }
  if (operation === 'create') {
    const result = (await run(args)) as Record<string, unknown> | null
    writeLog(userId, 'CREATE', model, (result?.id as string | undefined) ?? null, { auto: true, after: clean(result) })
    return result
  }
  if (operation === 'updateMany' || operation === 'deleteMany' || operation === 'createMany') {
    const keep = KEEP_ROWS.has(model)
    const gone = keep && operation === 'deleteMany' ? await findRows(a.where).catch(() => []) : null
    const result = (await run(args)) as { count?: number }
    if (result?.count) {
      const one = Array.isArray(a.data) ? null : a.data
      const fields = one ? Object.keys(one).filter((k) => !SECRET.test(k)) : []
      const rows = gone ?? (keep && operation === 'createMany' ? ([a.data].flat() as Record<string, unknown>[]) : null)
      const action = operation === 'updateMany' ? 'UPDATE_MANY' : operation === 'deleteMany' ? 'DELETE_MANY' : 'CREATE_MANY'
      writeLog(userId, action, model, null, { auto: true, count: result.count, fields, set: operation === 'updateMany' ? sanitize(one) : null, ...(rows ? { rows: rows.slice(0, MAX_ROWS).map((r) => sanitize(r)) } : {}) })
    }
    return result
  }
  return run(args)
}

/**
 * Wraps a PrismaClient so changes on AUDITED_MODELS are logged. `whoIsActing` returns the signed-in user id (or null).
 * The base client is used for the "before" read and for the log row, so logging never logs itself.
 * Inside interactive transactions lib/prisma.ts pins the actor read when the transaction began.
 */
export function withAutoAudit(base: PrismaClient, whoIsActing: () => string | null): PrismaClient {
  writeLog = (userId, action, entityType, entityId, changes) => {
    void base.auditLog.create({ data: { userId, action, entityType, entityId, changes: changes as Prisma.InputJsonValue } }).catch((e) => console.error('[AUTO_AUDIT]', e instanceof Error ? e.message : e))
  }
  // the generic $extends typing is too big for TypeScript here; the callback is typed by hand
  const extend = (base as unknown as { $extends: (ext: unknown) => unknown }).$extends
  type Op = { model?: string; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }
  return extend.call(base, {
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: Op) {
          if (!model || !AUDITED_MODELS.has(model) || !WRITE_OPS.has(operation)) return query(args)
          const userId = whoIsActing()
          if (!userId) return query(args)
          // inside a save the old values are read on the save's own connection, never on a second one (lib/db/tx-scope.ts)
          type Reader = { findUnique: (a: unknown) => Promise<Record<string, unknown> | null>; findMany: (a: unknown) => Promise<Record<string, unknown>[]> }
          const delegate = ((inTx() ?? base) as Record<string, Reader>)[lowerFirst(model)]
          return audited(userId, model, operation, args, query, (where) => delegate.findUnique({ where }), (where) => delegate.findMany({ where, take: MAX_ROWS }))
        },
      },
    },
  }) as unknown as PrismaClient
}
