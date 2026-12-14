/**
 * Partners «packages» batch (S580, owner 9/12 + 11/12): the pure maths of a package for a partner body.
 *   catalog piece (programme / add-on / service, priced by a unit) → package lines (piece × quantity × periods) →
 *   discounts by clear rules → total, our cost, profit, instructor hours → payment schedule.
 * No database here. Engine: lib/packages/engine.ts. Money is rounded to 2 decimals at every step that is shown.
 */

import { arCount, AR_NOUN, type ArNoun } from '@/lib/i18n/plural'

export const ITEM_KINDS = ['PROGRAMME', 'ADDON', 'SERVICE'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
export const ITEM_KIND_LABELS: Record<ItemKind, { en: string; ar: string }> = {
  PROGRAMME: { en: 'Programme', ar: 'برنامج' },
  ADDON: { en: 'Add-on', ar: 'إضافة' },
  SERVICE: { en: 'Service', ar: 'خدمة' },
}

/** how a piece is priced: what «quantity» and «periods» mean for it */
export const UNITS = ['PER_STUDENT_TERM', 'PER_STUDENT_MONTH', 'PER_CLASS_MONTH', 'PER_SESSION', 'PER_PIECE', 'FIXED'] as const
export type Unit = (typeof UNITS)[number]
export const UNIT_LABELS: Record<Unit, { en: string; ar: string; qtyAr: string; qtyEn: string; periodAr: string | null; periodEn: string | null }> = {
  PER_STUDENT_TERM: { en: 'per student a term', ar: 'للطالب في الترم', qtyAr: 'عدد الطلاب', qtyEn: 'Students', periodAr: 'عدد الترمات', periodEn: 'Terms' },
  PER_STUDENT_MONTH: { en: 'per student a month', ar: 'للطالب في الشهر', qtyAr: 'عدد الطلاب', qtyEn: 'Students', periodAr: 'عدد الشهور', periodEn: 'Months' },
  PER_CLASS_MONTH: { en: 'per class a month', ar: 'للفصل في الشهر', qtyAr: 'عدد الفصول', qtyEn: 'Classes', periodAr: 'عدد الشهور', periodEn: 'Months' },
  PER_SESSION: { en: 'per session', ar: 'للحصة', qtyAr: 'عدد الحصص', qtyEn: 'Sessions', periodAr: null, periodEn: null },
  PER_PIECE: { en: 'per piece', ar: 'للقطعة', qtyAr: 'العدد', qtyEn: 'Pieces', periodAr: null, periodEn: null },
  FIXED: { en: 'one amount', ar: 'مبلغ واحد', qtyAr: 'العدد', qtyEn: 'Count', periodAr: null, periodEn: null },
}
export const isUnit = (v: unknown): v is Unit => (UNITS as readonly string[]).includes(v as string)
export const isItemKind = (v: unknown): v is ItemKind => (ITEM_KINDS as readonly string[]).includes(v as string)
const QTY_NOUN: Record<Unit, ArNoun | null> = { PER_STUDENT_TERM: AR_NOUN.student, PER_STUDENT_MONTH: AR_NOUN.student, PER_CLASS_MONTH: AR_NOUN.classroom, PER_SESSION: AR_NOUN.session, PER_PIECE: AR_NOUN.piece, FIXED: null }
/** «4 فصول × 2 شهرين» / «4 classes × 2 months»; an amount paid once says nothing («1 العدد» was read by the body, 14/12). */
export function amountText(l: { unit: Unit; qty: number; periods: number }): { en: string; ar: string } {
  const u = UNIT_LABELS[l.unit], noun = QTY_NOUN[l.unit]
  const en = (n: number, word: string) => `${n} ${n === 1 ? word.toLowerCase().replace(/(ss)es$|s$/, '$1') : word.toLowerCase()}`
  if (!noun) return l.qty > 1 ? { en: `${l.qty} times`, ar: `${l.qty} مرات` } : { en: 'once', ar: 'مرة واحدة' }
  const month = l.unit === 'PER_STUDENT_TERM' ? AR_NOUN.term : AR_NOUN.month
  return { en: en(l.qty, u.qtyEn) + (u.periodEn ? ` × ${en(l.periods, u.periodEn)}` : ''), ar: arCount(l.qty, noun) + (u.periodAr ? ` × ${arCount(l.periods, month)}` : '') }
}

export const unitHasPeriods = (u: Unit) => UNIT_LABELS[u].periodAr != null

export const STAGES = ['NURSERY', 'PRIMARY', 'PREP', 'SECONDARY', 'ADULTS'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE_LABELS: Record<Stage, { en: string; ar: string }> = {
  NURSERY: { en: 'Nursery', ar: 'حضانة' }, PRIMARY: { en: 'Primary', ar: 'ابتدائي' }, PREP: { en: 'Preparatory', ar: 'إعدادي' }, SECONDARY: { en: 'Secondary', ar: 'ثانوي' }, ADULTS: { en: 'Adults', ar: 'كبار' },
}
export const cleanStages = (raw: unknown): Stage[] => (Array.isArray(raw) ? [...new Set(raw.filter((s): s is Stage => (STAGES as readonly string[]).includes(s as string)))] : [])

export const money = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
const whole = (v: unknown, min: number, max: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback }
const amount = (v: unknown, max = 10_000_000) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? money(Math.min(max, n)) : 0 }

/** A line as stored on the package: a snapshot of the piece at the time (a later catalog change never moves an old package). */
export interface PackageLine {
  itemId: string | null
  name: string
  nameAr: string | null
  kind: ItemKind
  unit: Unit
  qty: number
  periods: number
  unitPrice: number
  /** the catalog's floor for this piece (per unit) */
  minPrice: number
  /** what one unit costs us */
  unitCost: number
  /** sessions one unit × one period gives (programmes), for the instructors' hours */
  sessions: number | null
  /** the partner programme shape to create when the package is accepted (programmes only) */
  shape: string | null
}

export function cleanLine(raw: unknown): PackageLine | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!o) return null
  const name = String(o.name ?? '').trim().slice(0, 120)
  if (name.length < 2 || !isUnit(o.unit)) return null
  const unit = o.unit
  return {
    itemId: typeof o.itemId === 'string' && o.itemId ? o.itemId.slice(0, 40) : null,
    name, nameAr: typeof o.nameAr === 'string' && o.nameAr.trim() ? o.nameAr.trim().slice(0, 120) : null,
    kind: isItemKind(o.kind) ? o.kind : 'ADDON', unit,
    qty: whole(o.qty, 1, 100_000, 1), periods: unitHasPeriods(unit) ? whole(o.periods, 1, 60, 1) : 1,
    unitPrice: amount(o.unitPrice), minPrice: amount(o.minPrice), unitCost: amount(o.unitCost),
    sessions: o.sessions == null || o.sessions === '' ? null : whole(o.sessions, 0, 1000, 0),
    shape: typeof o.shape === 'string' && o.shape ? o.shape.slice(0, 12) : null,
  }
}

