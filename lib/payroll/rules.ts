/**
 * Pay from pieces (S2680), the payroll sheet that prepares itself (S2725) and the «before you hire» calculator (S2729) —
 * pure rules. Engine: ./engine.ts. Design: docs/design-staff-system.md §4, §5, §8.
 *  - A deal = a few pieces, with a first and a last day. A change = a new deal; the old one is never touched (only closed).
 *  - Fixed amounts are counted by days when the deal covers a part of the month.
 *  - A paid month never changes: what turns out different later is a «settlement» line of the next month.
 */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export const PIECES = ['FIXED', 'ALLOWANCE', 'SESSION', 'STUDENT', 'PERCENT', 'TARGET'] as const
export type PieceType = (typeof PIECES)[number]
export const METRICS = ['STUDENTS', 'SESSIONS', 'COLLECTED'] as const
export type Metric = (typeof METRICS)[number]
export const PIECE_LABEL: Record<PieceType, { en: string; ar: string; hintEn: string; hintAr: string }> = {
  FIXED: { en: 'Monthly salary', ar: 'ثابت شهري', hintEn: 'Counted by days in the first and last month', hintAr: 'أول شهر وآخر شهر بيتحسبوا بالأيام' },
  ALLOWANCE: { en: 'Allowance', ar: 'بدل ثابت', hintEn: 'Transport, phone…', hintAr: 'مواصلات، موبايل…' },
  SESSION: { en: 'For each session held', ar: 'عن كل حصة اتعملت', hintEn: 'In the places you choose; a cancelled one is not counted', hintAr: 'في الأماكن اللي تختارها، والملغية ماتتحسبش' },
  STUDENT: { en: 'For each new paying student', ar: 'عن كل طالب جديد دفع', hintEn: 'First course invoice paid in full, once, for the owner of the customer', hintAr: 'أول فاتورة كورس مدفوعة كاملة، مرة واحدة، لصاحب العميل' },
  PERCENT: { en: 'Share of what a place collects', ar: 'نسبة من تحصيل مكان', hintEn: 'Payments of the month minus refunds', hintAr: 'اللي اتدفع في الشهر ناقص الاسترداد' },
  TARGET: { en: 'Bonus when the goal is reached', ar: 'حافز لو الهدف اتحقق', hintEn: 'All of it or nothing', hintAr: 'يا كله يا مفيش' },
}
export const METRIC_LABEL: Record<Metric, { en: string; ar: string }> = {
  STUDENTS: { en: 'new paying students', ar: 'طلاب جداد دفعوا' }, SESSIONS: { en: 'sessions held', ar: 'حصص اتعملت' }, COLLECTED: { en: 'EGP collected', ar: 'جنيه تحصيل' },
}

const money = z.coerce.number().min(0).max(1_000_000)
export const pieceSchema = z.object({
  id: z.string().min(1).max(20),
  type: z.enum(PIECES),
  amount: money.default(0),
  pct: z.coerce.number().min(0).max(100).nullish(),
  label: z.string().trim().max(60).nullish(),
  metric: z.enum(METRICS).nullish(),
  target: z.coerce.number().min(0).max(10_000_000).nullish(),
  /** SESSION / PERCENT / TARGET: only these places (empty = every place) */
  placeIds: z.array(z.string().max(40)).max(40).default([]),
  /** the partner who carries this piece (it goes on his statement); null = TechNova */
  partnerId: z.string().max(40).nullish(),
}).superRefine((p, c) => {
  const bad = (path: string, message: string) => c.addIssue({ code: 'custom', path: [path], message })
  if (p.type === 'PERCENT') { if (!p.pct) bad('pct', 'Write the percentage · اكتب النسبة'); if (!p.placeIds.length) bad('placeIds', 'Choose the place · اختار المكان') }
  else if (!(p.amount > 0)) bad('amount', 'Write the amount · اكتب المبلغ')
  if (p.type === 'TARGET' && (!p.metric || !(Number(p.target) > 0))) bad('target', 'Write the goal · اكتب الهدف')
  if (p.type === 'ALLOWANCE' && !p.label) bad('label', 'What is it for? · البدل ده عن إيه؟')
})
export type Piece = z.infer<typeof pieceSchema>

const day = z.string().refine(isRealDay, 'Not a real day · التاريخ مش صحيح')
export const dealSchema = z.object({
  userId: z.string().min(1).max(40), fromDate: day, toDate: day.nullish(),
  pieces: z.array(pieceSchema).min(1, 'Add one piece at least · ضيف قطعة واحدة على الأقل').max(12), note: z.string().trim().max(500).nullish(),
}).refine((v) => !v.toDate || v.toDate >= v.fromDate, { path: ['toDate'], message: 'The last day is before the first · آخر يوم قبل أول يوم' })
  .refine((v) => new Set(v.pieces.map((p) => p.id)).size === v.pieces.length, { path: ['pieces'], message: 'Repeated piece · قطعة متكررة' })
