/**
 * S75 (owner 29/11 «فيديو تفاعلي بنفس جودة H5P، ومحمي»): questions, notes and chapters at a moment of a lesson video.
 * Kept in the VIDEO block's data as `interactive`. The correct answers NEVER reach the student's browser
 * (`stripInteractive`); each answer is sent to the server and graded there (`gradeItem`). Pure (tests/video-interactive.test.ts).
 *
 * Batch A: choose one / choose many / true-false / fill the blank / written answer; notes (text + link); chapters;
 * required, «on a wrong answer: try again / go back to a moment / go on», «no skipping past a question»,
 * points on the first try, end summary + «try again».
 * Batch B1 (S104/S106, owner 30/11 «أسئلة برمجة وروبوتكس، ومش شرط تبقى متخصصة»): general question engines —
 * code shown with any question, «find the wrong line» (LINE), put in order (ORDER), match pairs (MATCH), tap on a picture
 * (HOTSPOT), a formula with different numbers for each student (FORMULA), and a hint that halves the points.
 * Per-student values (formula numbers, shuffles) come from a seed (the student id) so they stay the same on every visit.
 */
import { z } from 'zod'
import { arenaSchema, checkArena, countCommands, parseProgram, predictedEnd, REASON_TEXT, runProgram } from '@/lib/robot/arena'

export const ITEM_KINDS = ['QUESTION', 'NOTE', 'CHAPTER'] as const
export const QUESTION_TYPES = ['MCQ', 'MULTI', 'TF', 'FILL', 'SHORT', 'LINE', 'ORDER', 'MATCH', 'HOTSPOT', 'FORMULA', 'ROBOT', 'HTML', 'BUILD'] as const
export const CODE_LANGS = ['python', 'arduino', 'cpp', 'javascript', 'html', 'text'] as const
export const ON_WRONG = ['RETRY', 'REWIND', 'CONTINUE'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type OnWrong = (typeof ON_WRONG)[number]

const text = (n: number) => z.string().trim().max(n).default('')
const optionSchema = z.object({ id: z.string().min(1).max(40), textEn: text(300), textAr: text(300), correct: z.boolean().default(false) })
const stepSchema = z.object({ id: z.string().min(1).max(40), textEn: text(300), textAr: text(300) })
/** MATCH: `rid` is a separate random id for the right side, so the ids never tell which goes with which */
const pairSchema = z.object({ id: z.string().min(1).max(40), rid: z.string().min(1).max(40), leftEn: text(200), leftAr: text(200), rightEn: text(200), rightAr: text(200) })
/** HOTSPOT: a right area of the picture, in % of its width / height */
const zoneSchema = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), w: z.number().min(1).max(100), h: z.number().min(1).max(100) })
const varSchema = z.object({ name: z.string().trim().regex(/^[A-Za-z]\w{0,11}$/), min: z.number(), max: z.number(), step: z.number().positive().max(1e6).default(1) })

