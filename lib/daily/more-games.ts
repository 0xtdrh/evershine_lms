/**
 * S1913 (3-D, January plan) — PURE: the five templates that were missing from the games tool: SORT (put each thing in its
 * box), CIPHER (read the secret word), BALANCE (how many weigh the same), DIFF (what changed between two pictures) and
 * ROBOT (the arena of lib/robot/arena.ts). Same rules as lib/daily/rules.ts: a new copy per seed, nothing extra sent to
 * the browser, the grade is made on the server.
 */
import { z } from 'zod'
import { arenaSchema, checkArena, parseProgram, predictedEnd, runProgram, type Arena } from '@/lib/robot/arena'
import type { Rng } from './random'
import { shuffle } from './random'

/** S1917: an emoji / a short word, or a picture of the games library («img:<id>») */
export const symbol = z.string().trim().min(1).max(60).refine((s) => s.startsWith('img:') ? /^img:[a-z0-9]{8,40}$/i.test(s) : s.length <= 8, { message: 'A symbol is one emoji or a picture from the library · الرمز إيموجي واحد أو صورة من المكتبة' })
const item = z.string().trim().min(1).max(60)
const text = z.object({ ar: z.string().trim().min(1).max(120), en: z.string().trim().max(120).default('') })
type Txt = { ar: string; en: string }

export const moreSchemas = {
  SORT: z.object({ groups: z.array(z.object({ name: text, items: z.array(item).min(1).max(12) })).min(2).max(4) })
    .refine((d) => { const all = d.groups.flatMap((g) => g.items); return new Set(all).size === all.length }, { message: 'The same thing is in two boxes · نفس الحاجة في صندوقين' }),
  CIPHER: z.object({ words: z.array(z.object({ word: z.string().trim().min(2).max(10).regex(/^\p{L}+$/u, 'One word, letters only · كلمة واحدة، حروف بس'), hint: text })).min(1).max(40) }),
  BALANCE: z.object({ symbols: z.array(symbol).min(3).max(8).default(['🍉', '🍎', '🍓', '🍇']) }),
  DIFF: z.object({ symbols: z.array(symbol).min(4).max(16).default(['🌳', '🏠', '🚗', '🐱', '⭐', '🌸', '🎈', '🐶']) }),
  ROBOT: z.object({ arena: arenaSchema }).superRefine((d, ctx) => { for (const m of checkArena(d.arena as Arena)) ctx.addIssue({ code: 'custom', message: m }) }),
} as const

export type MoreTemplate = keyof typeof moreSchemas
export type MoreRound =
  | { template: 'SORT'; groups: Txt[]; items: string[] }
  | { template: 'CIPHER'; hint: Txt; code: string[]; table: { sign: string; letter: string | null }[]; letters: string[] }
  | { template: 'BALANCE'; scales: { left: string[]; right: string[] }[]; ask: { symbol: string; count: number; unit: string }; options: number[] }
  | { template: 'DIFF'; cols: number; left: string[]; right: string[]; count: number }
  | { template: 'ROBOT'; arena: Arena }
export type MoreKey = { answer: unknown; why?: Txt }

const SIGNS = ['▲', '●', '■', '◆', '★', '✚', '♥', '☾', '⬟', '✖', '♣', '♠', '☀', '⚑', '☂', '♪']
const AR = 'ابتجدرسعفقكلمنهوي', EN = 'ABCDEFGHIKLMNOPRSTU'
export const isArabic = (w: string) => /[؀-ۿ]/.test(w)
const same = (a: string) => a.toLocaleUpperCase('en')