export type DealInput = z.infer<typeof dealSchema>

export const advanceSchema = z.object({ userId: z.string().min(1).max(40), amount: z.coerce.number().positive().max(1_000_000), months: z.coerce.number().int().min(1).max(24), startYm: z.string().refine((s) => isRealDay(`${s}-01`), 'Choose the month · اختار الشهر'), method: z.string().trim().min(1).max(50), note: z.string().trim().max(300).nullish() })
export const extraSchema = z.object({ userId: z.string().min(1).max(40), ym: z.string().refine((s) => isRealDay(`${s}-01`), 'Choose the month · اختار الشهر'), amount: z.coerce.number().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, 'Write the amount · اكتب المبلغ'), reason: z.string().trim().min(3, 'Write the reason · اكتب السبب').max(120) })

export interface PayrollSettings { refundDays: number; settleMonths: number }
export const DEFAULT_PAYROLL: PayrollSettings = { refundDays: 30, settleMonths: 3 }
export const payrollSettingsSchema = z.object({ refundDays: z.coerce.number().int().min(0).max(180), settleMonths: z.coerce.number().int().min(0).max(12) })

// ── the month ──
export const r2 = (n: number) => Math.round(n * 100) / 100
export const isYm = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s) && isRealDay(`${s}-01`)
export const monthEnd = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
export const addMonths = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7) }
export const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1

/** The days of the month a deal covers (null = none). */
export function coverOf(d: { fromDate: string; toDate: string | null }, ym: string): { from: string; to: string; days: number; of: number } | null {
  const first = `${ym}-01`, last = monthEnd(ym)
  const from = d.fromDate > first ? d.fromDate : first, to = d.toDate && d.toDate < last ? d.toDate : last
  return from > to ? null : { from, to, days: daysBetween(from, to), of: daysBetween(first, last) }
}

/** A line of the sheet and of the slip. `key` is the same every month, so two months can be compared. */
export interface Line { key: string; en: string; ar: string; amount: number; n?: number; rate?: number; partnerId?: string | null }
export interface Facts {
  sessions(placeIds: string[], from: string, to: string): Promise<number>
  students(from: string, to: string): Promise<{ count: number; names: string[] }>
  collected(placeIds: string[], from: string, to: string): Promise<number>
}
const nf = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** What the deals of one person give in a month. Each part of the month is counted with its own deal. */
export async function dealLines(deals: { fromDate: string; toDate: string | null; pieces: Piece[] }[], ym: string, f: Facts): Promise<Line[]> {
  const out: Line[] = []
  for (const d of [...deals].sort((a, b) => a.fromDate.localeCompare(b.fromDate))) {
    const c = coverOf(d, ym)
    if (!c) continue
    const part = c.days < c.of, tail = part ? ` (${c.days}/${c.of})` : ''
    for (const p of d.pieces) {
      const add = (l: Omit<Line, 'key' | 'partnerId'>) => { if (l.amount) out.push({ key: `${p.type}:${p.type === 'ALLOWANCE' ? p.label : p.type === 'TARGET' ? p.metric : ''}`, partnerId: p.partnerId ?? null, ...l, amount: r2(l.amount) }) }
      if (p.type === 'FIXED') add({ en: `Monthly salary${tail}`, ar: `الثابت الشهري${tail}`, amount: (p.amount * c.days) / c.of })
      else if (p.type === 'ALLOWANCE') add({ en: `${p.label}${tail}`, ar: `${p.label}${tail}`, amount: (p.amount * c.days) / c.of })
      else if (p.type === 'SESSION') { const n = await f.sessions(p.placeIds, c.from, c.to); add({ en: `Sessions: ${n} × ${nf(p.amount)}`, ar: `الحصص: ${n} × ${nf(p.amount)}`, amount: n * p.amount, n, rate: p.amount }) }
      else if (p.type === 'STUDENT') { const s = await f.students(c.from, c.to); add({ en: `New students: ${s.count} × ${nf(p.amount)}`, ar: `طلاب جداد: ${s.count} × ${nf(p.amount)}`, amount: s.count * p.amount, n: s.count, rate: p.amount }) }
      else if (p.type === 'PERCENT') { const m = Math.max(0, await f.collected(p.placeIds, c.from, c.to)); add({ en: `${p.pct}% of ${nf(m)} collected`, ar: `${p.pct}% من تحصيل ${nf(m)}`, amount: (m * Number(p.pct)) / 100, n: m, rate: Number(p.pct) }) }
      else {
        const got = p.metric === 'SESSIONS' ? await f.sessions(p.placeIds, c.from, c.to) : p.metric === 'COLLECTED' ? await f.collected(p.placeIds, c.from, c.to) : (await f.students(c.from, c.to)).count
        const m = METRIC_LABEL[p.metric ?? 'STUDENTS']
        if (got >= Number(p.target)) add({ en: `Goal reached: ${nf(got)} ${m.en}`, ar: `الهدف اتحقق: ${nf(got)} ${m.ar}`, amount: p.amount, n: got })
      }
    }
  }
  return out
}
export const sum = (lines: { amount: number }[]) => r2(lines.reduce((s, l) => s + l.amount, 0))

