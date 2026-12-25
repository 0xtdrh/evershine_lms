import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/**
 * Item 6 batch 6-5 (owner 1/12): pure rules for schools / companies / partners and family care.
 *  - Deal stages are set by the manager (CRM settings); every open deal sits in one stage with a chance %.
 *  - Price offers: lines × qty − discount; valid until a day.
 *  - Family health: attendance, overdue money, open complaints, low ratings, «won't continue» → OK / WATCH / RISK.
 *  - Win-back: a family that learned with us and stopped (no active group) 30–365 days ago.
 * Tests: tests/crm-bodies.test.ts.
 */

export type BodyStage = { key: string; en: string; ar: string; chance: number }
export const DEFAULT_BODY_STAGES: BodyStage[] = [
  { key: 'NEW', en: 'First contact', ar: 'أول تواصل', chance: 10 },
  { key: 'MEETING', en: 'Meeting / visit', ar: 'مقابلة / زيارة', chance: 30 },
  { key: 'OFFER', en: 'Price offer sent', ar: 'اتبعت عرض سعر', chance: 50 },
  { key: 'NEGOTIATION', en: 'Negotiation', ar: 'تفاوض', chance: 70 },
]

/** Clean the manager's list: 1–10 stages, unique keys, chance 0–100. Empty → the defaults. */
export function cleanStages(list: Partial<BodyStage>[] | null | undefined): BodyStage[] {
  const out: BodyStage[] = []
  for (const s of list ?? []) {
    const ar = (s.ar ?? '').trim(), en = (s.en ?? '').trim() || ar
    if (!ar && !en) continue
    let key = (s.key ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 20) || `S${out.length + 1}`
    while (out.some((x) => x.key === key)) key = `${key}_`
    out.push({ key, en: en.slice(0, 60), ar: (ar || en).slice(0, 60), chance: Math.max(0, Math.min(100, Math.round(Number(s.chance) || 0))) })
    if (out.length === 10) break
  }
  return out.length ? out : DEFAULT_BODY_STAGES
}

/** Expected income of open deals = value × chance. */
export function forecast(deals: { value: number | null; chance: number; status: string }[]) {
  const open = deals.filter((d) => d.status === 'OPEN')
  return { count: open.length, total: open.reduce((s, d) => s + (d.value ?? 0), 0), expected: Math.round(open.reduce((s, d) => s + (d.value ?? 0) * d.chance / 100, 0)) }
}

// ── price offers ─────────────────────────────────────────────────────────────

export type QuoteLine = { desc: string; qty: number; price: number }
export function quoteTotals(lines: QuoteLine[], discount = 0) {
  const sub = Math.round(lines.reduce((s, l) => s + Math.max(0, l.qty) * Math.max(0, l.price), 0) * 100) / 100
  const d = Math.min(sub, Math.max(0, discount))
  return { subtotal: sub, discount: d, total: Math.round((sub - d) * 100) / 100 }
}
/** A sent offer past its last day can no longer be accepted. */
export const quoteExpired = (validUntil: Date | null, now: Date) => !!validUntil && now.getTime() > validUntil.getTime() + 86_400_000 - 1

// ── family health ────────────────────────────────────────────────────────────

export type HealthFacts = {
  /** S2057: a complaint closed with a bad rating / «not solved», «not happy» after the first session, away from the platform for long */
  badlyClosed?: boolean; guaranteeNo?: boolean; quiet?: boolean
  /** attendance % over the last 4 weeks (null = no sessions) */
  attendancePct: number | null
  /** days the oldest unpaid invoice is past due (0 = nothing overdue) */
  overdueDays: number
  openComplaints: number
  /** ratings ≤ 2 in the last 60 days */
  lowRatings: number
  /** answered «won't continue» to a renewal */
  renewalNo: boolean
  /** days since the last attended session (null = never) */
  daysSinceAttended: number | null
  /** a child came to one of our events in the last 60 days (S1295) */
  cameToEvent?: boolean
}
export type Health = { score: number; level: 'OK' | 'WATCH' | 'RISK'; reasons: { en: string; ar: string; money?: boolean }[] }

export function familyHealth(f: HealthFacts): Health {
  let score = 100
  const reasons: Health['reasons'] = []
  if (f.attendancePct != null && f.attendancePct < 75) { const cut = f.attendancePct < 50 ? 35 : 20; score -= cut; reasons.push({ en: `Attendance ${f.attendancePct}%`, ar: `الحضور ${f.attendancePct}%` }) }
  if (f.daysSinceAttended != null && f.daysSinceAttended >= 14) { score -= 20; reasons.push({ en: `No session for ${f.daysSinceAttended} days`, ar: `مفيش حضور من ${arCount(f.daysSinceAttended, AR_NOUN.day)}` }) }
  if (f.overdueDays > 0) { const cut = f.overdueDays > 14 ? 25 : 10; score -= cut; reasons.push({ money: true, en: `Payment late ${f.overdueDays} days`, ar: `الدفع متأخر ${arCount(f.overdueDays, AR_NOUN.day)}` }) }
  if (f.openComplaints > 0) { score -= 20; reasons.push({ en: `${f.openComplaints} open complaint(s)`, ar: `${f.openComplaints} شكوى مفتوحة` }) }
  if (f.lowRatings > 0) { score -= 15; reasons.push({ en: 'Low rating', ar: 'تقييم ضعيف' }) }
  // S2057: what the other screens know about the family
  if (f.badlyClosed) { score -= 15; reasons.push({ en: 'Not happy with how a complaint was solved', ar: 'مش راضيين عن حل شكوى' }) }
  if (f.guaranteeNo) { score -= 20; reasons.push({ en: 'Not happy after the first session', ar: 'مش مبسوطين بعد أول حصة' }) }
  if (f.quiet) { score -= 15; reasons.push({ en: 'Stopped opening the platform', ar: 'بطّل يفتح المنصة' }) }
  if (f.renewalNo) { score -= 40; reasons.push({ en: 'Said they will not continue', ar: 'قالوا مش هيكمّلوا' }) }
  // a family that still comes to the events is closer than its numbers say; it never hides «not continuing»
  if (f.cameToEvent && score < 100) { score += 10; reasons.push({ en: 'Came to an event lately', ar: 'حضروا فعالية قريب' }) }
  score = Math.min(100, Math.max(0, score))
  return { score, level: score < 50 ? 'RISK' : score < 75 ? 'WATCH' : 'OK', reasons }
}

// ── win-back ─────────────────────────────────────────────────────────────────

export const WINBACK_MIN_DAYS = 30
export const WINBACK_MAX_DAYS = 365
/** Stopped learning (no active group now) between 30 and 365 days ago. */
export function winBackDue(lastEndedAt: Date | null, hasActive: boolean, now: Date): boolean {
  if (hasActive || !lastEndedAt) return false
  const days = (now.getTime() - lastEndedAt.getTime()) / 86_400_000
  return days >= WINBACK_MIN_DAYS && days <= WINBACK_MAX_DAYS
}
