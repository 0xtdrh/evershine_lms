/**
 * Step 8 / S339 (owner 8/12) — pure rules for sensitive child data.
 *  - Parent phones: shown in full only to the people who run the place (Super Admin, Admin, Branch manager); everybody else
 *    (secretary first) sees 01•••••1234 and presses «show the number», which is logged (owner answer 2).
 *  - Medical note: managers + the front desk (owner 25/12) + the instructor of the child's groups read it in full; every opening is logged (owner answer 1).
 *  - Exports: no daily limit, but every list with phones or money is logged (owner answer 3).
 */

export const SENSITIVE_KINDS = ['MEDICAL', 'PHONE', 'EXPORT', 'PAYMENTS'] as const
export type SensitiveKind = (typeof SENSITIVE_KINDS)[number]

const FULL_PHONES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
const MEDICAL_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER'] // management + the front desk (owner 25/12) + the child's instructor

/** true = this role sees parent phones hidden until «show the number». */
export const phonesHidden = (role: string | null | undefined) => !FULL_PHONES.includes(String(role ?? ''))

/** Roles that may open a medical note at all (the instructor only for his own groups' children — checked by the caller). */
export const mayReadMedical = (role: string | null | undefined) => MEDICAL_ROLES.includes(String(role ?? ''))

/** In an exported file: management only (step 8), whoever may open one note on the screen. */
export const mayExportMedical = (role: string | null | undefined) => FULL_PHONES.includes(String(role ?? ''))

/** 01012345678 → 010•••••678 (keeps the start so the network is known, and the end so two numbers can be told apart). */
export function maskPhone(raw: string | null | undefined): string | null {
  if (raw == null) return null
  const s = String(raw).trim()
  if (!s) return s
  const digits = s.replace(/\D/g, '')
  if (digits.length < 7) return '•'.repeat(Math.max(3, digits.length))
  const lead = s.startsWith('+') ? `+${digits.slice(0, 3)}` : digits.slice(0, 3)
  return `${lead}${'•'.repeat(Math.max(3, digits.length - 6))}${digits.slice(-3)}`
}

/** The phone fields of a student row that get hidden (father / mother / the student's contact number / emergency). */
export const STUDENT_PHONE_FIELDS = ['fatherPhoneNumber', 'motherPhoneNumber', 'phoneNumber', 'emergencyContact'] as const

/** Returns a copy of a student-like row with its phones masked (other fields untouched). */
export function maskStudentPhones<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row }
  for (const f of STUDENT_PHONE_FIELDS) if (typeof out[f] === 'string') out[f] = maskPhone(out[f] as string)
  return out as T
}

/**
 * S487 (8/12): a staff member who opens MANY parent phone numbers or exports MANY lists in one Cairo day may be copying
 * the data out — the Super Admins are told once that day (exactly when the count reaches the limit).
 */
export const MASS_LIMITS: Partial<Record<SensitiveKind, number>> = { PHONE: 30, EXPORT: 10 }
export function massAlertDue(kind: SensitiveKind, countToday: number): boolean {
  const limit = MASS_LIMITS[kind]
  return !!limit && countToday === limit
}

/** S2667 (owner 25/12): the home address — management and the front desk only (and the family itself), on the screen and in files. */
const ADDRESS_ROLES = [...FULL_PHONES, 'SECRETARY', 'STUDENT', 'PARENT', 'GUARDIAN']
export const seesAddress = (role: string | null | undefined) => ADDRESS_ROLES.includes(String(role ?? ''))

/** The list of children as a file: everything (management + front desk), the account only (accountant and others), nothing (instructor). */
export const childListExport = (role: string | null | undefined): 'FULL' | 'ACCOUNT' | 'NONE' =>
  role === 'TEACHER' ? 'NONE' : [...FULL_PHONES, 'SECRETARY'].includes(String(role ?? '')) ? 'FULL' : 'ACCOUNT'
/** Name, group, account. */
const ACCOUNT_KEYS = ['registrationNumber', 'firstName', 'lastName', 'fullNameAr', 'campus', 'group', 'status', 'enrollmentStatus', 'activeEnrollments', 'class', 'section', 'academicYear', 'feeStatus', 'totalFeeAmount', 'paidAmount', 'dueAmount', 'isActive']
export const accountOnly = <T extends Record<string, unknown>>(row: T) => Object.fromEntries(Object.entries(row).filter(([k]) => ACCOUNT_KEYS.includes(k))) as Partial<T>
