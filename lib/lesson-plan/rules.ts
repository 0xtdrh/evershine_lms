/**
 * 3-أ (S193–S219, S2748) — the lesson plan: pure rules (docs/design-8b-8c.md).
 *  - the plan lives in the curriculum session (written in a draft, locked once published)
 *  - time is a guide, never a judge (owner 5/12): the report looks at the parts, the minutes are only shown;
 *    the one exception = the practical part under its minimum with no waiting reason
 *  - MUST has no skip at all; SHOULD needs a reason; OPTIONAL is one tap
 * Tests: tests/lesson-plan.test.ts.
 */
import { z } from 'zod'

export const PART_TYPES = ['HOOK', 'LEARN', 'BUILD', 'DEBUG', 'SHOW', 'TEST', 'QUESTION', 'EXTERNAL', 'BREAK', 'EXIT'] as const
export type PartType = (typeof PART_TYPES)[number]
export const PART_LABEL: Record<PartType, [string, string, string]> = {
  HOOK: ['Hook', 'افتتاحية', '🎬'], LEARN: ['Learn', 'شرح', '💡'], BUILD: ['Build', 'عملي', '🛠️'], DEBUG: ['Debug', 'تصحيح', '🐞'], SHOW: ['Show', 'عرض', '🎤'],
  TEST: ['Test the new piece', 'اختبار القطعة', '🔌'], QUESTION: ['Question', 'سؤال', '❓'], EXTERNAL: ['Another program', 'برنامج خارجي', '💻'], BREAK: ['Break', 'استراحة', '☕'], EXIT: ['Exit card', 'كارت خروج', '👋'],
}
export const NEEDS = ['MUST', 'SHOULD', 'OPTIONAL'] as const
export type Need = (typeof NEEDS)[number]
export const NEED_LABEL: Record<Need, [string, string]> = { MUST: ['Must', 'لازم'], SHOULD: ['Important', 'مهم'], OPTIONAL: ['Optional', 'اختياري'] }
/** the hands work of a session */
const PRACTICE: readonly string[] = ['BUILD', 'DEBUG', 'TEST', 'EXTERNAL']
export const isPractice = (type: string) => PRACTICE.includes(type)
/** parts where the children work in teams */
export const isTeamPart = (type: string) => ['BUILD', 'TEST', 'EXTERNAL'].includes(type)

const line = (n: number) => z.string().trim().max(n).default('')
const lines = (n: number, max = 20) => z.array(z.string().trim().max(n)).max(max).default([]).transform((x) => x.filter(Boolean))
const fault = z.object({ problem: line(200), cause: line(200), fix: line(300) })
const partSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/), type: z.enum(PART_TYPES), title: line(120), minutes: z.number().int().min(1).max(240), need: z.enum(NEEDS),
  teacher: line(1500), student: line(1500), script: line(4000), mistakes: line(1500), blockIds: z.array(z.string().max(40)).max(40).default([]),
  /** a safety check the instructor ticks before the part starts (batteries, tools, soldering) */
  safety: z.boolean().default(false),
  /** the session marks (keys) the children show in this part: the instructor looks for them here */
  markKeys: z.array(z.string().max(40)).max(3).default([]),
  /** practical: the points the instructor confirms, in order */
  points: lines(160, 8),
  /** another program: the ready code the children copy or download */
  code: z.string().max(20000).default(''), codeLang: z.enum(['', 'ino', 'py', 'js', 'txt']).default(''), steps: line(2000),
})
export const planSchema = z.object({
  parts: z.array(partSchema).max(30),
  perTeam: z.number().int().min(1).max(10).default(2),
  materials: z.array(z.object({ item: line(160), count: z.number().int().min(1).max(99).default(1), per: z.enum(['STUDENT', 'TEAM', 'GROUP']).default('TEAM') })).max(40).default([]).transform((x) => x.filter((m) => m.item)),
  setup: lines(200), safety: lines(200), objective: line(600),
  newPiece: z.boolean().default(false),
  pieceTest: z.object({ piece: line(160), program: line(8000), expect: line(400), ifNot: line(1500) }).default({}),
  bug: fault.default({}), errors: z.array(fault).max(20).default([]).transform((x) => x.filter((e) => e.problem)),
  challenges: z.object({ basic: line(500), harder: line(500), extra: line(500) }).default({}),
  support: line(1000), parentMessage: line(1000), homework: line(1000), next: line(500),
})
export type LessonPlan = z.infer<typeof planSchema>
export type PlanPart = LessonPlan['parts'][number]
export type PlanInput = z.input<typeof planSchema>