export function makeMore(t: MoreTemplate, raw: unknown, d: number, r: Rng): { round: MoreRound; key: MoreKey } {
  if (t === 'SORT') {
    const { groups } = moreSchemas.SORT.parse(raw)
    // at least one of every box, then more with the difficulty
    const first = groups.map((g, i) => ({ g: i, x: r.pick(g.items) }))
    const rest = shuffle(groups.flatMap((g, i) => g.items.map((x) => ({ g: i, x }))).filter((e) => !first.some((f) => f.x === e.x)), r)
    const list = shuffle([...first, ...rest.slice(0, 1 + d)], r)
    const name = (i: number, en: boolean) => (en ? groups[i].name.en || groups[i].name.ar : groups[i].name.ar)
    const line = (en: boolean) => groups.map((_, i) => `${name(i, en)}: ${list.filter((e) => e.g === i).map((e) => (e.x.startsWith('img:') ? '🖼️' : e.x)).join('، ')}`).join(' — ')
    return { round: { template: 'SORT', groups: groups.map((g) => ({ ar: g.name.ar, en: g.name.en || g.name.ar })), items: list.map((e) => e.x) }, key: { answer: list.map((e) => e.g), why: { ar: line(false), en: line(true) } } }
  }
  if (t === 'CIPHER') {
    const w = r.pick(moreSchemas.CIPHER.parse(raw).words)
    const letters = [...same(w.word)], uniq = [...new Set(letters)]
    const extra = shuffle([...(isArabic(w.word) ? AR : EN)].filter((l) => !uniq.includes(l)), r).slice(0, 2 + d)
    const all = shuffle([...uniq, ...extra], r).slice(0, SIGNS.length)
    for (const l of uniq) if (!all.includes(l)) all[all.findIndex((x) => !uniq.includes(x))] = l // never lose a letter of the word
    const signs = shuffle(SIGNS, r), signOf = (l: string) => signs[all.indexOf(l)]
    // hard: one letter of the table is missing — the hint gives it away
    const hidden = d >= 4 && uniq.length >= 3 ? r.pick(uniq) : null
    return {
      round: { template: 'CIPHER', hint: { ar: w.hint.ar, en: w.hint.en || w.hint.ar }, code: letters.map(signOf), table: all.map((l) => ({ sign: signOf(l), letter: l === hidden ? null : l })), letters: shuffle(all, r) },
      key: { answer: letters, why: { ar: `الكلمة: ${w.word}`, en: `The word: ${w.word}` } },
    }
  }
  if (t === 'BALANCE') {
    const [a, b, c] = shuffle(moreSchemas.BALANCE.parse(raw).symbols, r)
    const n = r.int(2, 2 + Math.ceil(d / 2)), m = r.int(2, 2 + Math.floor(d / 2)), many = (s: string, k: number) => Array.from({ length: k }, () => s)
    const deep = d >= 2, k = d >= 3 ? r.int(1, 2) : 1
    // 1: a = n b (ask k a in b) · 2+: a = n b, b = m c (ask k a in c)
    const right = deep ? k * n * m : k * n
    const scales = [{ left: [a], right: many(b, n) }, ...(deep ? [{ left: [b], right: many(c, m) }] : [])]
    const wrong = [deep ? n + m : n + 1, right + 1, right - 1, right + 2, deep ? n * m + 1 : n - 1].filter((x) => x > 0 && x !== right)
    const options = shuffle([right, ...new Set(wrong)].slice(0, 4), r)
    const pic = (s: string) => (s.startsWith('img:') ? '🖼️' : s)
    return {
      round: { template: 'BALANCE', scales, ask: { symbol: a, count: k, unit: deep ? c : b }, options },
      key: { answer: right, why: { ar: deep ? `كل ${pic(a)} = ${n} ${pic(b)}، وكل ${pic(b)} = ${m} ${pic(c)}، يبقى ${right}` : `كل ${pic(a)} = ${n} ${pic(b)}، يبقى ${right}`, en: deep ? `Each ${pic(a)} = ${n} ${pic(b)} and each ${pic(b)} = ${m} ${pic(c)}, so ${right}` : `Each ${pic(a)} = ${n} ${pic(b)}, so ${right}` } },
    }
  }
  if (t === 'DIFF') {
    const { symbols } = moreSchemas.DIFF.parse(raw)
    const cols = d >= 4 ? 5 : d >= 2 ? 4 : 3, cells = cols * cols, count = Math.min(6, 1 + d)
    const left = Array.from({ length: cells }, () => r.pick(symbols))
    const changed = shuffle(Array.from({ length: cells }, (_, i) => i), r).slice(0, count).sort((x, y) => x - y)
    const right = left.map((s, i) => (changed.includes(i) ? r.pick(symbols.filter((x) => x !== s)) : s))
    return { round: { template: 'DIFF', cols, left, right, count }, key: { answer: changed } }
  }
  const { arena } = moreSchemas.ROBOT.parse(raw) as { arena: Arena }
  return { round: { template: 'ROBOT', arena }, key: { answer: null } }
}

const one = (ok: boolean) => ({ correct: ok, score: ok ? 1 : 0, max: 1 })
export function gradeMore(round: MoreRound, key: MoreKey, answer: unknown): { correct: boolean; score: number; max: number } {
  if (round.template === 'BALANCE') return one(Number(answer) === key.answer)
  if (round.template === 'ROBOT') {
    const raw = typeof answer === 'string' ? answer.slice(0, 8000) : ''
    if (round.arena.mode === 'PREDICT') { const e = predictedEnd(round.arena), [x, y] = raw.split(',').map(Number); return one(x === e.x && y === e.y) }
    let p: unknown = []
    try { p = JSON.parse(raw) } catch { /* not a program */ }
    return one(runProgram(round.arena, parseProgram(p)).ok)
  }
  const exp = key.answer as (string | number)[]
  const a = Array.isArray(answer) ? answer.slice(0, 60) : []
  if (round.template === 'DIFF') {
    const got = new Set(a.map(Number)), hit = exp.filter((i) => got.has(Number(i))).length, extra = got.size - hit
    return { correct: hit === exp.length && !extra, score: Math.max(0, hit - extra), max: exp.length }
  }
  // SORT (box of each thing) and CIPHER (the letters)
  const right = exp.filter((v, i) => (typeof v === 'number' ? Number(a[i]) === v && a[i] !== null && a[i] !== undefined : same(String(a[i] ?? '')) === v)).length
  return { correct: right === exp.length && a.length === exp.length, score: right, max: exp.length }
}
