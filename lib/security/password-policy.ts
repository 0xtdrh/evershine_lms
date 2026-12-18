/**
 * Security batch (2026-11-06): password rules. Staff accounts reach money and every family's data, so they need a longer password
 * than a parent or a student. Pure (tests/security.test.ts).
 */

export const PORTAL_ROLES = ['PARENT', 'GUARDIAN', 'STUDENT']
export const STAFF_MIN = 10
export const PORTAL_MIN = 8

/** A message when the password is too weak for this role, else null. */
export function passwordProblem(role: string | null | undefined, password: string): { en: string; ar: string } | null {
  const staff = !PORTAL_ROLES.includes(String(role ?? '').toUpperCase())
  const min = staff ? STAFF_MIN : PORTAL_MIN
  if (password.length < min) return { en: `The password must be at least ${min} characters`, ar: `الباسورد لازم ${min} حروف على الأقل` }
  if (staff && !(/[a-zA-Z؀-ۿ]/.test(password) && /\d/.test(password))) return { en: 'A staff password needs letters and numbers', ar: 'باسورد الموظف لازم فيه حروف وأرقام' }
  if (/^(.)\1+$/.test(password)) return { en: 'The password is too easy', ar: 'الباسورد سهل أوي' }
  // S1320 (owner 18/12): the passwords people guess first are refused for everyone (12345678, 11223344, password1, qwerty…)
  if (isCommonPassword(password)) return { en: 'This password is one of the first ones people guess: choose another', ar: 'الباسورد ده من أول اللي الناس بتجرّبه: اختار غيره' }
  return null
}

const COMMON = new Set(['password', 'password1', 'password123', 'passw0rd', 'qwerty', 'qwerty123', 'qwertyuiop', 'asdfghjkl', 'iloveyou', 'technova', 'technova1', 'technova123', 'admin123', 'welcome1', 'abc12345', 'abcd1234', 'aa123456', 'a1234567', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'egypt123', 'mohamed123', 'ahmed123'])

/** A run of digits / letters going up or down (12345678, 87654321, abcdefgh), two halves the same (12341234), pairs (11223344), or a known one. */
export function isCommonPassword(password: string): boolean {
  const p = password.toLowerCase()
  if (COMMON.has(p)) return true
  const codes = [...p].map((c) => c.charCodeAt(0))
  const step = (d: number) => codes.every((c, i) => i === 0 || c - codes[i - 1] === d)
  if (p.length >= 4 && (step(1) || step(-1))) return true
  if (p.length % 2 === 0 && p.slice(0, p.length / 2) === p.slice(p.length / 2)) return true
  if (/^(\d)\1(\d)\2(\d)\3(\d)\4$/.test(p) || /^(\d\d)\1+$/.test(p)) return true
  return false
}

/** A spreadsheet cell that starts like a formula is written as text, so a typed "=HYPERLINK(...)" never runs. */
export function safeCell(v: unknown): string {
  const s = String(v ?? '')
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}