/** What is stored → a plan (null = no plan). Never throws. */
export function readPlan(raw: unknown): LessonPlan | null {
  const r = planSchema.safeParse(raw)
  return r.success && r.data.parts.length ? r.data : null
}
export const newPartId = () => Math.random().toString(36).slice(2, 8) || 'p1'

// ───────── the doc-builder file (S212) ─────────
const s = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const list = (v: unknown) => (Array.isArray(v) ? v : [])
const TYPE_WORDS: [RegExp, PartType][] = [[/hook|افتتاح/i, 'HOOK'], [/primm|learn|شرح/i, 'LEARN'], [/build|عملي|تركيب/i, 'BUILD'], [/debug|تصحيح|غلط/i, 'DEBUG'], [/show|عرض/i, 'SHOW'], [/test|اختبار|🔌/i, 'TEST'], [/quiz|question|سؤال/i, 'QUESTION'], [/break|استراحة/i, 'BREAK'], [/exit|خروج/i, 'EXIT']]
/** «1 لكل طالبين» → one a team of two; «2 لكل طالب» → each student; anything else = for the whole group. */
export function readQty(q: string): { count: number; per: 'STUDENT' | 'TEAM' | 'GROUP'; perTeam: number | null } {
  const t = q.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))), count = Math.min(99, Math.max(1, parseInt(/\d+/.exec(t)?.[0] ?? '1', 10)))
  const n = /لكل\s+(\d+)\s*طلا/.exec(t) ?? /per\s+(\d+)\s*student/i.exec(t)
  if (n) return { count, per: 'TEAM', perTeam: Math.min(10, Math.max(1, Number(n[1]))) }
  if (/لكل\s+طالبين|per pair/i.test(t)) return { count, per: 'TEAM', perTeam: 2 }
  if (/لكل\s+(فريق|فرقة)|per team/i.test(t)) return { count, per: 'TEAM', perTeam: null }
  if (/لكل\s+طالب|per student|each/i.test(t)) return { count, per: 'STUDENT', perTeam: null }
  return { count, per: 'GROUP', perTeam: null }
}
/** The file of the curriculum team fills the whole plan. Returns null when it is not such a file. */
// the team's file writes «Hook», «Build», «PRIMM …»: a kind, not a title — left empty, each reader sees its name in his language
const JUST_KIND = /^(hook|learn|build|debug|show|test|break|question|exit|primm\b.*)$/i
export function planFromFile(raw: unknown): { plan: LessonPlan; duration: number | null; titleAr: string; titleEn: string } | null {
  const f = raw as Record<string, unknown> | null
  if (!f || typeof f !== 'object' || !list(f.timeline).length) return null
  const bug = (x: unknown) => { const b = (x ?? {}) as Record<string, unknown>; return { problem: s(b.problem, 200), cause: s(b.cause, 200), fix: s(b.fix, 300) } }
  const qty = (list(f.materials) as Record<string, unknown>[]).map((m) => ({ item: s(m.item, 160), ...readQty(String(m.qty ?? '1')) })), errors = list(f.common_errors).map(bug)
  const ch = (f.challenges ?? {}) as Record<string, unknown>, steps = list(f.steps).map((x) => s(x, 160)).filter(Boolean).slice(0, 8)
  const parts = (list(f.timeline) as Record<string, unknown>[]).slice(0, 30).map((t, i) => {
    const title = s(t.part, 120), type = TYPE_WORDS.find(([re]) => re.test(title))?.[1] ?? 'LEARN'
    return {
      id: `p${i + 1}`, type, title: JUST_KIND.test(title) ? '' : title, minutes: Math.min(240, Math.max(1, Math.round(Number(t.min) || 5))), need: (type === 'BUILD' || type === 'TEST' ? 'MUST' : type === 'BREAK' ? 'OPTIONAL' : 'SHOULD') as Need,
      teacher: s(t.trainer, 1500), student: s(t.student, 1500), points: type === 'BUILD' ? steps : [],
      script: type === 'HOOK' ? [s(f.story, 1500), s(f.mission_text, 500)].filter(Boolean).join('\n') : type === 'LEARN' ? s(f.predict, 1500) : '',
      mistakes: type === 'BUILD' ? errors.map((e) => `${e.problem}: ${e.fix}`).join('\n').slice(0, 1500) : type === 'DEBUG' ? Object.values(bug(f.bug)).filter(Boolean).join(' — ') : '',
    }
  })
  const r = planSchema.safeParse({
    parts, perTeam: qty.find((q) => q.perTeam)?.perTeam ?? 2, materials: qty.map(({ perTeam: _p, ...q }) => q), setup: list(f.setup).map((x) => s(x, 200)), safety: list(f.safety).map((x) => s(x, 200)),
    objective: s(f.objective, 600), newPiece: parts.some((p) => p.type === 'TEST'), bug: bug(f.bug), errors: errors.slice(0, 20), challenges: { basic: s(ch.basic, 500), harder: s(ch.harder, 500), extra: s(ch.extra, 500) },
    support: s(f.support, 1000), parentMessage: s(f.parent_message, 1000), homework: s(f.homework, 1000), next: s(f.next, 500),
  })
  return r.success ? { plan: r.data, duration: Number(f.duration_min) || null, titleAr: s(f.title_ar, 200), titleEn: s(f.title_en, 200) } : null
}