export const lineUnits = (l: PackageLine) => l.qty * l.periods
export const lineTotal = (l: PackageLine) => money(lineUnits(l) * l.unitPrice)
export const lineCost = (l: PackageLine) => money(lineUnits(l) * l.unitCost)
export const lineFloor = (l: PackageLine) => money(lineUnits(l) * l.minPrice)

// ── discounts by clear rules ─────────────────────────────────────────────────
export interface DiscountRules {
  /** the more pieces, the bigger the discount: [{ from: 3, pct: 5 }, { from: 5, pct: 10 }] */
  bundle: { from: number; pct: number }[]
  /** a full year instead of a term */
  fullYearPct: number
  /** signed before a date we set on the package */
  earlyPct: number
}
export const DEFAULT_DISCOUNT_RULES: DiscountRules = { bundle: [{ from: 3, pct: 5 }, { from: 5, pct: 10 }], fullYearPct: 5, earlyPct: 3 }
const pctOf = (v: unknown, max = 60) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(max, Math.round(n * 100) / 100) : 0 }
export function cleanDiscountRules(raw: unknown): DiscountRules {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const bundle = (Array.isArray(o.bundle) ? o.bundle : DEFAULT_DISCOUNT_RULES.bundle)
    .map((b) => ({ from: whole((b as { from?: unknown })?.from, 0, 50, 0), pct: pctOf((b as { pct?: unknown })?.pct) }))
    .filter((b) => b.from >= 2 && b.pct > 0)
    .sort((a, b) => a.from - b.from)
    .slice(0, 6)
  return {
    bundle,
    fullYearPct: o.fullYearPct === undefined ? DEFAULT_DISCOUNT_RULES.fullYearPct : pctOf(o.fullYearPct),
    earlyPct: o.earlyPct === undefined ? DEFAULT_DISCOUNT_RULES.earlyPct : pctOf(o.earlyPct),
  }
}
export function bundlePct(rules: DiscountRules, pieces: number): number {
  let pct = 0
  for (const b of rules.bundle) if (pieces >= b.from) pct = b.pct
  return pct
}

