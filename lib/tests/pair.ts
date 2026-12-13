/**
 * Two tests as one (owner 13/12): «which track?» then «which level?», before the family chooses a course. Pure, tested.
 * The level test of a course = a published LEVEL test whose results point to that course (by its page or its levels);
 * none = a general one (its results name no course); none of those = the child starts at level 1 with no second part.
 */
import type { TestOutcome, TestSettings } from './rules'

export interface LevelTestRow { slug: string; outcomes: Pick<TestOutcome, 'courseSlug' | 'levelId'>[]; settings: Pick<TestSettings, 'minAge' | 'maxAge'> }

export const ageFits = (s: Pick<TestSettings, 'minAge' | 'maxAge'>, age: number | null) => age == null || ((s.minAge == null || age >= s.minAge) && (s.maxAge == null || age <= s.maxAge))

export function pickLevelTest(tests: LevelTestRow[], course: { slug: string; levelIds: string[] }, age: number | null): string | null {
  const fit = tests.filter((t) => ageFits(t.settings, age))
  const own = fit.find((t) => t.outcomes.some((o) => o.courseSlug === course.slug || (!!o.levelId && course.levelIds.includes(o.levelId))))
  return (own ?? fit.find((t) => t.outcomes.length > 0 && t.outcomes.every((o) => !o.courseSlug && !o.levelId)))?.slug ?? null
}

/** Where a level result puts the child inside this course (1 = the first level); null = the result says nothing about it. */
export function startAt(levelId: string | null | undefined, levelIds: string[]): number | null {
  const i = levelId ? levelIds.indexOf(levelId) : -1
  return i < 0 ? null : i + 1
}

/** A track result that names no course = the track made for the child's age (the tracks are split by age). */
export function courseByAge(rows: { slug: string; minAge: number | null; maxAge: number | null }[], age: number | null): string | null {
  if (age == null) return null
  const fit = rows.filter((r) => (r.minAge != null || r.maxAge != null) && ageFits(r, age))
  return fit.sort((a, b) => (b.minAge ?? 0) - (a.minAge ?? 0))[0]?.slug ?? null
}

/** «novabuilder» is the start of «Nova Builders». */
export const trackIs = (name: string, start: string) => name.toLowerCase().replace(/[^a-z]/g, '').startsWith(start)
