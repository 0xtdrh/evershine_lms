/** S2748 — the lesson plan tied to the rest of the system: pure rules. Server side: ./links.ts. Tests: tests/lesson-plan-links.test.ts. */
import { normName } from '@/lib/data-exchange/parse'
import { isTeamPart, PART_LABEL, type LessonPlan, type PartLog } from './rules'

type Log = Pick<PartLog, 'partId' | 'status' | 'reason'>
/** One part a family may read: never the instructor's words, his notes or a reason. */
export interface TaughtPart { title: string; titleEn: string; icon: string; student: string; steps: string; code: string; blockIds: string[] }
/** What was really done in the class, in the plan's order (skipped, never opened and «added» parts are left out). */
export function taughtParts(plan: LessonPlan, logs: Log[]): TaughtPart[] {
  const done = new Set(logs.filter((l) => l.status === 'DONE').map((l) => l.partId))
  return plan.parts.filter((p) => done.has(p.id)).map((p) => ({
    title: p.title || PART_LABEL[p.type][1], titleEn: p.title || PART_LABEL[p.type][0], icon: PART_LABEL[p.type][2], student: p.student,
    steps: isTeamPart(p.type) ? p.steps : '', code: isTeamPart(p.type) ? p.code : '', blockIds: p.blockIds,
  }))
}
/** For the next instructor: the parts of the plan the class did not do, and why. */
export function leftParts(plan: LessonPlan, logs: Log[]): { title: string; titleEn: string; reason: string | null }[] {
  return plan.parts.flatMap((p) => {
    const l = logs.find((x) => x.partId === p.id)
    return l && l.status !== 'SKIPPED' ? [] : [{ title: p.title || PART_LABEL[p.type][1], titleEn: p.title || PART_LABEL[p.type][0], reason: l?.reason ?? null }]
  })
}
/** Two live lessons of the same session on one day (opened again by mistake): the one that did more of the plan tells the day. */
export const fullest = <T extends { done: number }>(rows: T[]): T | null => rows.reduce<T | null>((best, r) => (r.done > (best?.done ?? 0) ? r : best), null)

export interface StockLine { item: string; count: number; have: number | null; short: number }
/** The plan's materials against the shelf. An item the store does not know by this name is not called missing (have = null). */
export function stockLines(needs: { item: string; count: number }[], store: { nameAr: string; nameEn: string; have: number }[]): StockLine[] {
  return needs.map((n) => {
    const k = normName(n.item), s = store.find((x) => normName(x.nameAr) === k || (!!x.nameEn && normName(x.nameEn) === k))
    return { ...n, have: s ? s.have : null, short: s ? Math.max(0, n.count - s.have) : 0 }
  })
}