export const itemSchema = z.object({
  id: z.string().min(1).max(40),
  /** the moment in the video, in seconds */
  at: z.number().min(0).max(36000),
  kind: z.enum(ITEM_KINDS).default('QUESTION'),
  /** the question / the note / the chapter title */
  textEn: text(1000),
  textAr: text(1000),
  qtype: z.enum(QUESTION_TYPES).default('MCQ'),
  options: z.array(optionSchema).max(8).default([]),
  /** FILL: accepted answers (any of them is right; case, spaces and Arabic letter forms ignored) */
  accepted: z.array(z.string().trim().max(200)).max(10).default([]),
  /** TF: the right answer */
  truth: z.boolean().default(true),
  points: z.number().min(0).max(100).default(1),
  required: z.boolean().default(true),
  onWrong: z.enum(ON_WRONG).default('RETRY'),
  /** REWIND: the moment to go back to (seconds) */
  rewindTo: z.number().min(0).max(36000).nullable().default(null),
  /** shown after the answer (why it is right) */
  explainEn: text(1000),
  explainAr: text(1000),
  /** code shown with the question (any type); LINE: the student taps the wrong line */
  code: z.string().max(5000).default(''),
  codeLang: z.enum(CODE_LANGS).default('text'),
  /** LINE: the right line number(s), from 1 */
  lines: z.array(z.number().int().min(1).max(300)).max(20).default([]),
  /** ORDER: the steps in the RIGHT order (the student gets them mixed) */
  steps: z.array(stepSchema).max(12).default([]),
  /** MATCH: left ↔ right pairs (the right side is mixed) */
  pairs: z.array(pairSchema).max(10).default([]),
  /** HOTSPOT: picture link (https) and the right area(s) */
  image: z.string().trim().max(1000).refine((u) => !u || u.startsWith('https://') || u.startsWith('/'), 'Picture link must start with https://').default(''),
  zones: z.array(zoneSchema).max(10).default([]),
  /** FORMULA: write {V} in the question; the answer = formula with each student's numbers, ± tolerance % */
  formula: z.string().trim().max(300).default(''),
  vars: z.array(varSchema).max(6).default([]),
  tolerancePct: z.number().min(0).max(50).default(1),
  unit: z.string().trim().max(20).default(''),
  /** ROBOT (S106 «ساحة الروبوت»): the arena, the goal and what the student may use (lib/robot/arena.ts) */
  robot: arenaSchema.nullable().default(null),
  /** HTML (S107): an uploaded HTML file shows the question; it sends only the student's answer, the server grades it.
   *  KEY = the file's own option buttons (data-ok, the key stays on the server) · TEXT = `accepted` · NUMBER = htmlNumber ± tolerancePct */
  htmlFile: z.object({ fileId: z.string().min(1).max(40), name: z.string().max(200).default('') }).nullable().default(null),
  htmlRule: z.enum(['KEY', 'TEXT', 'NUMBER']).default('KEY'),
  htmlNumber: z.number().nullable().default(null),
  htmlHeight: z.number().int().min(200).max(900).default(380),
  /** a hint the student may ask for (part of the points kept: hintKeepPct here, else the video's) */
  hintEn: text(500),
  hintAr: text(500),
  hintOff: z.boolean().default(false),
  hintKeepPct: z.number().min(0).max(100).nullable().default(null),
  /** item 7 (owner 30/11 «الأسئلة مربوطة بالمهارات»): the course skills this question measures (empty = the lesson's skills) */
  skillIds: z.array(z.string().min(1).max(40)).max(10).default([]),
  /** NOTE: an optional link */
  link: z.string().trim().max(1000).refine((u) => !u || u.startsWith('https://'), 'Link must start with https://').default(''),
})
export type InteractiveItem = z.infer<typeof itemSchema>

export const interactiveSchema = z.object({
  items: z.array(itemSchema).max(60).default([]),
  /** the student cannot jump past a required question he has not answered */
  noSkip: z.boolean().default(true),
  /** show the score at the end */
  showScore: z.boolean().default(true),
  /** show the right answer after a wrong one (when not trying again) */
  showAnswer: z.boolean().default(true),
  /** owner 30/11: hints in this video on / off, and how much of a question's points are kept after its hint */
  hintsOn: z.boolean().default(true),
  hintKeepPct: z.number().min(0).max(100).default(50),
})
export type InteractiveVideo = z.infer<typeof interactiveSchema>

// ── per-student values: a small seeded random (same seed → same numbers / order on every visit) ──────────────────
function hashOf(s: string): number { let h = 2166136261; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619) } return h >>> 0 }
export function seeded(seed: string) {
  let a = hashOf(seed) || 1
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
/** a mixed order that is never the right one (when there are 2+) */
export function shuffled<T>(list: T[], seed: string): T[] {
  const r = seeded(seed), out = [...list]
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [out[k], out[j]] = [out[j], out[k]] }
  if (out.length > 1 && out.every((x, k) => x === list[k])) out.push(out.shift()!)
  return out
}

