/**
 * Schools part و (owner 16/12 answers 6, 9, 10, 11): the body's own instructor (a school / nursery teacher teaching TechNova's
 * curriculum). Pure rules — tested in tests/schools-f.test.ts; the database side is in ./body-teacher-engine.ts.
 *  - she teaches only her own body's groups;
 *  - only levels she holds a qualification for (track, course or level) — «شهادة التأهيل الأول، من غير سماح»;
 *  - TechNova never pays her (no salary, no per-session, no allowance) — see employment periods in the pay code.
 */

export interface Qualification { trackId: string | null; subjectId: string | null; levelId: string | null }
export interface LevelRef { id: string; subjectId: string | null; trackId: string | null }

/** Does one of her qualifications cover this level (the level itself, its course or its track)? */
export function qualifiedFor(quals: Qualification[], level: LevelRef): boolean {
  return quals.some((q) => (q.levelId && q.levelId === level.id) || (!q.levelId && q.subjectId && q.subjectId === level.subjectId) || (!q.levelId && !q.subjectId && q.trackId && q.trackId === level.trackId))
}

/** «EN · AR» reason she may not teach this group, or null. A TechNova instructor (no body) is never refused here. */
export function bodyTeacherProblem(t: { partnerId: string | null; quals: Qualification[] }, group: { partnerId: string | null; level: LevelRef | null }): string | null {
  if (!t.partnerId) return null
  if (group.partnerId !== t.partnerId) return 'A partner’s instructor teaches only her own body’s groups · مدرّسة الجهة بتدرّس في جروبات جهتها بس'
  if (!group.level) return 'Set the group’s level first · حدّد مستوى الجروب الأول'
  if (!qualifiedFor(t.quals, group.level)) return 'She needs a TechNova qualification certificate for this level first · محتاجة شهادة تأهيل من TechNova للمستوى ده الأول'
  return null
}

/** S2580: the running groups an instructor would be left holding outside the body she is being given to (names, for the question). Pure. */
export function groupsLeftOutside(groups: { name: string; partnerId: string | null }[], bodyPartnerId: string | null | undefined): string[] {
  if (!bodyPartnerId) return []
  return [...new Set(groups.filter((g) => g.partnerId !== bodyPartnerId).map((g) => g.name))]
}

/** The body's instructor is never paid by TechNova: the employment periods the pay code reads. */
export function bodyPeriods<T extends { employer: string; kind: string; fromDate: Date; toDate: Date | null }>(periods: T[], partnerId: string | null | undefined): T[] {
  if (!partnerId) return periods
  return [{ employer: 'PARTNER', kind: 'TEACHER', fromDate: new Date(0), toDate: null } as T]
}

/** What the body may do when its own instructor is away (the deal says which are allowed; none set = all). */
export const ABSENCE_OPTIONS = ['BODY_SUB', 'OUR_SUB', 'MAKEUP', 'ONLINE', 'CANCEL'] as const
export type AbsenceOption = (typeof ABSENCE_OPTIONS)[number]
export const ABSENCE_LABELS: Record<AbsenceOption, { en: string; ar: string }> = {
  BODY_SUB: { en: 'Another qualified teacher of ours (the body)', ar: 'مدرّسة تانية معتمدة من عندنا' },
  OUR_SUB: { en: 'A TechNova instructor (charged to the body — deal piece «per covered session»)', ar: 'مدرب من TechNova (بيتحسب على الجهة — قطعة «على كل حصة غطّاها مدربنا»)' },
  MAKEUP: { en: 'A makeup session later', ar: 'حصة تعويضية بعدين' },
  ONLINE: { en: 'Online / recorded session', ar: 'حصة أونلاين / متسجّلة' },
  CANCEL: { en: 'Cancel (taken off the account)', ar: 'إلغاء ويتخصم من الحساب' },
}
export const isAbsenceOption = (v: unknown): v is AbsenceOption => (ABSENCE_OPTIONS as readonly string[]).includes(v as string)
/** The options the deal allows (empty / missing = every option). */
export function allowedAbsence(dealOptions: unknown): AbsenceOption[] {
  const list = Array.isArray(dealOptions) ? dealOptions.filter(isAbsenceOption) : []
  return list.length ? list : [...ABSENCE_OPTIONS]
}

/** S1117 (pure): distinct group + day where the group's own instructor is the body's and the session was taught by one of ours. */
export function coverCount(rows: { groupId: string; day: string; by: string | null }[], bodyGroups: Set<string>, ours: Set<string>): number {
  const keys = new Set<string>()
  for (const r of rows) if (r.by && bodyGroups.has(r.groupId) && ours.has(r.by)) keys.add(`${r.groupId}|${r.day}`)
  return keys.size
}
