/**
 * hunt 8/12 (SERIOUS): an instructor's salary + pay rule are SALARY data. Before, anyone with teachers:read (the front desk)
 * got them in the instructor window, and a branch manager (teachers:update, no salaries) could change them.
 * The national ID is shown only to people who may edit instructors (or the instructor himself).
 */
import type { Role } from '@prisma/client'
import { checkPermission } from '@/lib/rbac'

export const PAY_FIELDS = [
  'monthlySalary', 'defaultFixedAmount', 'defaultPercentOfStudentPayment', 'defaultPerSessionAmount',
  'defaultOnlineFixedAmount', 'defaultOnlinePercent', 'defaultOnlinePerSessionAmount', 'defaultOneToOnePerSession',
] as const

/** What a person may see of an instructor row (self = the instructor's own account). */
export function teacherForViewer<T extends Record<string, unknown>>(row: T, role: Role, self = false): T {
  const out: Record<string, unknown> = { ...row }
  if (!self && !checkPermission(role, 'salaries', 'read')) for (const k of PAY_FIELDS) delete out[k]
  if (!self && !checkPermission(role, 'teachers', 'update') && typeof out.cnic === 'string') out.cnic = null
  // hunt 18/12: a colleague's private details (birth date, home address, emergency contact) only for who manages instructors
  if (!self && !checkPermission(role, 'teachers', 'update')) for (const k of ['dateOfBirth', 'address', 'emergencyContact'] as const) if (k in out) out[k] = null
  return out as T
}

/** Pay fields are dropped from a write by someone without salaries:update (a form re-sending them changes nothing). */
export function dropPayFields<T extends Record<string, unknown>>(data: T, role: Role): T {
  if (checkPermission(role, 'salaries', 'update')) return data
  const out: Record<string, unknown> = { ...data }
  for (const k of PAY_FIELDS) delete out[k]
  return out as T
}