export interface PackageChoices { fullYear: boolean; early: boolean; /** an extra discount typed by hand (EGP) */ extra: number }
export interface DiscountLine { key: 'BUNDLE' | 'FULL_YEAR' | 'EARLY' | 'EXTRA'; en: string; ar: string; pct: number | null; amount: number }

export interface PackageMaths {
  subtotal: number
  discounts: DiscountLine[]
  discount: number
  total: number
  /** the lowest total the catalog allows (sum of the floors) */
  floor: number
  /** below the floor: a manager must approve before it is sent */
  belowFloor: boolean
  cost: number
  profit: number
  /** profit as % of the total (null when the total is 0) */
  marginPct: number | null
  /** sessions our instructors give over the whole package (programme lines) */
  sessions: number
}

/** The whole package. Percent discounts apply one after the other on what is left (never more than 100%). */
export function computePackage(lines: PackageLine[], rules: DiscountRules, choices: PackageChoices): PackageMaths {
  const subtotal = money(lines.reduce((s, l) => s + lineTotal(l), 0))
  const discounts: DiscountLine[] = []
  let left = subtotal
  const take = (key: DiscountLine['key'], en: string, ar: string, pct: number) => {
    if (pct <= 0 || left <= 0) return
    const a = money((left * pct) / 100)
    discounts.push({ key, en, ar, pct, amount: a })
    left = money(left - a)
  }
  const pieces = lines.length
  const b = bundlePct(rules, pieces)
  take('BUNDLE', `Package discount (${pieces} pieces)`, `خصم الباقة (${pieces} قطع)`, b)
  if (choices.fullYear) take('FULL_YEAR', 'Full year discount', 'خصم السنة الكاملة', rules.fullYearPct)
  if (choices.early) take('EARLY', 'Early signing discount', 'خصم التوقيع المبكر', rules.earlyPct)
  const extra = Math.min(left, amount(choices.extra))
  if (extra > 0) { discounts.push({ key: 'EXTRA', en: 'Extra discount', ar: 'خصم إضافي', pct: null, amount: extra }); left = money(left - extra) }
  const total = left
  const floor = money(lines.reduce((s, l) => s + lineFloor(l), 0))
  const cost = money(lines.reduce((s, l) => s + lineCost(l), 0))
  const profit = money(total - cost)
  return {
    subtotal, discounts, discount: money(subtotal - total), total, floor, belowFloor: total < floor, cost, profit,
    marginPct: total > 0 ? Math.round((profit / total) * 1000) / 10 : null,
    sessions: lines.reduce((s, l) => s + lineSessions(l), 0),
  }
}
/**
 * Sessions our instructors give for a line (programmes only; null «sessions» = not counted):
 * per session → the quantity itself; per class a month → sessions × classes × months; per student → sessions × periods
 * (the students sit in one class: more classes = more lines); one amount / per piece → sessions × count.
 */
export function lineSessions(l: PackageLine): number {
  if (l.kind !== 'PROGRAMME') return 0
  if (l.unit === 'PER_SESSION') return l.qty
  if (!l.sessions) return 0
  if (l.unit === 'PER_STUDENT_TERM' || l.unit === 'PER_STUDENT_MONTH') return l.sessions * l.periods
  return l.sessions * l.qty * l.periods
}

// ── payment schedule ─────────────────────────────────────────────────────────
export interface Instalment { pct: number; dueDate: string; amount: number }
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime())

/**
 * The instalments of a total. The percentages must add up to 100; the last one takes the rounding piastres, so the
 * instalments always add up to the total exactly.
 */
export function buildSchedule(total: number, parts: { pct: unknown; dueDate: unknown }[]): { ok: true; rows: Instalment[] } | { ok: false; why: 'EMPTY' | 'BAD_DATE' | 'NOT_100' | 'ORDER' } {
  const rows = parts.map((p) => ({ pct: Math.round(Number(p.pct) * 100) / 100, dueDate: p.dueDate }))
  if (!rows.length || rows.length > 12) return { ok: false, why: 'EMPTY' }
  if (rows.some((r) => !isDay(r.dueDate))) return { ok: false, why: 'BAD_DATE' }
  if (rows.some((r) => !(r.pct > 0)) || Math.abs(rows.reduce((s, r) => s + r.pct, 0) - 100) > 0.001) return { ok: false, why: 'NOT_100' }
  for (let i = 1; i < rows.length; i++) if ((rows[i].dueDate as string) < (rows[i - 1].dueDate as string)) return { ok: false, why: 'ORDER' }
  let given = 0
  const out = rows.map((r, i) => {
    const a = i === rows.length - 1 ? money(total - given) : money((total * r.pct) / 100)
    given = money(given + a)
    return { pct: r.pct, dueDate: r.dueDate as string, amount: a }
  })
  return { ok: true, rows: out }
}

