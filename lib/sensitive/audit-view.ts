/**
 * Security night 25/12 — the change log keeps the whole old / new record of a child (medical note, phones, fees). Whoever
 * reads those rows must get them with the SAME hiding as the student page, or the log is a way around step 8. Pure.
 */
import { maskPhone } from './rules'

export type AuditHide = { medical: boolean; phones: boolean; money: boolean; pay?: boolean }

const MEDICAL = /medical/i
const PHONE = /phone|whatsapp|emergencyContact|^guardianLinked$/i
/** S2635: a mobile kept under any other name, or inside a text. */
const MOBILE = /(?<![\w+])(?:\+?20|0)1[0125]\d{8}(?!\w)/g
const MONEY = /^(totalFeeAmount|paidAmount|dueAmount|feeStatus|refundedAmount|amount|discount|totalAmount|subtotal|lateFee|monthlySalary)$/
/** What the company pays its people. */
const PAY = /^(monthlySalary|(basic|net|gross)Salary|(default|override)\w*(Amount|Percent\w*|PerSession)|(fixed|perSession|onlineFixed|onlinePerSession)Amount|percentOfStudentPayment|onlinePercent|oneToOnePerSession)$/
/** Rows that are nothing but somebody's pay: a reader without salaries:read does not get them at all (the salaries page refuses him too). */
export const PAY_ENTITIES = ['SalarySlip', 'TeacherPlacePay', 'TeacherPayAdjustment']

const HIDDEN = '•••'
const maskAll = (v: unknown): unknown => (typeof v === 'string' ? maskPhone(v) : Array.isArray(v) ? v.map(maskAll) : v)
const blankAll = (v: unknown): unknown => (Array.isArray(v) ? v.map(blankAll) : v === null || v === undefined || v === '' ? v : HIDDEN)

/** A copy of an audit row's `changes` (create / before / after / [old, new] pairs, any depth) without what this person may not see. */
export function hideInChanges(v: unknown, hide: AuditHide): unknown {
  if (Array.isArray(v)) return v.map((x) => hideInChanges(x, hide))
  if (typeof v === 'string') return hide.phones ? v.replace(MOBILE, (n) => maskPhone(n) ?? '') : v
  if (!v || typeof v !== 'object') return v
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v)) {
    if ((hide.money && (MONEY.test(k) || PAY.test(k))) || (hide.pay && PAY.test(k))) continue
    out[k] = hide.medical && MEDICAL.test(k) ? blankAll(x) : hide.phones && PHONE.test(k) ? maskAll(x) : hideInChanges(x, hide)
  }
  return out
}
