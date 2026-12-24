/**
 * G1 (design docs/design-G1.md) — pure rules of «نوفا» (gamification): ranks, stars, caps, setting layers, badges.
 * No Prisma, no React. Tests: tests/nova-rules.test.ts.
 */
import { z } from 'zod'

export const SOURCES = ['ATTENDANCE', 'HOMEWORK_SUBMIT', 'HOMEWORK_GRADE', 'QUIZ', 'LESSON_DONE', 'VIDEO', 'STAR', 'HELPER', 'PROJECT', 'EVENT', 'CONTEST', 'DAILY', 'CHALLENGE', 'MANUAL'] as const
export type Source = (typeof SOURCES)[number]

const sourceRule = z.object({ on: z.boolean().default(true), xp: z.number().int().min(0).max(1000).default(10), coins: z.number().int().min(0).max(1000).default(0), dayCap: z.number().int().min(0).max(10000).default(0), weekCap: z.number().int().min(0).max(100000).default(0) })
const rank = z.object({ key: z.string().max(30), nameAr: z.string().max(40), nameEn: z.string().max(40), from: z.number().int().min(0), color: z.string().max(20).default('#6366f1'), cheerAr: z.string().max(200).default(''), cheerEn: z.string().max(200).default('') })

export const settingsSchema = z.object({
  sources: z.record(z.enum(SOURCES), sourceRule).default({}),
  /** S2038: ×N inside [from, to] (YYYY-MM-DD) */
  multiplier: z.object({ factor: z.number().min(1).max(5).default(1), from: z.string().default(''), to: z.string().default('') }).default({ factor: 1, from: '', to: '' }),
  ranks: z.array(rank).min(1).max(12).default([
    { key: 'PIONEER', nameAr: 'رائد', nameEn: 'Pioneer', from: 0, color: '#64748b', cheerAr: '', cheerEn: '' },
    { key: 'EXPLORER', nameAr: 'مستكشف', nameEn: 'Explorer', from: 500, color: '#0ea5e9', cheerAr: '', cheerEn: '' },
    { key: 'ENGINEER', nameAr: 'مهندس', nameEn: 'Engineer', from: 1500, color: '#10b981', cheerAr: '', cheerEn: '' },
    { key: 'INVENTOR', nameAr: 'مخترع', nameEn: 'Inventor', from: 3500, color: '#f59e0b', cheerAr: '', cheerEn: '' },
    { key: 'MASTER', nameAr: 'أستاذ نوفا', nameEn: 'Nova Master', from: 7000, color: '#8b5cf6', cheerAr: '', cheerEn: '' },
  ]),
  /** after the last rank: a star every `starEvery` XP; «legend» from `legendStars` stars */
  starEvery: z.number().int().min(100).max(100000).default(1000),
  legendStars: z.number().int().min(1).max(100).default(10),
  coinsDayCap: z.number().int().min(0).max(10000).default(50),
  teacher: z.object({ starsPerSession: z.number().int().min(0).max(5).default(2), helpersPerWeek: z.number().int().min(0).max(20).default(3) }).default({ starsPerSession: 2, helpersPerWeek: 3 }),
  /** S1576 / S2048: at this age or younger the child sees stars and pictures, no numbers */
  youngUpTo: z.number().int().min(3).max(12).default(7),
  /** S2046 */
  parentSees: z.object({ points: z.boolean().default(true), rank: z.boolean().default(true), badges: z.boolean().default(true) }).default({ points: true, rank: true, badges: true }),
  /** S2049: switched off for this scope */
  off: z.boolean().default(false),
})
export type NovaSettings = z.infer<typeof settingsSchema>

export const DEFAULT_SOURCES: Record<Source, { xp: number; coins: number; dayCap: number }> = {
  ATTENDANCE: { xp: 20, coins: 2, dayCap: 0 }, HOMEWORK_SUBMIT: { xp: 15, coins: 1, dayCap: 60 }, HOMEWORK_GRADE: { xp: 10, coins: 1, dayCap: 40 },
  QUIZ: { xp: 10, coins: 1, dayCap: 40 }, LESSON_DONE: { xp: 5, coins: 0, dayCap: 30 }, VIDEO: { xp: 5, coins: 0, dayCap: 30 },
  STAR: { xp: 30, coins: 5, dayCap: 0 }, HELPER: { xp: 20, coins: 3, dayCap: 0 }, PROJECT: { xp: 40, coins: 5, dayCap: 0 },
  EVENT: { xp: 50, coins: 5, dayCap: 0 }, CONTEST: { xp: 80, coins: 10, dayCap: 0 }, DAILY: { xp: 10, coins: 1, dayCap: 30 }, CHALLENGE: { xp: 50, coins: 5, dayCap: 0 }, MANUAL: { xp: 0, coins: 0, dayCap: 0 },
}
export const PRESETS = { CALM: 0.6, MEDIUM: 1, LIVELY: 1.5 } as const