// ── life of a package ────────────────────────────────────────────────────────
/** DRAFT → (NEEDS_OK when below the floor) → SENT → ACCEPTED (locked, live) → REPLACED by a newer version | ENDED; DECLINED / CANCELLED */
export const PACKAGE_STATES = ['DRAFT', 'NEEDS_OK', 'SENT', 'ACCEPTED', 'DECLINED', 'REPLACED', 'ENDED', 'CANCELLED'] as const
export type PackageState = (typeof PACKAGE_STATES)[number]
export const PACKAGE_STATE_LABELS: Record<PackageState, { en: string; ar: string }> = {
  DRAFT: { en: 'Draft', ar: 'مسودة' }, NEEDS_OK: { en: 'Waiting for the manager', ar: 'مستنية موافقة المدير' }, SENT: { en: 'Sent', ar: 'اتبعتت' },
  ACCEPTED: { en: 'Accepted — live', ar: 'موافَق عليها — شغالة' }, DECLINED: { en: 'Declined', ar: 'اترفضت' }, REPLACED: { en: 'Replaced by a newer version', ar: 'اتبدّلت بإصدار أحدث' },
  ENDED: { en: 'Ended', ar: 'انتهت' }, CANCELLED: { en: 'Cancelled', ar: 'اتلغت' },
}
/** only a draft (or one waiting for the manager) can be edited; an accepted package is locked — a change is a new version */
export const packageEditable = (s: string) => s === 'DRAFT' || s === 'NEEDS_OK'
export const packageSendable = (s: string, belowFloor: boolean, floorApproved: boolean) => (s === 'DRAFT' || s === 'NEEDS_OK') && (!belowFloor || floorApproved)

/** Next year's renewal: the same lines with every price raised by the agreed percent (floors and costs stay the catalog's). */
export function renewLines(lines: PackageLine[], raisePct: number): PackageLine[] {
  const k = 1 + Math.max(0, Math.min(100, Number(raisePct) || 0)) / 100
  return lines.map((l) => ({ ...l, unitPrice: money(l.unitPrice * k) }))
}
/** Upgrade in the middle of the year: what the body pays on top (never negative). */
export const upgradeDifference = (oldTotal: number, newTotal: number) => money(Math.max(0, newTotal - oldTotal))

