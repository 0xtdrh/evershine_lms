/**
 * X02 (owner 29/11): the second parent. «Every family has one mother and one father only, and the children are linked
 * to both.» Pure rules — tests in tests/co-parents.test.ts; server side ./co-parents.ts.
 */

export type ParentRole = 'FATHER' | 'MOTHER' | 'OTHER'

/** Relationship text (English / Arabic, any case) → the parent role. */
export function parentRole(rel: string | null | undefined): ParentRole {
  const r = String(rel ?? '').trim().toLowerCase()
  if (['father', 'dad', 'أب', 'الأب', 'اب', 'الاب', 'والد'].includes(r)) return 'FATHER'
  if (['mother', 'mom', 'mum', 'أم', 'الأم', 'ام', 'الام', 'والدة'].includes(r)) return 'MOTHER'
  return 'OTHER'
}

export const ROLE_TEXT: Record<'FATHER' | 'MOTHER', { rel: string; en: string; ar: string }> = {
  FATHER: { rel: 'Father', en: 'Father', ar: 'الأب' },
  MOTHER: { rel: 'Mother', en: 'Mother', ar: 'الأم' },
}

/** The role the second parent takes, from the first one's role (a guardian who is neither chooses). */
export function otherRole(first: ParentRole): 'FATHER' | 'MOTHER' | null {
  return first === 'FATHER' ? 'MOTHER' : first === 'MOTHER' ? 'FATHER' : null
}

/** Max family accounts on one child (a mother + a father). */
export const MAX_PARENTS = 2

/**
 * Can a parent with `role` be added to a child who already has these parents?
 * Owner: one mother and one father only; never a third account.
 */
export interface AddCheck { ok: boolean; code?: 'ALREADY_LINKED' | 'ROLE_TAKEN' | 'FULL'; message?: string }
export function canAddParent(existing: { id: string; relationship: string | null }[], role: 'FATHER' | 'MOTHER', newGuardianId?: string): AddCheck {
  const others = existing.filter((g) => g.id !== newGuardianId)
  if (newGuardianId && existing.some((g) => g.id === newGuardianId)) return { ok: false, code: 'ALREADY_LINKED', message: 'Already linked to this child · مربوط بالطفل ده خلاص' }
  if (others.some((g) => parentRole(g.relationship) === role)) {
    const t = ROLE_TEXT[role]
    return { ok: false, code: 'ROLE_TAKEN', message: `This child already has a ${t.en.toLowerCase()} account · الطفل ده عنده حساب ${t.ar} خلاص` }
  }
  if (others.length >= MAX_PARENTS) return { ok: false, code: 'FULL', message: 'This child already has two parent accounts (a mother and a father) · الطفل ده عنده حسابين خلاص (أم وأب)' }
  return { ok: true }
}

/** Phone as stored (01xxxxxxxxx) for comparing an invite with the person who opens it. */
export function samePhone(a: string | null | undefined, b: string | null | undefined) {
  const n = (s: string | null | undefined) => {
    let d = String(s ?? '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '')
    if (d.startsWith('0020')) d = d.slice(4)
    else if (d.startsWith('20') && d.length === 12) d = d.slice(2)
    if (d.length === 10 && d.startsWith('1')) d = `0${d}`
    return d
  }
  return !!n(a) && n(a) === n(b)
}

export const INVITE_DAYS = 7
