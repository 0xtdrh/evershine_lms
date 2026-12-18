/**
 * S1131 (owner 18/12: «كل فصل او كل الفصول تاخد برنامج معين للمدرسة»): a partner programme's plan — which level each
 * school year (grade) takes. Grade «ALL» = every class of the programme. Pure (no database).
 */
export interface PlanRow { grade: string; levelId: string }
export const ALL_GRADES = 'ALL'
export const MAX_PLAN_ROWS = 30

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

/** Clean what the screen sent: real rows only, a grade once, at most 30. Returns the rows or a «EN · AR» problem. */
export function cleanPlan(raw: unknown): { rows: PlanRow[] } | { problem: string } {
  if (raw === null || raw === undefined) return { rows: [] }
  if (!Array.isArray(raw)) return { problem: 'The plan is not a list · الخطة مش قايمة' }
  const rows: PlanRow[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    const grade = typeof (r as PlanRow)?.grade === 'string' ? (r as PlanRow).grade.trim().replace(/\s+/g, ' ').slice(0, 40) : ''
    const levelId = typeof (r as PlanRow)?.levelId === 'string' ? (r as PlanRow).levelId.trim().slice(0, 40) : ''
    if (!grade && !levelId) continue
    if (!grade) return { problem: 'Write the school year of each row · اكتب الصف في كل سطر' }
    if (!levelId) return { problem: `Choose the level of «${grade}» · اختار مستوى «${grade}»` }
    if (seen.has(norm(grade))) return { problem: `«${grade}» is written twice · «${grade}» مكتوب مرتين` }
    seen.add(norm(grade))
    rows.push({ grade: grade.toUpperCase() === ALL_GRADES ? ALL_GRADES : grade, levelId })
  }
  if (rows.length > MAX_PLAN_ROWS) return { problem: `At most ${MAX_PLAN_ROWS} school years · ${MAX_PLAN_ROWS} صف بالكتير` }
  return { rows }
}

export const asPlan = (raw: unknown): PlanRow[] => {
  const c = cleanPlan(raw)
  return 'rows' in c ? c.rows : []
}

/** The level a class of this grade takes: its own row, else the «ALL» row, else none. */
export function levelFor(plan: PlanRow[], grade: string | null | undefined): string | null {
  const g = grade ? norm(grade) : ''
  return (g ? plan.find((r) => norm(r.grade) === g)?.levelId : undefined) ?? plan.find((r) => r.grade === ALL_GRADES)?.levelId ?? null
}

/** A plan with rows limits the levels of its classes to the plan's levels; an empty plan = free choice. */
export function levelAllowed(plan: PlanRow[], levelId: string | null | undefined): boolean {
  return !plan.length || !levelId || plan.some((r) => r.levelId === levelId)
}

/** What «apply to every class» does with one class: set its level, leave it (already right / no row), or skip (it started). */
export type ApplyStep = 'SET' | 'SAME' | 'NO_ROW' | 'STARTED'
export function applyStep(plan: PlanRow[], g: { grade: string | null; levelId: string | null; started: boolean }): { step: ApplyStep; levelId: string | null } {
  const want = levelFor(plan, g.grade)
  if (!want) return { step: 'NO_ROW', levelId: null }
  if (want === g.levelId) return { step: 'SAME', levelId: want }
  if (g.started) return { step: 'STARTED', levelId: want }
  return { step: 'SET', levelId: want }
}

const squash = (s: string) => s.toLowerCase().replace(/[\s\-_/.()«»"']+/g, '')
/**
 * S1131 (class lists): guess a class's school year from its name — the longest year of the plan written inside the name
 * («KG1-A» → «KG1», «Grade 3 B» → «Grade 3»); none → null (then the «ALL» row, if any, decides).
 */
export function guessGrade(plan: PlanRow[], className: string): string | null {
  const name = squash(className)
  if (!name) return null
  const hits = plan.filter((r) => r.grade !== ALL_GRADES && squash(r.grade) && name.includes(squash(r.grade)))
  return hits.sort((a, b) => squash(b.grade).length - squash(a.grade).length)[0]?.grade ?? null
}