// ── FORMULA: a safe calculator (numbers, the question's letters, + - * / ^ ( ), sqrt abs round min max sin cos tan log pi) ──
const FUNCS: Record<string, (...a: number[]) => number> = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, min: Math.min, max: Math.max, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, floor: Math.floor, ceil: Math.ceil }
export function evaluate(expr: string, vars: Record<string, number>): number {
  const src = expr.replace(/\s+/g, '')
  const toks = src.match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z_]\w*|[-+*/^(),]/g) ?? []
  if (toks.join('') !== src) throw new Error('bad character')
  let p = 0
  const peek = () => toks[p], next = () => toks[p++]
  const prim = (): number => {
    const t = next()
    if (t === undefined) throw new Error('ends too early')
    if (t === '(') { const v = add(); if (next() !== ')') throw new Error('missing )'); return v }
    if (t === '-') return -prim()
    if (t === '+') return prim()
    if (/^\d/.test(t)) return Number(t)
    if (t === 'pi') return Math.PI
    if (FUNCS[t]) {
      if (next() !== '(') throw new Error(`${t} needs (`)
      const args = [add()]
      while (peek() === ',') { next(); args.push(add()) }
      if (next() !== ')') throw new Error('missing )')
      return FUNCS[t](...args)
    }
    if (Object.prototype.hasOwnProperty.call(vars, t)) return vars[t]
    throw new Error(`unknown name ${t}`)
  }
  const pow = (): number => { const b = prim(); if (peek() === '^') { next(); return b ** pow() } return b }
  const mul = (): number => { let v = pow(); while (peek() === '*' || peek() === '/') { const o = next(); const r = pow(); v = o === '*' ? v * r : v / r } return v }
  const add = (): number => { let v = mul(); while (peek() === '+' || peek() === '-') { const o = next(); const r = mul(); v = o === '+' ? v + r : v - r } return v }
  const v = add()
  if (p !== toks.length) throw new Error('extra characters')
  return v
}
const decimalsOf = (n: number) => (String(n).split('.')[1] ?? '').length
/** each student's numbers for a FORMULA question */
type VarLike = { name?: string; min?: number; max?: number; step?: number }
export function formulaValues(i: { id?: string; vars?: VarLike[] }, seed: string): Record<string, number> {
  const r = seeded(`${seed}:${i.id ?? ''}`), out: Record<string, number> = {}
  for (const v of i.vars ?? []) {
    if (!v.name) continue
    const step = v.step && v.step > 0 ? v.step : 1
    const lo = Math.min(v.min ?? 0, v.max ?? 0), hi = Math.max(v.min ?? 0, v.max ?? 0), steps = Math.floor((hi - lo) / step + 1e-9)
    out[v.name] = Number((lo + Math.floor(r() * (steps + 1)) * step).toFixed(Math.min(6, decimalsOf(step))))
  }
  return out
}
export const fillVals = (t: string, vals: Record<string, number>) => t.replace(/\{(\w+)\}/g, (m, k) => (k in vals ? String(vals[k]) : m))
/** «1,5» / «١٫٥» / «1.5 V» → 1.5 */
export function readNumber(s: string): number | null {
  const t = s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.').replace(/[^\d.eE+-]/g, '')
  if (!t || !/\d/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
export function formulaAnswer(i: { id?: string; formula?: string; vars?: VarLike[] }, seed: string): number | null {
  try { const v = evaluate(i.formula ?? '', formulaValues(i, seed)); return Number.isFinite(v) ? v : null } catch { return null }
}
const nice = (n: number) => String(Number(n.toPrecision(6)))

/** Reads the setting from a block's data; null when it has no items. Bad items are dropped, items sorted by time. */
export function parseInteractive(v: unknown): InteractiveVideo | null {
  const r = interactiveSchema.safeParse(v ?? {})
  if (!r.success) {
    if (!v || typeof v !== 'object' || !Array.isArray((v as { items?: unknown }).items)) return null
    const items = ((v as { items: unknown[] }).items).flatMap((i) => { const p = itemSchema.safeParse(i); return p.success ? [p.data] : [] })
    const base = interactiveSchema.safeParse({ ...(v as object), items })
    return base.success && base.data.items.length ? { ...base.data, items: base.data.items.sort((a, b) => a.at - b.at) } : null
  }
  if (!r.data.items.length) return null
  return { ...r.data, items: [...r.data.items].sort((a, b) => a.at - b.at) }
}

/** Problems an editor must fix before saving (empty question, no right option…). */
export function checkInteractive(v: InteractiveVideo): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  v.items.forEach((i, n) => {
    const where = `#${n + 1} (${clock(i.at)})`
    if (seen.has(i.id)) out.push(`${where}: duplicate id`)
    seen.add(i.id)
    if (!i.textEn && !i.textAr) out.push(`${where}: write the text · اكتب النص`)
    if (i.kind !== 'QUESTION') return
    if (i.qtype === 'MCQ' || i.qtype === 'MULTI') {
      if (i.options.filter((o) => o.textEn || o.textAr).length < 2) out.push(`${where}: at least 2 choices · اختيارين على الأقل`)
      const right = i.options.filter((o) => o.correct).length
      if (right === 0) out.push(`${where}: mark the right choice · علّم الإجابة الصح`)
      if (i.qtype === 'MCQ' && right > 1) out.push(`${where}: one right choice only (or use «choose many») · إجابة صح واحدة بس`)
    }
    if (i.qtype === 'FILL' && !i.accepted.some(Boolean)) out.push(`${where}: write the right answer · اكتب الإجابة الصح`)
    if (i.qtype === 'LINE') {
      const n = i.code.split('\n').length
      if (!i.code.trim()) out.push(`${where}: write the code · اكتب الكود`)
      if (!i.lines.length) out.push(`${where}: mark the wrong line · علّم السطر الغلط`)
      if (i.lines.some((l) => l > n)) out.push(`${where}: a marked line is not in the code · سطر متعلّم مش موجود في الكود`)
    }
    if (i.qtype === 'ORDER' && i.steps.filter((x) => x.textEn || x.textAr).length < 2) out.push(`${where}: at least 2 steps · خطوتين على الأقل`)
    if (i.qtype === 'MATCH' && i.pairs.filter((x) => (x.leftEn || x.leftAr) && (x.rightEn || x.rightAr)).length < 2) out.push(`${where}: at least 2 full pairs · زوجين كاملين على الأقل`)
    if (i.qtype === 'HOTSPOT') {
      if (!i.image) out.push(`${where}: add the picture · ضيف الصورة`)
      if (!i.zones.length) out.push(`${where}: mark the right place on the picture · علّم المكان الصح على الصورة`)
    }
    if (i.qtype === 'FORMULA') {
      const names = new Set(i.vars.map((v) => v.name))
      if (!i.formula) out.push(`${where}: write the formula · اكتب المعادلة`)
      else {
        try { const v = evaluate(i.formula, Object.fromEntries(i.vars.map((x) => [x.name, x.max || x.min || 1]))); if (!Number.isFinite(v)) throw new Error('no number') }
        catch (e) { out.push(`${where}: the formula does not work (${(e as Error).message}) · المعادلة فيها غلطة`) }
      }
      const used = [...(i.textEn + ' ' + i.textAr).matchAll(/\{(\w+)\}/g)].map((m) => m[1])
      if (used.some((u) => !names.has(u))) out.push(`${where}: a {name} in the question has no numbers · في {اسم} في السؤال مالوش أرقام`)
    }
    if (i.qtype === 'HTML') {
      if (!i.htmlFile) out.push(`${where}: upload the HTML file · ارفع ملف الـ HTML`)
      if (i.htmlRule === 'TEXT' && !i.accepted.some(Boolean)) out.push(`${where}: write the right answer · اكتب الإجابة الصح`)
      if (i.htmlRule === 'NUMBER' && i.htmlNumber == null) out.push(`${where}: write the right number · اكتب الرقم الصح`)
    }
    if (i.qtype === 'ROBOT') {
      if (!i.robot) out.push(`${where}: draw the arena · ارسم الساحة`)
      else checkArena(i.robot).forEach((m) => out.push(`${where}: ${m}`))
    }
    if (i.onWrong === 'REWIND' && (i.rewindTo == null || i.rewindTo >= i.at)) out.push(`${where}: «go back to» must be before the question · «يرجع لـ» لازم قبل السؤال`)
  })
  return out
}

/** What the student's browser gets: no right answers, no accepted words, no explanations (they come with the grade). */
export function stripInteractive(v: InteractiveVideo, seed = 'preview') {
  return {
    noSkip: v.noSkip, showScore: v.showScore,
    items: v.items.map((i) => {
      // FORMULA: the question with THIS student's numbers (the formula itself is never sent)
      const vals = i.qtype === 'FORMULA' ? formulaValues(i, seed) : {}
      const q = i.kind === 'QUESTION'
      return {
        id: i.id, at: i.at, kind: i.kind, textEn: q ? fillVals(i.textEn, vals) : i.textEn, textAr: q ? fillVals(i.textAr, vals) : i.textAr, required: q && i.required,
        ...(q ? {
          qtype: i.qtype, points: i.qtype === 'SHORT' ? 0 : i.points, onWrong: i.onWrong, hasHint: !!(i.hintEn || i.hintAr) && !i.hintOff && v.hintsOn, hintKeepPct: i.hintKeepPct ?? v.hintKeepPct,
          options: i.qtype === 'MCQ' || i.qtype === 'MULTI' ? i.options.filter((o) => o.textEn || o.textAr).map((o) => ({ id: o.id, textEn: o.textEn, textAr: o.textAr })) : [],
          ...(i.code ? { code: i.code, codeLang: i.codeLang } : {}),
          ...(i.qtype === 'ORDER' ? { steps: shuffled(i.steps.filter((x) => x.textEn || x.textAr), `${seed}:${i.id}`).map((x) => ({ id: x.id, textEn: x.textEn, textAr: x.textAr })) } : {}),
          ...(i.qtype === 'MATCH' ? { left: i.pairs.map((x) => ({ id: x.id, textEn: x.leftEn, textAr: x.leftAr })), right: shuffled(i.pairs.map((x) => ({ id: x.rid, textEn: x.rightEn, textAr: x.rightAr })), `${seed}:${i.id}:r`) } : {}),
          ...(i.image ? { image: i.image } : {}),
          // ROBOT: the arena is needed to play (the grading runs again on the server)
          ...(i.qtype === 'ROBOT' && i.robot ? { robot: i.robot } : {}),
          // HTML: the file is played through /api/videos/interactive/html (without its answer marks); never the rule
          ...(i.qtype === 'HTML' && i.htmlFile ? { html: true, htmlHeight: i.htmlHeight, htmlRule: i.htmlRule } : {}),
          ...(i.qtype === 'FORMULA' && i.unit ? { unit: i.unit } : {}),
        } : {}),
        ...(i.kind === 'NOTE' && i.link ? { link: i.link } : {}),
      }
    }),
  }
}
export type StudentInteractive = ReturnType<typeof stripInteractive>

/** Arabic / English answer text compared loosely: case, spaces, tashkeel, alef / yaa / taa marbuta forms. */
export function normalizeAnswer(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[.,!?؟،;:"'«»()]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

export type Answer = string | string[] | boolean | null | undefined
export interface Graded { correct: boolean | null; points: number; max: number; answerText: string; rightText: string }

/** Grades one answer. SHORT is never auto-graded (correct = null, max 0: the instructor reads it). `seed` = the student. */
export function gradeItem(i: InteractiveItem, answer: Answer, pick: (en: string, ar: string) => string = (en, ar) => ar || en, seed = 'preview', extra: { htmlKey?: { k: number; ok: boolean; group: string }[] } = {}): Graded {
  const done = (ok: boolean, answerText: string, rightText: string): Graded => ({ correct: ok, points: ok ? i.points : 0, max: i.points, answerText, rightText })
  const optText = (id: string) => { const o = i.options.find((x) => x.id === id); return o ? pick(o.textEn, o.textAr) : '' }
  const right = i.options.filter((o) => o.correct).map((o) => o.id)
  switch (i.qtype) {
    case 'MCQ': {
      const a = typeof answer === 'string' ? answer : ''
      const ok = right.includes(a)
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: optText(a), rightText: right.map(optText).join(' / ') }
    }
    case 'MULTI': {
      const a = Array.isArray(answer) ? [...new Set(answer.map(String))] : []
      const ok = a.length === right.length && a.every((x) => right.includes(x))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: a.map(optText).join('، '), rightText: right.map(optText).join('، ') }
    }
    case 'TF': {
      const a = typeof answer === 'boolean' ? answer : answer === 'true' ? true : answer === 'false' ? false : null
      const ok = a === i.truth
      const tf = (b: boolean | null) => (b == null ? '' : b ? pick('True', 'صح') : pick('False', 'غلط'))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: tf(a), rightText: tf(i.truth) }
    }
    case 'FILL': {
      const a = typeof answer === 'string' ? answer.slice(0, 200) : ''
      const ok = !!a.trim() && i.accepted.some((x) => x && normalizeAnswer(x) === normalizeAnswer(a))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: a, rightText: i.accepted[0] ?? '' }
    }
    case 'LINE': {
      const n = Number(typeof answer === 'string' ? answer : NaN)
      const lines = i.code.split('\n')
      return done(i.lines.includes(n), Number.isInteger(n) ? `${pick('line', 'سطر')} ${n}: ${(lines[n - 1] ?? '').trim().slice(0, 80)}` : '', i.lines.map((l) => `${pick('line', 'سطر')} ${l}`).join('، '))
    }
    case 'ORDER': {
      const steps = i.steps.filter((x) => x.textEn || x.textAr)
      const a = Array.isArray(answer) ? answer.map(String) : []
      const txt = (id: string) => { const x = steps.find((y) => y.id === id); return x ? pick(x.textEn, x.textAr) : '?' }
      return done(a.length === steps.length && a.every((id, k) => steps[k].id === id), a.map(txt).join(' ← '), steps.map((x) => pick(x.textEn, x.textAr)).join(' ← '))
    }
    case 'MATCH': {
      const a = new Map((Array.isArray(answer) ? answer : []).map((x) => String(x).split(':') as [string, string]))
      const ok = i.pairs.length > 0 && i.pairs.every((x) => a.get(x.id) === x.rid)
      const rightOf = (rid: string | undefined) => { const x = i.pairs.find((y) => y.rid === rid); return x ? pick(x.rightEn, x.rightAr) : '?' }
      return done(ok, i.pairs.map((x) => `${pick(x.leftEn, x.leftAr)} → ${rightOf(a.get(x.id))}`).join('، '), i.pairs.map((x) => `${pick(x.leftEn, x.leftAr)} → ${pick(x.rightEn, x.rightAr)}`).join('، '))
    }
    case 'HOTSPOT': {
      const [x, y] = (typeof answer === 'string' ? answer : '').split(',').map(Number)
      const ok = Number.isFinite(x) && Number.isFinite(y) && i.zones.some((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)
      return done(ok, Number.isFinite(x) ? `(${Math.round(x)}%, ${Math.round(y)}%)` : '', pick('the marked place', 'المكان المتعلّم'))
    }
    case 'FORMULA': {
      const want = formulaAnswer(i, seed)
      const got = readNumber(typeof answer === 'string' ? answer : '')
      const tol = Math.max(Math.abs(want ?? 0) * (i.tolerancePct / 100), 1e-9)
      const ok = want != null && got != null && Math.abs(got - want) <= tol
      return done(ok, got != null ? `${nice(got)}${i.unit ? ' ' + i.unit : ''}` : '', want != null ? `${nice(want)}${i.unit ? ' ' + i.unit : ''}` : '')
    }
    case 'ROBOT': {
      if (!i.robot) return done(false, '', '')
      const raw = typeof answer === 'string' ? answer : ''
      if (i.robot.mode === 'PREDICT') {
        const e = predictedEnd(i.robot)
        const [x, y] = raw.split(',').map(Number)
        return done(x === e.x && y === e.y, Number.isFinite(x) ? `(${x + 1}, ${y + 1})` : '', `(${e.x + 1}, ${e.y + 1})`)
      }
      let prog: unknown = []
      try { prog = JSON.parse(raw.slice(0, 8000)) } catch { /* not a program */ }
      const p = parseProgram(prog)
      const r = runProgram(i.robot, p)
      return done(r.ok, `${countCommands(p)} ${pick('command(s)', 'أمر')} — ${pick(...REASON_TEXT[r.reason])}`, '')
    }
    case 'HTML': {
      const raw = typeof answer === 'string' ? answer.slice(0, 300) : ''
      if (i.htmlRule === 'KEY') {
        // «k|what the student saw»: the option number decides, the text is for the report only
        const [kTxt, ...rest] = raw.split('|')
        const o = (extra.htmlKey ?? []).find((x) => x.k === Number(kTxt))
        const right = (extra.htmlKey ?? []).filter((x) => o && x.group === o.group && x.ok).length
        return done(!!o?.ok, rest.join('|') || raw, right ? pick('the right option of the file', 'الاختيار الصح في الملف') : '')
      }
      if (i.htmlRule === 'NUMBER') {
        const got = readNumber(raw), want = i.htmlNumber
        const ok = got != null && want != null && Math.abs(got - want) <= Math.max(Math.abs(want) * (i.tolerancePct / 100), 1e-9)
        return done(ok, raw, want != null ? `${nice(want)}${i.unit ? ' ' + i.unit : ''}` : '')
      }
      return done(!!raw.trim() && i.accepted.some((x) => x && normalizeAnswer(x) === normalizeAnswer(raw)), raw, i.accepted[0] ?? '')
    }
    // item 7 (owner 30/11 «ابنيها على الكيت وصوّرها»): the answer is a photo; the instructor approves it later (correct null until then)
    case 'BUILD': {
      const a = typeof answer === 'string' ? answer : ''
      return { correct: null, points: 0, max: i.points, answerText: a ? pick('photo sent', 'صورة اتبعتت') : '', rightText: '' }
    }
    case 'SHORT':
    default: {
      const a = typeof answer === 'string' ? answer.slice(0, 2000) : ''
      return { correct: null, points: 0, max: 0, answerText: a, rightText: '' }
    }
  }
}

