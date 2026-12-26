/**
 * N1 Nova Daily engine (docs/design-N1.md): the child's day (game of the day + extras, rounds without the key), playing a game
 * (graded on the server from the same seed, once per game a day, too fast = not counted), streak + skills, the games library
 * (draft → review → published), settings `daily.settings`. Nothing while the module `novaDaily` is off.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { SKILLS, TEMPLATES, cleanSettings, dataSchemaOf, grade, makeRound, skillLevel, streakDays, type DailySettings, type Round, type Skill, type Template } from './rules'
import { trialGameOf } from './trial'
import { elo, gameStart, leitner, levelOfRating, pickSmart, playDay, START } from './smart'

export async function dailyOn() {
  const { isModuleOn } = await import('@/lib/platform/settings')
  return isModuleOn('novaDaily')
}
export const dailySettings = async () => cleanSettings(await getSetting('daily.settings', {}))
export async function saveDailySettings(v: unknown, userId: string) {
  const s = cleanSettings(v)
  await setSetting('daily.settings', s, userId)
  return s
}

const ageOf = (dob: Date | null | undefined) => (dob ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 86_400_000)) : 8)

/** may this child play? enrolled (an ACTIVE group) or, when the setting allows, any child of a family account */
export async function mayPlay(studentId: string, s?: DailySettings): Promise<boolean> {
  const set = s ?? (await dailySettings())
  if (set.whoPlays.family) return true
  if (set.whoPlays.enrolled && (await prisma.studentEnrollment.count({ where: { studentId, status: 'ACTIVE' } })) > 0) return true
  // N3: a free trial or a bought period (kept even if selling is switched off later)
  return (await import('./sales')).hasSub(studentId)
}

const seedOf = (studentId: string, day: string, gameId: string) => `${studentId}:${day}:${gameId}`

/** N2 S1942: the day's list is chosen once (smart pick, S1940 / S1941) and kept, so playing never changes it */
export async function todayList(studentId: string, day: string, s: DailySettings): Promise<{ today: string | null; extras: string[] }> {
  const kept = await prisma.dailyDayPick.findUnique({ where: { studentId_day: { studentId, day } } })
  if (kept) return { today: kept.todayId, extras: (kept.extras as string[]) ?? [] }
  const [st, games, states] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true } }),
    prisma.dailyGame.findMany({ where: { status: 'PUBLISHED' }, select: { id: true, skill: true, ageMin: true, ageMax: true, rating: true, plays: true, difficulty: true } }),
    prisma.dailySkillState.findMany({ where: { studentId } }),
  ])
  const pick = pickSmart(games.map((g) => ({ ...g, rating: g.plays ? g.rating : gameStart(g.difficulty) })), ageOf(st?.dateOfBirth), day, studentId, s, states)
  if (!pick.today) return pick // no game for this age yet: nothing kept, a game published later still shows today
  try {
    await prisma.dailyDayPick.create({ data: { studentId, day, todayId: pick.today, extras: pick.extras } })
    return pick
  } catch {
    const again = await prisma.dailyDayPick.findUnique({ where: { studentId_day: { studentId, day } } })
    return again ? { today: again.todayId, extras: (again.extras as string[]) ?? [] } : pick
  }
}

/** N2: move the child's level in the skill and the game's rating (only graded plays that are not flagged) */
async function learnFrom(studentId: string, g: { id: string; skill: string; rating: number; plays: number; difficulty: number }, correct: boolean, day: string) {
  const st = await prisma.dailySkillState.findUnique({ where: { studentId_skill: { studentId, skill: g.skill } } })
  const e = elo(st?.rating ?? START, g.plays ? g.rating : gameStart(g.difficulty), correct)
  const l = leitner(st?.box ?? 1, correct, day)
  await prisma.dailySkillState.upsert({
    where: { studentId_skill: { studentId, skill: g.skill } },
    create: { studentId, skill: g.skill, rating: e.child, box: l.box, dueDay: l.dueDay, plays: 1 },
    update: { rating: e.child, box: l.box, dueDay: l.dueDay, plays: { increment: 1 } },
  })
  await prisma.dailyGame.update({ where: { id: g.id }, data: { rating: e.game, plays: { increment: 1 } } })
}

