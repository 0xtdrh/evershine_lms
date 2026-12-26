/** S2772 course ratings — pure (tests/course-rating.test.ts). */
import { textProblems } from '@/lib/community/rules'

export type Stage = 'HALF' | 'END'
/** A group is asked half-way only (its end has the level survey); a recorded course half-way and at the end. Never twice for one level. */
export function stageDue(f: { recorded: boolean; done: number; total: number; rated: Stage[] }): Stage | null {
  if (f.total < 2 || f.done <= 0) return null
  if (f.recorded && f.done >= f.total) return f.rated.includes('END') ? null : 'END'
  if (f.done >= f.total) return null // too late for «half-way»
  return f.done * 2 >= f.total && !f.rated.length ? 'HALF' : null
}
export const isLow = (stars: number) => stars <= 2
/** may the team ask the family to show it? */
export const canAsk = (r: { stars: number; comment: string | null; publicState: string | null }) => r.stars >= 4 && (r.comment ?? '').trim().length >= 5 && !r.publicState
/** shown = the team chose it AND the family said yes */
export const isPublic = (r: { publicState: string | null; familyOk: boolean | null }) => r.publicState === 'SHOWN' && r.familyOk === true
/** the words everybody reads: no names, phone or links; only the family's own words made shorter */
export function publicTextProblem(text: string, names: string[]): 'SHORT' | 'CONTACT' | 'NAME' | null {
  const t = text.trim()
  if (t.length < 5) return 'SHORT'
  if (textProblems(t).length) return 'CONTACT'
  return names.some((n) => n.trim().length > 2 && t.split(/[\s.,،!؟?:()«»"]+/).includes(n.trim())) ? 'NAME' : null
}
export const average = (stars: number[]) => (stars.length ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 : null)