/** Is the answer an actual answer (not empty)? */
export function hasAnswer(i: InteractiveItem, a: Answer): boolean {
  if (i.qtype === 'TF') return typeof a === 'boolean' || a === 'true' || a === 'false'
  if (i.qtype === 'MULTI' || i.qtype === 'ORDER' || i.qtype === 'MATCH') return Array.isArray(a) && a.length > 0
  if (i.qtype === 'FORMULA') return typeof a === 'string' && readNumber(a) != null
  return typeof a === 'string' && a.trim().length > 0
}

/** tries 0 = the student only asked for the hint (not answered yet); hintUsed halves the question's points */
export interface StoredAnswer { itemId: string; correct: boolean | null; firstCorrect: boolean; points: number; maxPoints: number; tries: number; hintUsed?: boolean }

/**
 * The video's score: points of the questions right on the FIRST try (a retry is for learning), out of the auto-graded
 * questions. Done = every required question answered (a wrong answer with «try again» counts only once it is right).
 */
export function summarize(v: InteractiveVideo, answers: StoredAnswer[]) {
  const qs = v.items.filter((i) => i.kind === 'QUESTION')
  const by = new Map(answers.filter((a) => a.tries > 0).map((a) => [a.itemId, a]))
  const max = qs.filter((q) => q.qtype !== 'SHORT').reduce((s, q) => s + q.points, 0)
  const keep = (q: InteractiveItem) => ((q.hintKeepPct ?? v.hintKeepPct ?? 50) / 100)
  const score = Math.round(qs.reduce((s, q) => { const a = by.get(q.id); return s + (a?.firstCorrect && q.qtype !== 'SHORT' ? (a.hintUsed ? q.points * keep(q) : q.points) : 0) }, 0) * 100) / 100
  // «try again» and «go back» ask again until it is right; «go on» is settled by any answer
  // item 7: a «build it» photo is settled once sent (the instructor's OK comes later; the student goes on)
  const settled = (q: InteractiveItem) => { const a = by.get(q.id); if (!a) return false; return q.qtype === 'SHORT' || q.qtype === 'BUILD' || q.onWrong === 'CONTINUE' || a.correct === true }
  const required = qs.filter((q) => q.required)
  return {
    score, max,
    percent: max ? Math.round((score / max) * 1000) / 10 : null,
    answered: qs.filter((q) => by.has(q.id)).length,
    questions: qs.length,
    rightFirst: qs.filter((q) => by.get(q.id)?.firstCorrect).length,
    completed: required.every(settled),
    settledIds: qs.filter(settled).map((q) => q.id),
  }
}

