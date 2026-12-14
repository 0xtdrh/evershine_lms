import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/**
 * Partners B3 (owner 11/12): registration from the portal, «students you brought», the monthly and term reports, requests
 * to TechNova and notices to partners — the pure rules. No database here.
 */

export interface GrowthSettings { incentivePerStudent: number; monthsToCount: number; waitingForGroup: number }
export const DEFAULT_GROWTH: GrowthSettings = { incentivePerStudent: 0, monthsToCount: 2, waitingForGroup: 8 }
const int = (v: unknown, min: number, max: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : d }
export function cleanGrowth(raw: unknown): GrowthSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    incentivePerStudent: int(r.incentivePerStudent, 0, 100_000, DEFAULT_GROWTH.incentivePerStudent),
    monthsToCount: int(r.monthsToCount, 1, 12, DEFAULT_GROWTH.monthsToCount),
    waitingForGroup: int(r.waitingForGroup, 2, 60, DEFAULT_GROWTH.waitingForGroup),
  }
}

export const LEAD_KINDS = ['REGISTER', 'TRIAL', 'WAITING'] as const
export type LeadKind = (typeof LEAD_KINDS)[number]
export const LEAD_STATES = ['NEW', 'CONTACTED', 'ENROLLED', 'DROPPED'] as const
export type LeadState = (typeof LEAD_STATES)[number]
export const LEAD_KIND_LABELS: Record<LeadKind, { en: string; ar: string }> = {
  REGISTER: { en: 'Registration', ar: 'تسجيل' }, TRIAL: { en: 'Trial session', ar: 'حصة تجريبية' }, WAITING: { en: 'Waiting list', ar: 'قائمة انتظار' },
}
export const LEAD_STATE_LABELS: Record<LeadState, { en: string; ar: string }> = {
  NEW: { en: 'Received', ar: 'وصلنا' }, CONTACTED: { en: 'We called the family', ar: 'كلّمنا العيلة' }, ENROLLED: { en: 'Enrolled', ar: 'اتسجّل' }, DROPPED: { en: 'Did not continue', ar: 'ماكمّلش' },
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const latin = (s: string) => s.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)))
/** An Egyptian mobile as 01xxxxxxxxx, or null. Accepts +20 / 0020 / a lost leading 0 (Excel) / Arabic digits. */
export function mobileOf(raw: unknown): string | null {
  let d = latin(String(raw ?? '')).replace(/[^\d]/g, '')
  if (d.startsWith('0020')) d = d.slice(4)
  else if (d.startsWith('20') && d.length === 12) d = d.slice(2)
  if (d.length === 10 && d.startsWith('1')) d = `0${d}`
  return /^01[0125]\d{8}$/.test(d) ? d : null
}
/** A birth date as YYYY-MM-DD, or null. Accepts YYYY-MM-DD and DD/MM/YYYY. */
export function birthOf(raw: unknown): string | null {
  const s = latin(String(raw ?? '')).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  let y = 0, mo = 0, d = 0
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3] } else {
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
    if (!m) return null
    d = +m[1]; mo = +m[2]; y = +m[3]
  }
  const t = new Date(Date.UTC(y, mo - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null
  return t.toISOString().slice(0, 10)
}
export const ageOn = (birth: string, today: string) => {
  let a = Number(today.slice(0, 4)) - Number(birth.slice(0, 4))
  if (today.slice(5) < birth.slice(5)) a--
  return a
}
// only text / numbers are a value: an object or a list sent on purpose is nothing (it used to be saved as «[object Object]»)
const clean = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

export interface LeadInput { childName?: unknown; birthDate?: unknown; parentName?: unknown; phone?: unknown; className?: unknown; note?: unknown }
export interface Lead { childName: string; birthDate: string | null; parentName: string | null; phone: string; className: string | null; note: string | null }
/** One child the body wants to register: the cleaned row, or what is wrong with it. */
export function leadOf(raw: LeadInput, today: string): { ok: true; lead: Lead } | { ok: false; message: string } {
  const childName = clean(raw.childName, 120)
  if (childName.length < 2 || /\d{5,}/.test(childName)) return { ok: false, message: 'Write the child\'s name · اكتب اسم الطفل' }
  const phone = mobileOf(raw.phone)
  if (!phone) return { ok: false, message: 'The parent\'s mobile is not right (01xxxxxxxxx) · موبايل ولي الأمر مش مظبوط (01xxxxxxxxx)' }
  const hasBirth = String(raw.birthDate ?? '').trim() !== ''
  const birthDate = hasBirth ? birthOf(raw.birthDate) : null
  if (hasBirth && !birthDate) return { ok: false, message: 'The birth date is not right (day/month/year) · تاريخ الميلاد مش مظبوط (يوم/شهر/سنة)' }
  if (birthDate) { const a = ageOn(birthDate, today); if (a < 3 || a > 25) return { ok: false, message: 'The age must be between 3 and 25 · السن لازم يبقى بين 3 و 25' } }
  return { ok: true, lead: { childName, birthDate, parentName: clean(raw.parentName, 120) || null, phone, className: clean(raw.className, 60) || null, note: clean(raw.note, 300) || null } }
}

/** Headers of the class-list file (Arabic or English) → our fields. */
const HEAD: [keyof LeadInput, RegExp][] = [
  ['childName', /^(child|student|name|child name|student name|الطفل|الطالب|اسم الطفل|اسم الطالب|الاسم)$/i],
  ['birthDate', /^(birth|birth date|date of birth|dob|تاريخ الميلاد|الميلاد)$/i],
  ['parentName', /^(parent|parent name|guardian|ولي الأمر|ولي الامر|اسم ولي الأمر|اسم ولي الامر)$/i],
  ['phone', /^(mobile|phone|parent mobile|parent phone|الموبايل|موبايل|رقم الموبايل|موبايل ولي الأمر|موبايل ولي الامر|التليفون)$/i],
  ['className', /^(class|grade|الفصل|الصف)$/i],
]
export const CLASS_LIST_MAX = 300
/** A sheet (first row = headers) → good rows + the rows to fix (with the sheet's row number). Same child + mobile twice = once. */
export function readClassList(rows: unknown[][], today: string): { good: Lead[]; bad: { row: number; message: string }[]; problem?: string } {
  if (!rows.length) return { good: [], bad: [], problem: 'The file is empty · الملف فاضي' }
  const cols = new Map<keyof LeadInput, number>()
  rows[0].forEach((h, i) => { const t = String(h ?? '').trim(); const hit = HEAD.find(([, re]) => re.test(t)); if (hit && !cols.has(hit[0])) cols.set(hit[0], i) })
  if (!cols.has('childName') || !cols.has('phone')) return { good: [], bad: [], problem: 'The first row must have «child name» and «mobile» columns · أول صف لازم يبقى فيه عمود «اسم الطفل» وعمود «الموبايل»' }
  const body = rows.slice(1).map((r, i) => ({ r, row: i + 2 })).filter(({ r }) => r.some((c) => String(c ?? '').trim() !== ''))
  if (body.length > CLASS_LIST_MAX) return { good: [], bad: [], problem: `At most ${CLASS_LIST_MAX} children in one file · أقصى عدد ${arCount(CLASS_LIST_MAX, AR_NOUN.child)} في الملف الواحد` }
  const good: Lead[] = [], bad: { row: number; message: string }[] = [], seen = new Set<string>()
  for (const { r, row } of body) {
    const pick = (k: keyof LeadInput) => (cols.has(k) ? r[cols.get(k)!] : undefined)
    const v = leadOf({ childName: pick('childName'), birthDate: pick('birthDate'), parentName: pick('parentName'), phone: pick('phone'), className: pick('className') }, today)
    if ('message' in v) { bad.push({ row, message: v.message }); continue }
    const key = `${v.lead.phone}|${v.lead.childName}`
    if (seen.has(key)) { bad.push({ row, message: 'Twice in the file · مكرر في الملف' }); continue }
    seen.add(key); good.push(v.lead)
  }
  return { good, bad }
}

/** What the body sees of a mobile it typed: the last 3 digits only (a screen left open shows nobody's number). */
export const maskMobile = (p: string) => `•••••••• ${p.slice(-3)}`

/** «Open a new group?» — enough children wait at this body. */
export const openGroupSuggested = (waiting: number, s: GrowthSettings) => waiting >= s.waitingForGroup

/** A child the body brought counts once he has been active for N months (first attendance N×30 days ago and still in a group). */
export function countsForIncentive(firstAttendance: string | null, active: boolean, today: string, s: GrowthSettings): boolean {
  if (!firstAttendance || !active) return false
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${firstAttendance}T00:00:00Z`)) / 86_400_000)
  return days >= s.monthsToCount * 30
}
export const incentiveDue = (counted: number, s: GrowthSettings) => Math.round(counted * s.incentivePerStudent * 100) / 100

export const ASK_KINDS = ['ADMIN', 'COMPLAINT', 'SUGGESTION'] as const
export type AskKind = (typeof ASK_KINDS)[number]
export const ASK_LABELS: Record<AskKind, { en: string; ar: string }> = {
  ADMIN: { en: 'A request', ar: 'طلب' }, COMPLAINT: { en: 'A complaint', ar: 'شكوى' }, SUGGESTION: { en: 'A suggestion', ar: 'اقتراح' },
}
export function askProblem(kind: unknown, text: string): string | null {
  if (!(ASK_KINDS as readonly unknown[]).includes(kind)) return 'Choose what it is · اختار نوعه'
  if (text.trim().length < 10) return 'Write a few more words · اكتب تفاصيل أكتر شوية'
  return null
}
export function noticeProblem(title: string, body: string): string | null {
  if (title.trim().length < 3) return 'Write the title · اكتب العنوان'
  if (body.trim().length < 5) return 'Write the notice · اكتب الإعلان'
  return null
}

const YM = /^\d{4}-(0[1-9]|1[0-2])$/
/** A month the report may be asked for: a real month, not in the future, at most 24 months back. */
export function reportMonth(raw: unknown, today: string): string | null {
  if (typeof raw !== 'string' || !YM.test(raw)) return null
  const now = today.slice(0, 7)
  if (raw > now) return null
  const back = (Number(now.slice(0, 4)) - Number(raw.slice(0, 4))) * 12 + Number(now.slice(5)) - Number(raw.slice(5))
  return back <= 24 ? raw : null
}
export function monthRange(ym: string): { from: string; to: string } {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5))
  return { from: `${ym}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
}
/** The last `n` months ending with `ym` (oldest first) — the «term» of the impact report. */
export function monthsBack(ym: string, n: number): string[] {
  const out: string[] = []
  let y = Number(ym.slice(0, 4)), m = Number(ym.slice(5))
  for (let i = 0; i < n; i++) { out.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (m === 0) { m = 12; y-- } }
  return out
}
