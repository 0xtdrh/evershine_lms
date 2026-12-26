/** S2795: the study-days board — one square for each day of the last weeks. Pure (tests/study-days.test.ts). */
export const WEEKS = 12
/** less than this on the platform is a glance, not a study day */
export const STUDY_SECONDS = 180
export interface DayIn { seconds: number; session: boolean }
export interface DayCell { day: string; minutes: number; session: boolean; /** 0 nothing · 1 a little · 2 · 3 a lot */ level: 0 | 1 | 2 | 3; future: boolean }
export interface StudyBoard { cells: DayCell[]; days: number; minutes: number; sessions: number; week: number }

export const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** the Saturday that opens the week of this day (our week: Saturday → Friday) */
export const weekStart = (d: string) => addDay(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 1) % 7))
export const firstDay = (today: string, weeks = WEEKS) => addDay(weekStart(today), -7 * (weeks - 1))
const levelOf = (d: DayIn): DayCell['level'] => (d.seconds >= 30 * 60 ? 3 : d.session || d.seconds >= 10 * 60 ? 2 : d.seconds >= STUDY_SECONDS ? 1 : 0)

export function studyBoard(rows: Map<string, DayIn>, today: string, weeks = WEEKS): StudyBoard {
  const from = firstDay(today, weeks), thisWeek = weekStart(today)
  const cells = Array.from({ length: weeks * 7 }, (_, i): DayCell => {
    const day = addDay(from, i), d = rows.get(day) ?? { seconds: 0, session: false }
    return { day, minutes: Math.round(d.seconds / 60), session: d.session, level: day > today ? 0 : levelOf(d), future: day > today }
  })
  const on = cells.filter((c) => c.level > 0)
  return { cells, days: on.length, minutes: on.reduce((t, c) => t + c.minutes, 0), sessions: on.filter((c) => c.session).length, week: on.filter((c) => c.day >= thisWeek).length }
}