// ───────── settings + programmes ─────────
export const PROGRAMS = ['EXPLORERS', 'BUILDERS', 'ENGINEER', 'INNOVATORS'] as const
export type Program = (typeof PROGRAMS)[number]
export const PROGRAM_LABEL: Record<Program, [string, string]> = { EXPLORERS: ['Explorers', 'Explorers'], BUILDERS: ['Builders', 'Builders'], ENGINEER: ['Engineer', 'Engineer'], INNOVATORS: ['Innovators', 'Innovators'] }
/** From the names of the track / course / level (null = not one of the four). */
export function programOf(...names: (string | null | undefined)[]): Program | null {
  const t = names.join(' ')
  return /explor|اكسبلور|مستكشف/i.test(t) ? 'EXPLORERS' : /build|بيلدر/i.test(t) ? 'BUILDERS' : /engineer|مهندس/i.test(t) ? 'ENGINEER' : /innov|مبتكر/i.test(t) ? 'INNOVATORS' : null
}
const pct = (d: number) => z.number().int().min(0).max(100).default(d)
export const qualitySettingsSchema = z.object({
  /** a planned session is taught from the live screen; attendance without it = «no plan» in the report + a word to the branch manager */
  liveRequired: z.boolean().default(true),
  /** the instructor sees the report of his own sessions (never compared with others) */
  teacherSees: z.boolean().default(true),
  minPractice: z.object({ EXPLORERS: pct(40), BUILDERS: pct(45), ENGINEER: pct(50), INNOVATORS: pct(50), OTHER: pct(40) }).default({}),
  /** families may open the pictures of the work (hands and kit only) */
  parentsSeePhotos: z.boolean().default(true),
  /** hours before the session: preparation not done by then → the branch manager */
  prepHours: z.number().int().min(1).max(24).default(1),
})
export type QualitySettings = z.infer<typeof qualitySettingsSchema>
export const minPracticeOf = (q: QualitySettings, p: Program | null) => q.minPractice[p ?? 'OTHER']

