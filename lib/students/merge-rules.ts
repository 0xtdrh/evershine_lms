/**
 * X01 (owner 29/11): one child registered twice (mother + father each signed up, or the branch added him again).
 * The secretary asks for a merge, a manager approves; every row of the copy moves to the kept record.
 * Pure rules — tests in tests/student-merge.test.ts. Server side: ./merge.ts.
 */

import { duplicateLevel, normName, type DuplicateLevel } from './duplicates'

export interface MergeCandidate {
  id: string
  firstName: string
  lastName: string
  registrationNumber: string
  dateOfBirth: Date | string | null
  phones: (string | null | undefined)[]
  createdAt: Date | string
  campus?: string | null
  status?: string | null
  /** how much history the record holds (enrolments + invoices + attendance), to suggest which one to keep */
  weight?: number
}

export interface DuplicatePair { a: MergeCandidate; b: MergeCandidate; level: DuplicateLevel; key: string }

/** One key for a pair whatever the order (used to remember «not the same child»). */
export const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`)

/** Every pair that may be one child. Brothers / sisters (another first name) never pair. SURE first, then LIKELY, then POSSIBLE. */
export function findPairs(rows: MergeCandidate[], skip: Set<string> = new Set(), limit = 100): DuplicatePair[] {
  const byFirst = new Map<string, MergeCandidate[]>()
  for (const r of rows) {
    const k = normName(r.firstName)
    if (!k) continue
    const list = byFirst.get(k) ?? []
    list.push(r)
    byFirst.set(k, list)
  }
  const out: DuplicatePair[] = []
  for (const list of byFirst.values()) {
    if (list.length < 2 || list.length > 400) continue // a very common first name alone is not a lead
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]
        const key = pairKey(a.id, b.id)
        if (skip.has(key)) continue
        const level = duplicateLevel(
          { firstName: a.firstName, lastName: a.lastName, dateOfBirth: a.dateOfBirth, phones: a.phones },
          { firstName: b.firstName, lastName: b.lastName, dateOfBirth: b.dateOfBirth, phones: b.phones },
        )
        if (level) out.push({ a, b, level, key })
      }
    }
  }
  const order: Record<DuplicateLevel, number> = { SURE: 0, LIKELY: 1, POSSIBLE: 2 }
  return out.sort((x, y) => order[x.level] - order[y.level]).slice(0, limit)
}

/** Which record to keep: the one with more history, else the older one (its registration number is the one families know). */
export function suggestKeep(a: MergeCandidate, b: MergeCandidate): { keep: MergeCandidate; dup: MergeCandidate } {
  const wa = a.weight ?? 0, wb = b.weight ?? 0
  if (wa !== wb) return wa > wb ? { keep: a, dup: b } : { keep: b, dup: a }
  return new Date(a.createdAt).getTime() <= new Date(b.createdAt).getTime() ? { keep: a, dup: b } : { keep: b, dup: a }
}

/** Fields of the kept record that are empty and can be filled from the copy (never ids, numbers that must stay unique, or the account). */
const NEVER_FILL = new Set(['id', 'userId', 'registrationNumber', 'admissionNumber', 'cardCode', 'createdAt', 'updatedAt', 'campusId', 'batchId', 'houseId', 'classId', 'shiftId', 'enrollmentStatus'])
export function fillFromCopy(keep: Record<string, unknown>, dup: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(dup)) {
    if (NEVER_FILL.has(k) || v === null || v === undefined || v === '') continue
    if (typeof v === 'object' && !(v instanceof Date)) continue // relations / JSON are moved, not copied
    const cur = keep[k]
    if (cur === null || cur === undefined || cur === '') data[k] = v
  }
  return data
}

/** Tables whose rows are NEVER silently dropped on a clash: if one would be, the merge stops (money must add up). */
export const MONEY_TABLES = new Set(['feeinvoice', 'feepayment', 'wallettransaction', 'wallettopup', 'walletwithdrawal', 'refund', 'onlinepayment', 'certificate', 'studentfeecharge'])
export const isMoneyTable = (t: string) => MONEY_TABLES.has(t.toLowerCase())

export const MERGE_STATUS_AR: Record<string, string> = { PENDING: 'مستني موافقة', DONE: 'اتدمج', REJECTED: 'اترفض', NOT_SAME: 'مش نفس الطفل', FAILED: 'ماتمّش' }