/** This month's part of an advance: equal parts, never more than what is left or what the person earns; a leaver pays the rest. */
export function advancePart(a: { amount: number; months: number; startYm: string; paid: number }, ym: string, room: number, leaving: boolean): number {
  const rest = r2(a.amount - a.paid)
  if (rest <= 0 || (!leaving && ym < a.startYm)) return 0
  return r2(Math.max(0, Math.min(rest, leaving ? rest : Math.ceil(a.amount / a.months), room)))
}

/** Why this month is not like the last one («3 new students more»), the biggest first. */
export function whyDifferent(now: Line[], before: Line[]): { en: string; ar: string; diff: number }[] {
  const by = (ls: Line[]) => { const m = new Map<string, { amount: number; n: number; l: Line }>(); for (const l of ls) { const x = m.get(l.key); m.set(l.key, { amount: r2((x?.amount ?? 0) + l.amount), n: (x?.n ?? 0) + (l.n ?? 0), l }) } return m }
  const a = by(now), b = by(before), out: { en: string; ar: string; diff: number }[] = []
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k), y = b.get(k), diff = r2((x?.amount ?? 0) - (y?.amount ?? 0))
    if (Math.abs(diff) < 1) continue
    const count = k.startsWith('SESSION') ? { en: 'sessions', ar: 'الحصص' } : k.startsWith('STUDENT') ? { en: 'new students', ar: 'الطلاب الجداد' } : null
    const l = (x ?? y)!.l, sign = diff > 0 ? '+' : '−', v = nf(Math.abs(diff))
    out.push(count ? { en: `${count.en}: ${y?.n ?? 0} → ${x?.n ?? 0} (${sign}${v})`, ar: `${count.ar}: ${y?.n ?? 0} ← ${x?.n ?? 0} (${sign}${v})`, diff }
      : { en: `${x ? '' : 'no longer: '}${l.en} (${sign}${v})`, ar: `${x ? '' : 'مابقاش فيه: '}${l.ar} (${sign}${v})`, diff })
  }
  return out.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff))
}

/** A paid month counted again: what is owed now minus what was already paid for it (earlier settlements included). */
export const settlement = (again: number, paid: number, settledBefore: number) => { const d = r2(again - paid - settledBefore); return Math.abs(d) >= 1 ? d : 0 }

/** Is a new student really new? Same name + birth date as another child, or the phone of the employee himself → a person looks. */
export function creditCheck(v: { sameChild: boolean; ownPhone: boolean; returning: boolean }): string | null {
  return v.ownPhone ? 'OWN_PHONE' : v.sameChild ? 'SAME_CHILD' : v.returning ? 'RETURNING' : null
}
export const CHECK_TEXT: Record<string, { en: string; ar: string }> = {
  OWN_PHONE: { en: 'The parent has the employee’s own phone', ar: 'رقم ولي الأمر هو رقم الموظف نفسه' },
  SAME_CHILD: { en: 'Another child has the same name and birth date', ar: 'فيه طفل تاني بنفس الاسم وتاريخ الميلاد' },
  RETURNING: { en: 'The child already attended before', ar: 'الطفل حضر قبل كده' },
}

/** S2729: what one person costs in a month, and how many students pay for it. */
export function hireMaths(v: { fixed: number; sessions: number; perSession: number; students: number; perStudent: number; allowance: number; pct: number; collected: number; marginPerStudent: number }) {
  const parts = { fixed: r2(v.fixed + v.allowance), sessions: r2(v.sessions * v.perSession), students: r2(v.students * v.perStudent), share: r2((v.collected * v.pct) / 100) }
  const cost = r2(parts.fixed + parts.sessions + parts.students + parts.share)
  return { ...parts, cost, year: r2(cost * 12), cover: v.marginPerStudent > 0 ? Math.ceil(cost / v.marginPerStudent) : null }
}