/** S2026: company ← place ← track / group ← child; the most specific wins, key by key (deep for objects, whole for arrays) */
export function layer(base: unknown, ...over: unknown[]): NovaSettings {
  const merge = (a: unknown, b: unknown): unknown => {
    if (b === undefined) return a
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      const out: Record<string, unknown> = { ...(a as Record<string, unknown>) }
      for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = merge(out[k], v)
      return out
    }
    return b
  }
  const all = over.reduce((acc, o) => merge(acc, o ?? {}), base ?? {})
  const p = settingsSchema.safeParse(all)
  return p.success ? p.data : settingsSchema.parse({})
}
/** S2028: a layer with dates counts only inside them (YYYY-MM-DD, Cairo day) */
export const layerActive = (l: { fromDate?: string | null; toDate?: string | null }, day: string) => (!l.fromDate || l.fromDate <= day) && (!l.toDate || day <= l.toDate)

export function sourceRuleOf(s: NovaSettings, src: Source) {
  const d = DEFAULT_SOURCES[src]
  const r = s.sources[src]
  return { on: r?.on ?? true, xp: r?.xp ?? d.xp, coins: r?.coins ?? d.coins, dayCap: r?.dayCap ?? d.dayCap, weekCap: r?.weekCap ?? 0 }
}

/** the points one event gives, after the multiplier and the day / week caps (never negative — S1601) */
export function award(s: NovaSettings, src: Source, i: { day: string; xpToday: number; xpThisWeek: number; coinsToday: number; xp?: number }) {
  if (s.off) return { xp: 0, coins: 0 }
  const r = sourceRuleOf(s, src)
  if (!r.on) return { xp: 0, coins: 0 }
  const mult = s.multiplier.factor > 1 && layerActive({ fromDate: s.multiplier.from || null, toDate: s.multiplier.to || null }, i.day) ? s.multiplier.factor : 1
  let xp = Math.round((i.xp ?? r.xp) * mult)
  if (r.dayCap) xp = Math.min(xp, Math.max(0, r.dayCap - i.xpToday))
  if (r.weekCap) xp = Math.min(xp, Math.max(0, r.weekCap - i.xpThisWeek))
  const coins = s.coinsDayCap ? Math.min(r.coins, Math.max(0, s.coinsDayCap - i.coinsToday)) : r.coins
  return { xp: Math.max(0, xp), coins: Math.max(0, coins) }
}

/** rank from total XP: current, next, progress 0–100, stars after the last rank, legend */
export function rankOf(s: NovaSettings, xp: number) {
  const ranks = [...s.ranks].sort((a, b) => a.from - b.from)
  let i = 0
  for (let k = 0; k < ranks.length; k++) if (xp >= ranks[k].from) i = k
  const cur = ranks[i], next = ranks[i + 1] ?? null
  const stars = next ? 0 : Math.floor((xp - cur.from) / s.starEvery)
  const progress = next ? Math.round(((xp - cur.from) / (next.from - cur.from)) * 100) : Math.round((((xp - cur.from) % s.starEvery) / s.starEvery) * 100)
  const left = next ? next.from - xp : s.starEvery - ((xp - cur.from) % s.starEvery)
  return { rank: cur, next, stars, legend: stars >= s.legendStars, progress, left }
}

/** S1604: attendance streak — absences with an accepted excuse do not break it (records newest first) */
export function streakOf(records: { status: string }[]): number {
  let n = 0
  for (const r of records) {
    if (r.status === 'PRESENT' || r.status === 'LATE') n++
    else if (r.status === 'EXCUSED') continue
    else break
  }
  return n
}

export const BADGE_KINDS = ['FIRST_ATTENDANCE', 'STREAK', 'HOMEWORKS', 'XP', 'RANK', 'STARS_FROM_TEACHER', 'PROJECTS'] as const
export type BadgeKind = (typeof BADGE_KINDS)[number]
/** a badge is won when the child's number for its kind reaches the target */
export const badgeWon = (b: { kind: BadgeKind; target: number }, n: Partial<Record<BadgeKind, number>>) => (n[b.kind] ?? 0) >= b.target

/** S2050: learning work earns Nova points once. A grade counts from this percent of the full mark. */
export const PASS_PCT = 50
export const passedWork = (score: number | null | undefined, max: number | null | undefined) =>
  score != null && !!max && max > 0 && (score / max) * 100 >= PASS_PCT
/** S2050: the key that makes one piece of work earn once — HW hand-in, HWG good grade, QZ quiz passed, LS lesson item, VD video, EV event */
export type LearningKind = 'HW' | 'HWG' | 'QZ' | 'LS' | 'VD' | 'EV'
export const LEARNING_SOURCE: Record<LearningKind, Source> = { HW: 'HOMEWORK_SUBMIT', HWG: 'HOMEWORK_GRADE', QZ: 'QUIZ', LS: 'LESSON_DONE', VD: 'VIDEO', EV: 'EVENT' }
export const learningRef = (kind: LearningKind, ...parts: string[]) => `${kind}:${parts.join(':')}`.slice(0, 191)