/** Item 7: each question's points for the skills chart (same scoring as `summarize`: first try, hint keeps part).
 *  Written answers (SHORT) carry no points. */
export function skillPointsOf(v: InteractiveVideo, answers: StoredAnswer[]): { itemId: string; skillIds: string[]; points: number; max: number }[] {
  const by = new Map(answers.filter((a) => a.tries > 0).map((a) => [a.itemId, a]))
  return v.items.filter((q) => q.kind === 'QUESTION' && q.qtype !== 'SHORT' && q.points > 0).map((q) => {
    const a = by.get(q.id)
    const keep = (q.hintKeepPct ?? v.hintKeepPct ?? 50) / 100
    return { itemId: q.id, skillIds: q.skillIds ?? [], points: a?.firstCorrect ? (a.hintUsed ? q.points * keep : q.points) : 0, max: q.points }
  })
}

/** The required question a jump to `to` would skip (the first unsettled one before it), or null. */
export function blockedJump(items: { id?: string; at?: number; required?: boolean; kind?: string }[], settled: Set<string>, to: number): { id: string; at: number } | null {
  for (const i of items) {
    if ((i.at ?? 0) >= to) break
    if (i.kind === 'QUESTION' && i.required && !settled.has(i.id ?? '')) return { id: i.id ?? '', at: i.at ?? 0 }
  }
  return null
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** «1:30» / «90» / «1:02:03» → seconds (null when not a time) */
export function parseClock(s: string): number | null {
  const t = s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null
  return t.split(':').reduce((acc, p) => acc * 60 + Number(p), 0)
}
