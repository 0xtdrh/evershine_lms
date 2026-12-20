/**
 * Partners B2 — the money between us and a partner body, as the portal shows it. Pure rules (tests/partner-money.test.ts).
 * Amounts are from TechNova's side everywhere in the system (+ = the partner owes us); the portal turns them into
 * «you pay / you receive» so the body never reads a minus sign.
 */

export interface MoneySettings {
  /** the monthly statement is made by the system in the first days of the month */
  autoStatements: boolean
  /** a statement made by the system is shown to the partner at once (else staff press «send to the partner») */
  autoShare: boolean
  /** with no objection the statement approves itself after this many days */
  autoApproveDays: number
  /** an approved statement the partner has not paid: remind after this many days (then every 7) */
  lateRemindDays: number
  /** late this long → the owner is asked whether to stop new groups at the partner */
  blockAfterDays: number
}
export const DEFAULT_MONEY: MoneySettings = { autoStatements: true, autoShare: true, autoApproveDays: 5, lateRemindDays: 7, blockAfterDays: 30 }
const whole = (v: unknown, min: number, max: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback }
export function cleanMoney(raw: unknown): MoneySettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    autoStatements: o.autoStatements === undefined ? DEFAULT_MONEY.autoStatements : o.autoStatements === true,
    autoShare: o.autoShare === undefined ? DEFAULT_MONEY.autoShare : o.autoShare === true,
    autoApproveDays: whole(o.autoApproveDays, 1, 30, DEFAULT_MONEY.autoApproveDays),
    lateRemindDays: whole(o.lateRemindDays, 1, 60, DEFAULT_MONEY.lateRemindDays),
    blockAfterDays: whole(o.blockAfterDays, 7, 180, DEFAULT_MONEY.blockAfterDays),
  }
}

const DAY = 86_400_000
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)

/** The day a statement shared on `sharedDay` approves itself. */
export const autoApproveDay = (sharedDay: string, s: MoneySettings) => addDays(sharedDay, s.autoApproveDays)