// ───────── publishing (S211) ─────────
export const plannedMinutes = (p: Pick<LessonPlan, 'parts'>) => p.parts.reduce((n, x) => n + x.minutes, 0)
export const practiceMinutes = (p: Pick<LessonPlan, 'parts'>) => p.parts.filter((x) => isPractice(x.type)).reduce((n, x) => n + x.minutes, 0)
/** Why the plan may not be published yet (empty = fine). */
export function planProblems(p: LessonPlan, duration: number | null, minPct: number): { en: string; ar: string }[] {
  const out: { en: string; ar: string }[] = [], total = plannedMinutes(p), practice = practiceMinutes(p)
  if (duration && Math.abs(total - duration) > 5) out.push({ en: `The parts add up to ${total} minutes; the session is ${duration}`, ar: `مجموع الأجزاء ${total} دقيقة، والحصة ${duration}` })
  if (total && (practice / total) * 100 < minPct) out.push({ en: `Practical work is ${Math.round((practice / total) * 100)}% of the time; at least ${minPct}% is needed`, ar: `العملي ${Math.round((practice / total) * 100)}% من الوقت، والمطلوب ${minPct}% على الأقل` })
  if (p.newPiece && !p.parts.some((x) => x.type === 'TEST')) out.push({ en: 'There is a new piece: add the part «Test the new piece»', ar: 'فيه قطعة جديدة: ضيف جزء «اختبار القطعة 🔌»' })
  if (!p.parts.some((x) => x.need === 'MUST')) out.push({ en: 'At least one part must be «Must»', ar: 'لازم جزء واحد على الأقل يكون «لازم»' })
  if (p.parts.some((x) => x.safety) && !p.safety.length) out.push({ en: 'A part needs a safety check, but the safety list is empty', ar: 'فيه جزء عليه تشيك أمان، بس قايمة الأمان فاضية' })
  return out
}

// ───────── in the class (S193–S198) ─────────
export const SKIP_REASONS = { TIME: ['No time left', 'الوقت خلص'], AHEAD: ['The students already know it', 'الطلاب سابقين'], DEVICES: ['A problem with the devices', 'عطل أجهزة'], OTHER: ['Something else', 'سبب تاني'] } as const
export const WAIT_REASONS = { LATE_STUDENT: ['A student is late', 'طالب متأخر'], NET: ['Waiting for a device or the internet', 'مستنيين جهاز أو النت'], KIT: ['A problem with the kit', 'عطل في الكيت'], PARENT: ['Waiting for a parent', 'مستنيين ولي أمر'], OTHER: ['Something else', 'سبب تاني'] } as const
export type SkipReason = keyof typeof SKIP_REASONS
export type WaitReason = keyof typeof WAIT_REASONS

export interface Wait { reason: string; note?: string | null; from: string; to: string | null }
export interface PartLog { partId: string; type: string; title: string; need: string; planned: number; status: string; reason: string | null; note: string | null; startedAt: string | Date; endedAt: string | Date | null; waits: Wait[]; safetyOk?: boolean }
const ms = (d: string | Date) => new Date(d).getTime()
export const waitedMs = (waits: Wait[], end: number) => waits.reduce((n, w) => n + Math.max(0, (w.to ? ms(w.to) : end) - ms(w.from)), 0)
/** Minutes really spent on a part, without the waiting. */
export const spentMinutes = (l: Pick<PartLog, 'startedAt' | 'endedAt' | 'waits'>, now = Date.now()) => { const end = l.endedAt ? ms(l.endedAt) : now; return Math.max(0, Math.round((end - ms(l.startedAt) - waitedMs(l.waits, end)) / 60_000)) }

/** Where the class is: the running part and the next one of the plan. */
export function whereNow<T extends { partId: string; status: string }>(plan: LessonPlan, logs: T[]) {
  const seen = new Set(logs.map((l) => l.partId))
  return { running: logs.find((l) => l.status === 'RUNNING') ?? null, next: plan.parts.find((p) => !seen.has(p.id)) ?? null, left: plan.parts.filter((p) => !seen.has(p.id)) }
}
/** May this part be skipped, and what is asked first? */
export function skipAsk(need: string, reason?: string | null, note?: string | null): 'OK' | 'NO' | 'REASON' {
  if (need === 'MUST') return 'NO'
  if (need === 'OPTIONAL') return 'OK'
  return reason && Object.keys(SKIP_REASONS).includes(reason) && (reason !== 'OTHER' || (note ?? '').trim().length >= 3) ? 'OK' : 'REASON'
}
/** «Help me catch up»: the optional parts not done yet, then the important ones (never a MUST). Asked by the instructor, never shown by itself. */
export const catchUp = (left: PlanPart[]) => [...left.filter((p) => p.need === 'OPTIONAL'), ...left.filter((p) => p.need === 'SHOULD')]

