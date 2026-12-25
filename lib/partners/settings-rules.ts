/**
 * S2411 + S556 (owner 24/12): ONE place for a partner's choices. Pure (only the Arabic-count helper).
 *
 * Layers, the most exact wins: built-in default < built-in preset of the partner's kind (S556) < the company (AppSetting
 * `partners.settings`.company) < the company's layer for that kind (`.kinds`) < the partner itself (`Partner.switches`, where the
 * portal switches already live). A layer holds only what it changes: a missing key means «as the layer under it».
 *
 * Every new partner choice is ONE more field in `SPECS` (+ its default): the card, the API and the layers pick it up.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

type FieldSpec =
  | { t: 'bool' }
  | { t: 'int'; min: number; max: number }
  | { t: 'enum'; values: readonly string[] }
  | { t: 'months' }

export const ATTENDANCE_MODES = ['OFF', 'AFTER_SESSION', 'NEXT_MORNING'] as const
export type AttendanceMode = (typeof ATTENDANCE_MODES)[number]

/** The sections of the card and their fields. */
export const SPECS = {
  reports: { monthly: { t: 'bool' }, sendDay: { t: 'int', min: 1, max: 10 }, term: { t: 'bool' }, termEndMonths: { t: 'months' }, withStatement: { t: 'bool' }, whatsapp: { t: 'bool' } },
  attendance: { mode: { t: 'enum', values: ATTENDANCE_MODES }, names: { t: 'bool' }, whatsapp: { t: 'bool' } },
  notices: { substitute: { t: 'bool' }, substituteName: { t: 'bool' }, whatsapp: { t: 'bool' } },
  branding: { certificates: { t: 'bool' }, reports: { t: 'bool' }, forms: { t: 'bool' } },
  guide: { window: { t: 'bool' }, before: { t: 'int', min: 0, max: 14 }, after: { t: 'int', min: 0, max: 14 }, weekFile: { t: 'bool' }, oneDevice: { t: 'bool' } },
} as const satisfies Record<string, Record<string, FieldSpec>>

export interface ReportPrefs {
  /** S2405: the month's report goes to the partner's managers by itself */
  monthly: boolean
  /** the first day of the month it may go (1–10; statements are made in the first 10 days) */
  sendDay: number
  /** S2405: the term («impact») report too, after the months in `termEndMonths` */
  term: boolean
  /** months (1–12) that END a term: the report of that month also carries the term report */
  termEndMonths: number[]
  /** S2413: the month's statement in the same message (not a message of its own) */
  withStatement: boolean
  /** also by WhatsApp to the managers' numbers (when the WhatsApp keys are set) */
  whatsapp: boolean
}
export interface AttendancePrefs {
  /** S2406: who attended, sent to the partner: right after the session is saved, the next morning (yesterday's sessions), or never */
  mode: AttendanceMode
  /** the children's first names (else numbers only); the partner's «children without names» switch always wins */
  names: boolean
  /** also by WhatsApp */
  whatsapp: boolean
}
export interface NoticePrefs {
  /** S2425: a session of theirs is given by another instructor → the partner is told (with his first name when the partner sees trainer names) */
  substitute: boolean
  /** S2425 (owner: «باسمه»): with the substitute's first name — the school knows who comes in */
  substituteName: boolean
  /** also by WhatsApp */
  whatsapp: boolean
}
export interface BrandingPrefs {
  /** S2410 + S133: the partner's logo beside ours on its children's certificates (when it uploaded one) */
  certificates: boolean
  /** S2410: the partner's logo on the reports and timetables it prints from its portal */
  reports: boolean
  /** S133: the partner's logo on the forms of its places (and their answers ring its managers' bell) */
  forms: boolean
}
/** 2-د: THEIR teachers and our curriculum (TechNova's own instructors are never limited) */
export interface GuidePrefs {
  /** S2782: a session guide opens `before` days before the session and closes `after` days after it */
  window: boolean
  before: number
  after: number
  /** S2783: the guide also needs the code on the printed file of that session */
  weekFile: boolean
  /** S2784: signing in on a new device signs the old one out */
  oneDevice: boolean
}
export interface PartnerPrefs { reports: ReportPrefs; attendance: AttendancePrefs; notices: NoticePrefs; branding: BrandingPrefs; guide: GuidePrefs }
export type Section = keyof PartnerPrefs
export type Layer = { [S in Section]?: Partial<PartnerPrefs[S]> }