export type DayGame = { id: string; titleAr: string; titleEn: string; skill: string; template: string; extra: boolean; played: null | { correct: boolean; score: number; max: number; flag: string | null }; round: Round | null; imageId: string | null; voiceId: string | null; trial?: boolean }

/** the child's day: rounds WITHOUT the key; played ones show their result */
export async function myDay(studentId: string) {
  if (!(await dailyOn())) return null
  const s = await dailySettings()
  if (!(await mayPlay(studentId, s))) return { allowed: false as const }
  const day = cairoToday()
  if (!playDay(day, s.days)) return { allowed: true as const, rest: true as const, day, games: [] as DayGame[], ...(await progress(studentId, s)) }
  const { today, extras } = await todayList(studentId, day, s)
  const ids = [today, ...extras].filter(Boolean) as string[]
  const [games, plays] = await Promise.all([
    prisma.dailyGame.findMany({ where: { id: { in: ids } } }),
    prisma.dailyPlay.findMany({ where: { studentId, day, gameId: { in: ids } } }),
  ])
  const list: DayGame[] = ids.map((id) => {
    const g = games.find((x) => x.id === id)!
    const p = plays.find((x) => x.gameId === id)
    return {
      id, titleAr: g.titleAr, titleEn: g.titleEn, skill: g.skill, template: g.template, extra: id !== today,
      played: p ? { correct: p.correct, score: p.score, max: p.max, flag: p.flag } : null,
      round: p ? null : makeRound(g.template as Template, g.data, g.difficulty, seedOf(studentId, day, id)).round, imageId: g.imageId, voiceId: g.voiceId,
    }
  })
  // S1921: his group is trying a new game — one more on the list, until he plays it
  const t = await trialGameOf(studentId)
  if (t) list.push({ id: t.id, titleAr: t.titleAr, titleEn: t.titleEn, skill: t.skill, template: t.template, extra: true, trial: true, played: null, imageId: t.imageId, voiceId: t.voiceId, round: makeRound(t.template as Template, t.data, t.difficulty, seedOf(studentId, day, t.id)).round })
  return { allowed: true as const, day, games: list, share: await gymOpen(), ...(await progress(studentId, s)) }
}

/** S2776: the shared puzzle card leads to the open page — only while that page is open */
const gymOpen = async () => (await (await import('./sales')).salesSettings()).on
const inToday = async (studentId: string, gameId: string, day: string, s: DailySettings) => {
  const { today, extras } = await todayList(studentId, day, s)
  return gameId === today || extras.includes(gameId) || (await trialGameOf(studentId))?.id === gameId
}
/** S1924: he opened the game (counted once a day) */
export async function opened(studentId: string, gameId: string): Promise<boolean> {
  const s = await dailySettings(), day = cairoToday()
  if (!(await dailyOn()) || !(await mayPlay(studentId, s)) || !playDay(day, s.days) || !(await inToday(studentId, gameId, day, s))) return false
  await prisma.dailyOpen.upsert({ where: { studentId_gameId_day: { studentId, gameId, day } }, create: { studentId, gameId, day }, update: {} }).catch(() => null)
  return true
}