// ── ready templates ──────────────────────────────────────────────────────────
export interface TemplateLine { key: string; qty?: number; periods?: number }
export interface TemplateDef { key: string; en: string; ar: string; forCategory: 'EDUCATION' | 'ANY'; hintAr: string; lines: TemplateLine[] }
/** the catalog pieces seeded once (keys used by the templates); prices are placeholders the owner edits */
export interface SeedItem { key: string; kind: ItemKind; name: string; nameAr: string; unit: Unit; sessions: number | null; shape: string | null; stages: Stage[] }
export const SEED_ITEMS: SeedItem[] = [
  { key: 'CORE', kind: 'PROGRAMME', name: 'Core (classes inside the day)', nameAr: 'Core (حصص جوّه اليوم)', unit: 'PER_CLASS_MONTH', sessions: 4, shape: 'IN_DAY', stages: ['PRIMARY', 'PREP'] },
  { key: 'LABS', kind: 'PROGRAMME', name: 'Labs (after-school groups)', nameAr: 'Labs (جروبات بعد اليوم)', unit: 'PER_STUDENT_MONTH', sessions: 4, shape: 'GROUPS', stages: ['PRIMARY', 'PREP', 'SECONDARY'] },
  { key: 'CHAMPIONS', kind: 'PROGRAMME', name: 'Champions (competition team)', nameAr: 'Champions (فريق مسابقة)', unit: 'FIXED', sessions: 16, shape: 'TEAM', stages: ['PREP', 'SECONDARY'] },
  { key: 'FEST', kind: 'PROGRAMME', name: 'Fest (technology day)', nameAr: 'Fest (يوم تكنولوجيا)', unit: 'FIXED', sessions: 1, shape: 'EVENT', stages: ['PRIMARY', 'PREP', 'SECONDARY'] },
  { key: 'EDUCATORS', kind: 'PROGRAMME', name: 'Educators (teachers training)', nameAr: 'Educators (تدريب المدرسين)', unit: 'PER_SESSION', sessions: null, shape: 'ADULTS', stages: ['ADULTS'] },
  { key: 'LITTLE', kind: 'PROGRAMME', name: 'Little stars club (nursery)', nameAr: 'نادي النجوم الصغيرة (حضانة)', unit: 'PER_CLASS_MONTH', sessions: 4, shape: 'IN_DAY', stages: ['NURSERY'] },
  { key: 'KIT', kind: 'ADDON', name: 'Robotics kit for the school', nameAr: 'عُدّة روبوتكس للمدرسة', unit: 'PER_PIECE', sessions: null, shape: null, stages: [] },
  { key: 'CERTS', kind: 'ADDON', name: 'Printed certificates', nameAr: 'شهادات مطبوعة', unit: 'PER_PIECE', sessions: null, shape: null, stages: [] },
  { key: 'SHOW', kind: 'ADDON', name: 'Projects show day', nameAr: 'يوم عرض المشاريع', unit: 'FIXED', sessions: null, shape: null, stages: [] },
  { key: 'IMPACT', kind: 'ADDON', name: 'Printed impact report', nameAr: 'تقرير أثر مطبوع', unit: 'FIXED', sessions: null, shape: null, stages: [] },
  { key: 'PHOTOS', kind: 'ADDON', name: 'Photos for the parents', nameAr: 'صور للأهالي', unit: 'FIXED', sessions: null, shape: null, stages: ['NURSERY'] },
  { key: 'PARTY', kind: 'ADDON', name: 'End of term party', nameAr: 'حفلة آخر الترم', unit: 'FIXED', sessions: null, shape: null, stages: ['NURSERY'] },
  { key: 'VISIT', kind: 'SERVICE', name: 'Assessment visit', nameAr: 'زيارة تقييم', unit: 'FIXED', sessions: null, shape: null, stages: [] },
  { key: 'CAMP', kind: 'SERVICE', name: 'Summer camp', nameAr: 'معسكر صيفي', unit: 'PER_STUDENT_TERM', sessions: 12, shape: 'CAMP', stages: ['PRIMARY', 'PREP'] },
]
export const TEMPLATES: TemplateDef[] = [
  { key: 'SCHOOL_BASIC', en: 'School — Basic', ar: 'مدارس — أساسي', forCategory: 'EDUCATION', hintAr: 'Core لفصول معيّنة', lines: [{ key: 'CORE', qty: 4, periods: 4 }] },
  { key: 'SCHOOL_PLUS', en: 'School — Advanced', ar: 'مدارس — متقدم', forCategory: 'EDUCATION', hintAr: 'Core + Labs + يوم عرض', lines: [{ key: 'CORE', qty: 4, periods: 4 }, { key: 'LABS', qty: 20, periods: 4 }, { key: 'SHOW' }] },
  { key: 'SCHOOL_FULL', en: 'School — Complete', ar: 'مدارس — شامل', forCategory: 'EDUCATION', hintAr: 'الخمسة + عُدّة + تقرير أثر', lines: [{ key: 'CORE', qty: 4, periods: 8 }, { key: 'LABS', qty: 20, periods: 8 }, { key: 'CHAMPIONS' }, { key: 'FEST' }, { key: 'EDUCATORS', qty: 4 }, { key: 'KIT', qty: 5 }, { key: 'IMPACT' }] },
  { key: 'NURSERY_STARS', en: 'Nursery — Little stars', ar: 'حضانات — نجوم صغيرة', forCategory: 'EDUCATION', hintAr: 'حصة أسبوعية', lines: [{ key: 'LITTLE', qty: 2, periods: 4 }] },
  { key: 'NURSERY_STARS_PLUS', en: 'Nursery — Little stars+', ar: 'حضانات — نجوم صغيرة+', forCategory: 'EDUCATION', hintAr: 'حصتين + صور للأهالي + حفلة آخر الترم', lines: [{ key: 'LITTLE', qty: 4, periods: 4 }, { key: 'PHOTOS' }, { key: 'PARTY' }] },
]