// ───────── the report (S196) ─────────
const WEIGHT: Record<string, number> = { MUST: 3, SHOULD: 1, OPTIONAL: 0 }
export type Colour = 'GREEN' | 'YELLOW' | 'RED'
export interface LiveReport {
  pct: number; colour: Colour; missedMust: string[]; skipped: { title: string; need: string; reason: string | null; note: string | null }[]; added: { title: string; note: string | null }[]
  practice: { planned: number; spent: number; min: number; low: boolean }; waits: { reason: string; minutes: number }[]; parts: { title: string; type: string; need: string; planned: number; spent: number | null; status: string; reason: string | null }[]
}
export function liveReport(plan: LessonPlan, logs: PartLog[], minPct: number, now = Date.now()): LiveReport {
  const by = new Map(logs.map((l) => [l.partId, l]))
  const rows = plan.parts.map((p) => { const l = by.get(p.id); return { title: p.title || PART_LABEL[p.type][1], type: p.type as string, need: p.need as string, planned: p.minutes, spent: l && l.status !== 'SKIPPED' ? spentMinutes(l, now) : null, status: l?.status === 'RUNNING' ? 'DONE' : l?.status ?? 'MISSED', reason: l?.reason ?? null, note: l?.note ?? null } })
  const full = rows.reduce((n, r) => n + WEIGHT[r.need], 0)
  const got = rows.reduce((n, r) => n + WEIGHT[r.need] * (r.status === 'DONE' ? 1 : r.status === 'SKIPPED' && r.reason ? 0.5 : 0), 0)
  const planned = plannedMinutes(plan), spent = rows.filter((r) => isPractice(r.type)).reduce((n, r) => n + (r.spent ?? 0), 0)
  const min = Math.round((planned * minPct) / 100), waits = new Map<string, number>()
  for (const l of logs) for (const w of l.waits) waits.set(w.reason, (waits.get(w.reason) ?? 0) + waitedMs([w], l.endedAt ? ms(l.endedAt) : now) / 60_000)
  const low = spent < min && !waits.size, missedMust = rows.filter((r) => r.need === 'MUST' && r.status !== 'DONE').map((r) => r.title)
  const pctDone = Math.max(0, Math.round((full ? got / full : 1) * 100) - (low ? 10 : 0))
  return {
    pct: pctDone, colour: missedMust.length || pctDone < 60 ? 'RED' : pctDone >= 85 ? 'GREEN' : 'YELLOW', missedMust,
    skipped: rows.filter((r) => r.status === 'SKIPPED').map((r) => ({ title: r.title, need: r.need, reason: r.reason, note: r.note })),
    added: logs.filter((l) => l.status === 'ADDED').map((l) => ({ title: l.title, note: l.note })),
    practice: { planned: practiceMinutes(plan), spent, min, low }, waits: [...waits].map(([reason, m]) => ({ reason, minutes: Math.round(m) })).sort((a, b) => b.minutes - a.minutes),
    parts: rows.map(({ note: _n, ...r }) => r),
  }
}

// ───────── preparation (S206) ─────────
export const teamsFor = (students: number, perTeam: number) => Math.max(1, Math.ceil(students / Math.max(1, perTeam)))
export const materialsFor = (p: LessonPlan, students: number) => p.materials.map((m) => ({ item: m.item, count: m.count * (m.per === 'STUDENT' ? Math.max(1, students) : m.per === 'TEAM' ? teamsFor(students, p.perTeam) : 1) }))