/** play one game of today's list (server grading; once a day) */
export async function play(studentId: string, gameId: string, answer: unknown, ms: number) {
  if (!(await dailyOn())) return { error: 'MODULE_OFF' as const }
  const s = await dailySettings()
  if (!(await mayPlay(studentId, s))) return { error: 'NOT_ALLOWED' as const }
  const day = cairoToday()
  if (!playDay(day, s.days)) return { error: 'NOT_TODAY' as const }
  if (!(await inToday(studentId, gameId, day, s))) return { error: 'NOT_TODAY' as const }
  const g = await prisma.dailyGame.findUnique({ where: { id: gameId } })
  if (!g || !['PUBLISHED', 'TRIAL'].includes(g.status)) return { error: 'NOT_TODAY' as const }
  if (await prisma.dailyPlay.findUnique({ where: { studentId_gameId_day: { studentId, gameId, day } } })) return { error: 'PLAYED' as const }
  const seed = seedOf(studentId, day, gameId)
  const { round, key } = makeRound(g.template as Template, g.data, g.difficulty, seed)
  const r = grade(round, key, answer)
  const flag = ms < s.minSeconds * 1000 ? 'FAST' : null
  const row = await prisma.dailyPlay.create({
    data: { studentId, gameId, day, seed, skill: g.skill, difficulty: g.difficulty, correct: r.correct, score: r.score, max: r.max, ms: Math.max(0, Math.min(3_600_000, Math.round(ms))), flag, answer: (answer ?? null) as never },
  }).catch(() => null)
  if (!row) return { error: 'PLAYED' as const }
  // a game still on trial never moves the child's level
  if (!flag && g.status === 'PUBLISHED') await learnFrom(studentId, g, r.correct, day).catch(() => null)
  if (r.correct && !flag && s.xpPerWin) {
    const { give } = await import('@/lib/nova/engine')
    await give({ studentId, source: 'DAILY', refKey: `DAILY:${row.id}`, xp: s.xpPerWin, day, reason: g.titleAr })
  }
  return { ok: true as const, correct: r.correct, score: r.score, max: r.max, flag, why: r.correct ? null : key.why ?? null, answer: r.correct ? null : key.answer }
}

/** streak + skills (the child compared with itself only) */
export async function progress(studentId: string, s?: DailySettings) {
  const set = s ?? (await dailySettings())
  const plays = await prisma.dailyPlay.findMany({ where: { studentId, flag: null }, orderBy: { createdAt: 'desc' }, take: 400, select: { day: true, skill: true, correct: true, difficulty: true } })
  const streak = streakDays([...new Set(plays.map((p) => p.day))], cairoToday(), set.graceDaysPerWeek, set.days)
  const states = await prisma.dailySkillState.findMany({ where: { studentId } })
  const skills = SKILLS.map((k) => {
    const old = skillLevel(plays.filter((p) => p.skill === k))
    const st = states.find((x) => x.skill === k)
    return { skill: k as Skill, ...old, level: st ? levelOfRating(st.rating, st.plays) : old.level }
  })
  return { streak, skills, total: plays.length }
}

/** parent / staff card */
export async function childSummary(studentId: string) {
  if (!(await dailyOn())) return null
  const s = await dailySettings()
  if (!(await mayPlay(studentId, s))) return null
  const p = await progress(studentId, s)
  const last = await prisma.dailyPlay.findFirst({ where: { studentId }, orderBy: { createdAt: 'desc' }, select: { day: true } })
  return { ...p, lastDay: last?.day ?? null }
}

// ── library ────────────────────────────────────────────────────────────────────────────
export function checkGame(i: { template: string; data: unknown; skill: string; ageMin: number; ageMax: number; difficulty: number; titleAr: string }) {
  const problems: string[] = []
  if (!TEMPLATES.includes(i.template as Template)) problems.push('Unknown template · قالب مش معروف')
  else { const p = dataSchemaOf(i.template as Template).safeParse(i.data); if (!p.success) problems.push(p.error.issues[0]?.message ?? 'Check the data · راجع البيانات') }
  if (!SKILLS.includes(i.skill as Skill)) problems.push('Pick the skill · اختار المهارة')
  if (!(i.ageMin >= 4 && i.ageMax <= 18 && i.ageMin <= i.ageMax)) problems.push('Check the ages · راجع السن')
  if (!(i.difficulty >= 1 && i.difficulty <= 5)) problems.push('Difficulty 1–5 · الصعوبة من 1 لـ 5')
  if (!i.titleAr.trim()) problems.push('Arabic title · العنوان بالعربي')
  return problems
}
/** preview with any seed (staff) — gives the key too, to check the game */
export function previewRound(template: string, data: unknown, difficulty: number, seed: string) {
  return makeRound(template as Template, data, difficulty, seed)
}