/** The month before `today` (Cairo day): what the monthly job makes a statement for. */
export function previousMonth(today: string): { from: string; to: string; ym: string } {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
  const ym = `${py}-${String(pm).padStart(2, '0')}`
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}`, ym }
}
/** The monthly job works in the first 10 days only (a partner added on the 20th does not get last month by surprise). */
export const autoStatementDay = (today: string) => Number(today.slice(8, 10)) <= 10

/**
 * S1123 (owner 18/12): a term deal (schools part د) gets its statement by itself once the term is over — the terms that
 * ended before today and not more than `graceDays` ago (the same 10-day window as the monthly one). Pure; dates YYYY-MM-DD.
 */
export function termsToClose(terms: { name: string; from: string; to: string }[], today: string, graceDays = 10) {
  const t = Date.parse(`${today}T00:00:00Z`)
  return terms.filter((x) => {
    const end = Date.parse(`${x.to}T00:00:00Z`)
    return Number.isFinite(end) && end < t && t - end <= graceDays * 86_400_000
  })
}

// ── what the portal shows ────────────────────────────────────────────────────
/** DRAFT shown = «to review»; the rest by the statement's own state. */
export type PortalState = 'REVIEW' | 'OBJECTED' | 'DUE' | 'PARTLY' | 'PAID' | 'MOVED'
export function portalState(status: string, openObjection: boolean): PortalState | null {
  if (status === 'DRAFT') return openObjection ? 'OBJECTED' : 'REVIEW'
  if (status === 'APPROVED') return 'DUE'
  if (status === 'PARTIAL') return 'PARTLY'
  if (status === 'PAID') return 'PAID'
  if (status === 'CARRIED') return 'MOVED'
  return null
}
export const PORTAL_STATE_LABELS: Record<PortalState, { en: string; ar: string }> = {
  REVIEW: { en: 'Review it', ar: 'راجعه' }, OBJECTED: { en: 'Your objection is with us', ar: 'اعتراضك عندنا' }, DUE: { en: 'Approved', ar: 'معتمد' },
  PARTLY: { en: 'Partly paid', ar: 'مدفوع جزء' }, PAID: { en: 'Settled', ar: 'خالص' }, MOVED: { en: 'Moved to a later statement', ar: 'اتنقل لكشف بعده' },
}
/** A partner sees a statement once it was shared, or once it is no longer a draft. */
export const partnerSees = (s: { status: string; sharedAt: Date | string | null }) => s.status !== 'CANCELLED' && (s.status !== 'DRAFT' || !!s.sharedAt)

/** From TechNova's side → the partner's words. */
export function sideOf(amountForTechNova: number): { who: 'YOU_PAY' | 'YOU_GET' | 'EVEN'; amount: number } {
  const a = Math.round(Math.abs(amountForTechNova) * 100) / 100
  return { who: a < 0.01 ? 'EVEN' : amountForTechNova > 0 ? 'YOU_PAY' : 'YOU_GET', amount: a }
}
/** One line of «how it was computed»: a line TechNova pays is money the partner receives. */
export function lineForPartner(l: { label: string; labelAr?: string | null; quantity?: number; rate?: number; amount: number; payer: 'TECHNOVA' | 'PARTNER' }) {
  return { en: l.label, ar: l.labelAr || l.label, quantity: l.quantity ?? null, rate: l.rate ?? null, amount: Math.round(Math.abs(l.amount) * 100) / 100, youPay: l.payer === 'PARTNER' }
}

// ── objection + proof ────────────────────────────────────────────────────────
export function objectionProblem(status: string, shared: boolean, hasOpen: boolean, text: string): string | null {
  if (status !== 'DRAFT' || !shared) return 'This statement is already approved — talk to TechNova · الكشف ده اتعتمد خلاص — كلّم TechNova'
  if (hasOpen) return 'Your objection is already with us · اعتراضك عندنا بالفعل'
  if (text.trim().length < 5) return 'Write what is wrong · اكتب إيه اللي مش مظبوط'
  return null
}

export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
export const PROOF_MAX_BYTES = 3 * 1024 * 1024
export interface ProofInput { amount: unknown; method: unknown; paidOn: unknown; reference?: unknown }
/** What stops a transfer picture: the statement must be open with money the PARTNER owes; never more than the rest. */
export function proofProblem(status: string, restForTechNova: number, p: ProofInput, today: string, pendingAmount: number): string | null {
  if (!['APPROVED', 'PARTIAL'].includes(status)) return status === 'DRAFT' ? 'The statement is not approved yet · الكشف لسه ماتعتمدش' : 'This statement is closed · الكشف ده مقفول'
  if (restForTechNova <= 0.009) return 'Nothing is due from you on this statement · مفيش عليك حاجة في الكشف ده'
  const amount = Number(p.amount)
  if (!Number.isFinite(amount) || amount <= 0) return 'Write the amount · اكتب المبلغ'
  if (amount + pendingAmount > restForTechNova + 0.009) return `More than the rest (${Math.round((restForTechNova - pendingAmount) * 100) / 100}) · أكتر من الباقي (${Math.round((restForTechNova - pendingAmount) * 100) / 100})`
  if (typeof p.method !== 'string' || p.method.trim().length < 2) return 'Choose how you paid · اختار دفعت إزاي'
  if (!isDay(p.paidOn)) return 'Choose the day · اختار اليوم'
  if (p.paidOn > today) return 'The day is in the future · اليوم في المستقبل'
  if (daysBetween(p.paidOn, today) > 90) return 'The day is too old · اليوم قديم أوي'
  return null
}

// ── late ─────────────────────────────────────────────────────────────────────
/** Days an approved statement has been waiting for the partner's money (0 when nothing is owed by it). */
export function lateDays(approvedDay: string | null, restForTechNova: number, today: string): number {
  if (!approvedDay || restForTechNova <= 0.009) return 0
  return Math.max(0, daysBetween(approvedDay, today))
}
/** Remind now? First after `lateRemindDays`, then every 7 days. */
export function remindDue(late: number, lastRemindDay: string | null, today: string, s: MoneySettings): boolean {
  if (late < s.lateRemindDays) return false
  return !lastRemindDay || daysBetween(lastRemindDay, today) >= 7
}
export const blockSuggested = (late: number, s: MoneySettings) => late >= s.blockAfterDays

/** Who may see money in the portal: the manager only, and never a referral-only / sponsor-only body (they have no statement). */
export const seesMoney = (role: string, hasStatements: boolean) => role === 'MANAGER' && hasStatements