export const DEFAULT_PREFS: PartnerPrefs = {
  reports: { monthly: true, sendDay: 1, term: true, termEndMonths: [1, 6], withStatement: true, whatsapp: true },
  attendance: { mode: 'OFF', names: true, whatsapp: false },
  notices: { substitute: true, substituteName: true, whatsapp: true },
  branding: { certificates: false, reports: true, forms: true },
  guide: { window: false, before: 2, after: 1, weekFile: false, oneDevice: false },
}

export const PARTNER_KINDS = ['SCHOOL', 'NURSERY', 'CENTER', 'ACADEMY', 'COMPANY', 'GOVERNMENT', 'NGO', 'OTHER'] as const
export type PartnerKind = (typeof PARTNER_KINDS)[number]

/** S556: what a NEW kind of partner starts with (the company may change any of it for the kind, or for one partner). */
export const KIND_PRESETS: Partial<Record<PartnerKind, Layer>> = {
  SCHOOL: { attendance: { mode: 'NEXT_MORNING' }, branding: { certificates: true } },
  NURSERY: { attendance: { mode: 'AFTER_SESSION' }, branding: { certificates: true }, guide: { window: true, oneDevice: true } },
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

function cleanField(spec: FieldSpec, v: unknown): unknown {
  switch (spec.t) {
    case 'bool': return typeof v === 'boolean' ? v : undefined
    case 'int': { const n = Math.round(Number(v)); return v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(n) && n >= spec.min && n <= spec.max ? n : undefined }
    case 'enum': return typeof v === 'string' && spec.values.includes(v) ? v : undefined
    case 'months': return Array.isArray(v) ? [...new Set(v.map((x) => Math.round(Number(x))).filter((n) => Number.isFinite(n) && n >= 1 && n <= 12))].sort((a, b) => a - b) : undefined
  }
}

/** One layer made safe: only the keys it really sets (wrong values are dropped, never turned into a default). */
export function cleanLayer(raw: unknown): Layer {
  const o = obj(raw)
  const out: Record<string, Record<string, unknown>> = {}
  for (const [section, fields] of Object.entries(SPECS)) {
    const src = obj(o[section])
    const sec: Record<string, unknown> = {}
    for (const [k, spec] of Object.entries(fields)) { const v = cleanField(spec as FieldSpec, src[k]); if (v !== undefined) sec[k] = v }
    if (Object.keys(sec).length) out[section] = sec
  }
  return out as Layer
}
/** kept for the first callers (reports only) */
export const cleanReportLayer = (raw: unknown): Partial<ReportPrefs> => cleanLayer({ reports: raw }).reports ?? {}

/** The company layer + one layer per kind, as kept in AppSetting `partners.settings`. */
export interface CompanyPrefs { company: Layer; kinds: Partial<Record<PartnerKind, Layer>> }
export function cleanCompany(raw: unknown): CompanyPrefs {
  const o = obj(raw)
  const kinds: CompanyPrefs['kinds'] = {}
  const k = obj(o.kinds)
  for (const kind of PARTNER_KINDS) { const l = cleanLayer(k[kind]); if (Object.keys(l).length) kinds[kind] = l }
  return { company: cleanLayer(o.company), kinds }
}

const isKind = (k: string | null | undefined): k is PartnerKind => (PARTNER_KINDS as readonly string[]).includes(k ?? '')

/** The layers under the partner, bottom first. */
function layersOf(company: CompanyPrefs, kind: string | null | undefined): Layer[] {
  return [isKind(kind) ? KIND_PRESETS[kind] ?? {} : {}, company.company, isKind(kind) ? company.kinds[kind] ?? {} : {}]
}

/** The settings one partner works by. */
export function resolvePrefs(company: CompanyPrefs, kind: string | null | undefined, partnerLayer: unknown): PartnerPrefs {
  const layers = [...layersOf(company, kind), cleanLayer(partnerLayer)]
  const out = {} as Record<Section, Record<string, unknown>>
  for (const section of Object.keys(SPECS) as Section[]) out[section] = Object.assign({}, DEFAULT_PREFS[section], ...layers.map((l) => l[section] ?? {}))
  return out as unknown as PartnerPrefs
}
/** What applies UNDER a layer that is being edited (company: default; a kind: + its preset + company). */
export function underOf(company: CompanyPrefs, kind: string | null): PartnerPrefs {
  if (!kind) return resolvePrefs({ company: {}, kinds: {} }, null, null)
  return resolvePrefs({ company: company.company, kinds: {} }, kind, null)
}

export type Source = 'PARTNER' | 'KIND' | 'COMPANY' | 'PRESET' | 'DEFAULT'
/** Where one choice comes from (for the card: «as the company» / «as schools» / «this partner»). */
export function sourceOf<S extends Section>(company: CompanyPrefs, kind: string | null | undefined, partnerLayer: unknown, section: S, key: keyof PartnerPrefs[S]): Source {
  const has = (l: Layer | undefined) => (l?.[section] as Record<string, unknown> | undefined)?.[key as string] !== undefined
  if (has(cleanLayer(partnerLayer))) return 'PARTNER'
  if (isKind(kind) && has(company.kinds[kind])) return 'KIND'
  if (has(company.company)) return 'COMPANY'
  if (isKind(kind) && has(KIND_PRESETS[kind])) return 'PRESET'
  return 'DEFAULT'
}
export function sourcesOf(company: CompanyPrefs, kind: string | null | undefined, partnerLayer: unknown) {
  const out = {} as Record<Section, Record<string, Source>>
  for (const section of Object.keys(SPECS) as Section[]) {
    out[section] = {}
    for (const key of Object.keys(SPECS[section])) out[section][key] = sourceOf(company, kind, partnerLayer, section, key as never)
  }
  return out
}

// ── S2405: when the month's report goes ─────────────────────────────────────

/** The day (Cairo, YYYY-MM-DD) is inside the sending window of the month: from `sendDay` to day 10. */
export function reportWindow(today: string, p: ReportPrefs): boolean {
  const d = Number(today.slice(8, 10))
  return p.monthly && d >= p.sendDay && d <= 10
}
/** The month whose report goes now (the month before `today`). */
export function reportMonthOf(today: string): string {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
/** Does the report of month `ym` also close a term? */
export const endsTerm = (ym: string, p: ReportPrefs) => p.term && p.termEndMonths.includes(Number(ym.slice(5, 7)))

/** Is there anything to tell? (no sessions and no statement → nothing is sent) */
export const worthSending = (groups: number, statements: number) => groups > 0 || statements > 0

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthAr = (ym: string) => `${AR_MONTHS[Number(ym.slice(5, 7)) - 1] ?? ''} ${ym.slice(0, 4)}`
export const monthEn = (ym: string) => `${EN_MONTHS[Number(ym.slice(5, 7)) - 1] ?? ''} ${ym.slice(0, 4)}`

export interface MonthFacts { students: number; sessionsHeld: number; attendancePct: number | null; certificates: number; groups: number }
export interface StatementFact { number: string; reviewUntil: string | null }

/** S2405 + S2413: ONE message for the month — the report's numbers, the term report when the month ends a term, and the statement. */
export function monthMessage(ym: string, f: MonthFacts | null, statements: StatementFact[], term: boolean) {
  const en: string[] = [], ar: string[] = []
  if (f && f.groups > 0) {
    en.push(`${f.students} children · ${f.sessionsHeld} sessions held${f.attendancePct != null ? ` · attendance ${f.attendancePct}%` : ''}${f.certificates ? ` · ${f.certificates} certificates` : ''}.`)
    ar.push(`${arCount(f.students, AR_NOUN.child)} · ${arCount(f.sessionsHeld, AR_NOUN.session)} اتعملت${f.attendancePct != null ? ` · الحضور ${f.attendancePct}%` : ''}${f.certificates ? ` · ${arCount(f.certificates, AR_NOUN.certificate)}` : ''}.`)
    en.push(term ? 'The term report is ready too (print it as PDF from the Reports screen).' : 'The full report is on the Reports screen.')
    ar.push(term ? 'وتقرير الترم جاهز كمان (اطبعه PDF من شاشة التقارير).' : 'التقرير كامل في شاشة التقارير.')
  }
  for (const s of statements) {
    en.push(`Statement ${s.number} is ready for your review${s.reviewUntil ? ` (until ${s.reviewUntil})` : ''} on the Money screen.`)
    ar.push(`وكشف الحساب ${s.number} جاهز لمراجعتكم${s.reviewUntil ? ` (لحد ${s.reviewUntil})` : ''} في شاشة الفلوس.`)
  }
  const hasReport = !!f && f.groups > 0
  const title = hasReport ? `${term ? 'Term and month' : 'Month'} report: ${monthEn(ym)}` : `Statement for ${monthEn(ym)}`
  const titleAr = hasReport ? `${term ? 'تقرير الترم والشهر' : 'تقرير شهر'}: ${monthAr(ym)}` : `كشف حساب ${monthAr(ym)}`
  return { title, titleAr, message: en.join(' '), messageAr: ar.join(' ') }
}

// ── S2406: the attendance sheet of one session to the partner ─────────────────────────────────────────────────
export interface SheetFacts { group: string; day: string; dayAr: string; present: number; late: number; total: number; absentNames: string[] | null }
/** ONE short message: how many came, who did not (first names only, never a parent's name or number). */
export function attendanceMessage(f: SheetFacts) {
  const came = f.present + f.late
  const absent = f.total - came
  const pct = f.total ? Math.round((came / f.total) * 100) : 0
  const namesAr = f.absentNames?.length ? `\nغاب: ${f.absentNames.join('، ')}` : ''
  const namesEn = f.absentNames?.length ? `\nAbsent: ${f.absentNames.join(', ')}` : ''
  return {
    title: `Attendance: ${f.group}`,
    titleAr: `الحضور: ${f.group}`,
    message: `${f.group} · ${f.day}\nCame ${came} of ${f.total} (${pct}%)${f.late ? `, ${f.late} late` : ''}${absent ? `, ${absent} absent` : ''}.${namesEn}`,
    messageAr: `${f.group} · ${f.dayAr}\nحضر ${came} من ${arCount(f.total, AR_NOUN.child)} (${pct}%)${f.late ? `، ${f.late} متأخر` : ''}${absent ? `، ${absent} غياب` : ''}.${namesAr}`,
  }
}

// ── S2408: the term timetable ────────────────────────────────────────────────────────────────────────────────────
/** From today to the end of the term: the last day of the next month in `termEndMonths` (at most ~5 months; none = 4 months). */
export function termRange(today: string, termEndMonths: number[]): { from: string; to: string } {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
  let end: { y: number; m: number } | null = null
  for (let i = 0; i < 6 && !end; i++) {
    const mm = ((m - 1 + i) % 12) + 1, yy = y + Math.floor((m - 1 + i) / 12)
    if (termEndMonths.includes(mm)) end = { y: yy, m: mm }
  }
  if (!end) { const k = m - 1 + 3; end = { y: y + Math.floor(k / 12), m: (k % 12) + 1 } }
  const last = new Date(Date.UTC(end.y, end.m, 0)).toISOString().slice(0, 10)
  return { from: today, to: last }
}

// ── S2425: another instructor for one session ───────────────────────────────────────────────────────────────────
export function substituteMessage(group: string, day: string, dayAr: string, time: string | null, trainer: string | null) {
  return {
    title: `Another instructor: ${group}`,
    titleAr: `مدرب تاني: ${group}`,
    message: `The ${group} session on ${day}${time ? ` at ${time}` : ''} will be given by another TechNova instructor${trainer ? ` (${trainer})` : ''}. Same time, same place.`,
    messageAr: `حصة ${group} يوم ${dayAr}${time ? ` الساعة ${time}` : ''} هيديها مدرب تاني من TechNova${trainer ? ` (${trainer})` : ''}. نفس الميعاد ونفس المكان.`,
  }
}
