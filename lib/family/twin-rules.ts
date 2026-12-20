/**
 * X01 (20/12): one child written in two family accounts (the mother's and the father's). Pure rules, tests/family-twins.test.ts.
 * The two accounts often write the family name in another way, so the same first name + the same birth date is enough to ASK
 * about; linking is always a person's decision, except between two accounts already joined as mother + father.
 */
import { duplicateLevel, normName, type ExistingStudent, type NewStudent } from '@/lib/students/duplicates'

export type TwinLevel = 'SURE' | 'LIKELY'
const day = (d: string | Date | null | undefined) => { const x = d ? new Date(d) : null; return x && !Number.isNaN(x.getTime()) ? x.toISOString().slice(0, 10) : '' }

/** The same first name and the same birth date. */
export const sameNameAndBirth = (a: { firstName: string; dateOfBirth?: string | Date | null }, b: { firstName: string; dateOfBirth?: string | Date | null }) =>
  !!normName(a.firstName) && normName(a.firstName) === normName(b.firstName) && !!day(a.dateOfBirth) && day(a.dateOfBirth) === day(b.dateOfBirth)

export function twinLevel(mine: NewStudent, other: ExistingStudent): TwinLevel | null {
  const l = duplicateLevel(mine, other)
  if (l === 'SURE' || l === 'LIKELY') return l
  return sameNameAndBirth(mine, other) ? 'LIKELY' : null
}
