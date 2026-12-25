/**
 * S1921 / S1924: a game after it is made — tried by the children of one group before it is published (a switch), and watched
 * after it: too hard, or opened and left by many children → it asks for a review by itself. Numbers only, never names.
 */
import { prisma } from '@/lib/prisma'
import { gameFlag, leftPct, solvedPct, type GameFlag, type GameNumbers } from './review-rules'

/** the one trial game waiting for this child (his active group is trying it and he has not played it yet) */
export async function trialGameOf(studentId: string) {
  const games = await prisma.dailyGame.findMany({ where: { status: 'TRIAL', trialGroupId: { not: null } }, orderBy: { updatedAt: 'asc' } })
  if (!games.length) return null
  const [mine, played] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE', classSectionId: { in: games.map((g) => g.trialGroupId!) } }, select: { classSectionId: true } }),
    prisma.dailyPlay.findMany({ where: { studentId, gameId: { in: games.map((g) => g.id) } }, select: { gameId: true } }),
  ])
  return games.find((g) => mine.some((m) => m.classSectionId === g.trialGroupId) && !played.some((p) => p.gameId === g.id)) ?? null
}

type Raw = { gameId: string; n: bigint | number; ok: bigint | number | null; ms: number | null }
/** the last 30 days of every game (from the last «I reviewed it» on) */
export async function gameNumbers(): Promise<Map<string, GameNumbers>> {
  const since = new Date(Date.now() - 30 * 86_400_000)
  const [plays, opens] = await Promise.all([
    prisma.$queryRaw<Raw[]>`SELECT p.gameId, COUNT(*) n, SUM(p.correct) ok, AVG(p.ms) ms FROM DailyPlay p JOIN DailyGame g ON g.id = p.gameId WHERE p.flag IS NULL AND p.createdAt >= GREATEST(${since}, COALESCE(g.reviewedAt, ${since})) GROUP BY p.gameId`,
    prisma.$queryRaw<{ gameId: string; n: bigint | number }[]>`SELECT o.gameId, COUNT(*) n FROM DailyOpen o JOIN DailyGame g ON g.id = o.gameId WHERE o.createdAt >= GREATEST(${since}, COALESCE(g.reviewedAt, ${since})) GROUP BY o.gameId`,
  ])
  const out = new Map<string, GameNumbers>()
  for (const p of plays) out.set(p.gameId, { opened: 0, played: Number(p.n), solved: Number(p.ok ?? 0), avgSeconds: p.ms == null ? null : Math.round(Number(p.ms) / 1000) })
  for (const o of opens) out.set(o.gameId, { ...(out.get(o.gameId) ?? { played: 0, solved: 0, avgSeconds: null }), opened: Number(o.n) })
  return out
}
export type Health = GameNumbers & { leftPct: number | null; solvedPct: number | null; flag: GameFlag | null }
export const healthOf = (n: GameNumbers | undefined, status: string): Health => {
  const x = n ?? { opened: 0, played: 0, solved: 0, avgSeconds: null }
  return { ...x, leftPct: leftPct(x), solvedPct: solvedPct(x), flag: status === 'PUBLISHED' ? gameFlag(x) : null }
}
/** how many different children tried a trial game (also the fast ones: they tried it) */
export async function trialCounts(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map()
  const rows = await prisma.dailyPlay.groupBy({ by: ['gameId', 'studentId'], where: { gameId: { in: ids } } })
  const out = new Map<string, number>()
  for (const r of rows) out.set(r.gameId, (out.get(r.gameId) ?? 0) + 1)
  return out
}
/** «your work today»: games sent for review + published games that need a second look */
export async function gamesToReview(): Promise<number> {
  const [waiting, live, numbers] = await Promise.all([
    prisma.dailyGame.count({ where: { status: 'REVIEW' } }),
    prisma.dailyGame.findMany({ where: { status: 'PUBLISHED' }, select: { id: true } }),
    gameNumbers(),
  ])
  return waiting + live.filter((g) => healthOf(numbers.get(g.id), 'PUBLISHED').flag).length
}
