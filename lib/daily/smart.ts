/**
 * N2 pure rules (docs/design-N2.md): Elo for the child per skill and for each game (S1940), Leitner boxes for weak skills
 * (S1941), picking the game nearest the child's level, play days (S2101), the monthly report numbers (S1808 / S1821).
 * No database here — the engine stores the states and the day's list.
 */
import { SKILLS, dayIndex, rng, shuffle, type DailySettings, type Skill } from './rules'

export const START = 1000
/** chess-style update: a right answer on a hard game moves the child up more; the game moves the other way, slower */
export function elo(child: number, game: number, correct: boolean, kChild = 32, kGame = 12) {
  const expect = 1 / (1 + 10 ** ((game - child) / 400))
  const s = correct ? 1 : 0
  const clamp = (n: number) => Math.round(Math.max(400, Math.min(2400, n)))
  return { child: clamp(child + kChild * (s - expect)), game: clamp(game - kGame * (s - expect)), expect }
}

/** Leitner: right = next box (max 5), wrong = box 1; the skill comes back after 1 / 2 / 4 / 8 / 16 days */
export const GAPS = [1, 2, 4, 8, 16] as const
export function leitner(box: number, correct: boolean, day: string) {
  const b = correct ? Math.min(5, Math.max(1, box) + 1) : 1
  const due = new Date(`${day}T00:00:00Z`); due.setUTCDate(due.getUTCDate() + GAPS[b - 1])
  return { box: b, dueDay: due.toISOString().slice(0, 10) }
}

/** the starting rating of a game from its difficulty 1–5 (until children have played it) */
export const gameStart = (difficulty: number) => START + (Math.max(1, Math.min(5, difficulty)) - 3) * 150

/** S2101: is there a game on this day? (0 = Sunday … 6 = Saturday; empty list = every day) */
export const playDay = (day: string, days: number[]) => !days.length || days.includes(new Date(`${day}T00:00:00Z`).getUTCDay())

export type SmartGame = { id: string; skill: string; ageMin: number; ageMax: number; rating: number }
export type SkillState = { skill: string; rating: number; box: number; dueDay: string }

/**
 * the day's list: the skill of the day (in turn, S1793), the game of that skill nearest the child's level (a little above it,
 * so it stretches), then the extras — a weak skill that is due comes first (Leitner), the rest by the seed.
 */
export function pickSmart(games: SmartGame[], age: number, day: string, childId: string, s: DailySettings, states: SkillState[]): { today: string | null; extras: string[] } {
  const fit = games.filter((g) => age >= g.ageMin && age <= g.ageMax)
  if (!fit.length) return { today: null, extras: [] }
  const r = rng(`${childId}:${day}`)
  const order = (s.skillOrder.length ? s.skillOrder : SKILLS).filter((k) => fit.some((g) => g.skill === k))
  const skill = order.length ? order[dayIndex(day) % order.length] : fit[0].skill
  const levelOf = (k: string) => states.find((x) => x.skill === k)?.rating ?? START
  const nearest = (pool: SmartGame[], k: string) => {
    const aim = levelOf(k) + 50
    const best = Math.min(...pool.map((g) => Math.abs(g.rating - aim)))
    const close = pool.filter((g) => Math.abs(g.rating - aim) <= best + 60)
    return r.pick(close)
  }
  const pool = fit.filter((g) => g.skill === skill)
  const today = (pool.length ? nearest(pool, skill) : r.pick(fit)).id
  const due = states.filter((x) => x.box <= 2 && x.dueDay <= day && x.skill !== skill).sort((a, b) => a.box - b.box || a.rating - b.rating)
  const extras: string[] = []
  for (const d of due) {
    if (extras.length >= s.extraGames) break
    const p = fit.filter((g) => g.skill === d.skill && g.id !== today && !extras.includes(g.id))
    if (p.length) extras.push(nearest(p, d.skill).id)
  }
  for (const g of shuffle(fit.filter((x) => x.id !== today && !extras.includes(x.id)), r)) {
    if (extras.length >= s.extraGames) break
    extras.push(g.id)
  }
  return { today, extras }
}

/** level 1–4 from the Elo rating (shown to the family; the number itself stays inside) */
export const levelOfRating = (n: number, plays: number) => (plays === 0 ? 0 : n < 950 ? 1 : n < 1100 ? 2 : n < 1250 ? 3 : 4)

export type MonthPlay = { day: string; skill: string; correct: boolean }
/** S1808 / S1821: the month in numbers + the two weakest skills to work on next month */
export function monthNumbers(plays: MonthPlay[], states: { skill: string; rating: number; plays: number }[]) {
  const days = new Set(plays.map((p) => p.day)).size
  const right = plays.filter((p) => p.correct).length
  const bySkill = SKILLS.map((k) => {
    const ps = plays.filter((p) => p.skill === k)
    const st = states.find((x) => x.skill === k)
    return { skill: k as Skill, games: ps.length, right: ps.filter((p) => p.correct).length, level: levelOfRating(st?.rating ?? START, st?.plays ?? 0), rating: st?.rating ?? START }
  })
  const tried = bySkill.filter((x) => x.level > 0)
  const focus = [...tried].sort((a, b) => a.rating - b.rating).slice(0, 2).map((x) => x.skill)
  const best = [...tried].sort((a, b) => b.rating - a.rating).slice(0, 2).map((x) => x.skill)
  return { days, games: plays.length, pct: plays.length ? Math.round((right / plays.length) * 100) : 0, bySkill, focus, best }
}

/** what a course gives the child, by its strongest skills (said in the report to a child who is not in a course yet) */
export const SKILL_BENEFIT: Record<Skill, [string, string]> = {
  SEQUENCE: ['programming with Scratch: putting steps in the right order is the heart of it', 'البرمجة بـ Scratch: ترتيب الخطوات هو أساسها'],
  PATTERNS: ['coding loops and repeating shapes', 'التكرار في البرمجة والأشكال اللي بتتكرر'],
  DEBUG: ['fixing programs and robots that do not work', 'تصليح البرامج والروبوتات اللي مش شغالة'],
  LOGIC: ['if-then decisions in programs and robots', 'قرارات «لو… يبقى…» في البرامج والروبوتات'],
  SPATIAL: ['3D design and building robots', 'التصميم ثلاثي الأبعاد وبناء الروبوتات'],
  MEMORY: ['remembering commands while building bigger projects', 'حفظ الأوامر وهو بيبني مشاريع أكبر'],
  ESTIMATE: ['measuring and sensors in electronics', 'القياس والحساسات في الإلكترونيات'],
  PLANNING: ['planning a whole project from the idea to the end', 'تخطيط مشروع كامل من الفكرة للآخر'],
  FOCUS: ['long building sessions in robotics', 'حصص البناء الطويلة في الروبوتات'],
  DECOMPOSE: ['splitting a big project into small parts — what engineers do', 'تقسيم المشروع الكبير لأجزاء صغيرة — زي المهندسين'],
}
