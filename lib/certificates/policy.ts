/**
 * 9-ب batch 2 (10/12) — WHEN a certificate comes out and WHEN the family sees it, per scope (S694), and what an unpaid
 * invoice does (S691). Pure: tests in tests/certificates-batch2.test.ts. Stored in AppSetting `certificates.rules`.
 *
 * Owner 10/12: «إصدار الشهادة امتى؟ و هل اقدر اتحكم فيه؟» → yes, per company / branch / track / course / level.
 * Defaults (Claude's suggestion, recorded in PLAN «قرارات مستنياك» 16 for the owner to review):
 *   issue AUTO (the moment the student passes) · reveal CEREMONY · open invoice HIDE (issued, hidden until paid).
 *
 * Most specific wins: LEVEL > COURSE > TRACK > CAMPUS > COMPANY (a missing field falls back to the next scope).
 */

export const ISSUE_MODES = ['AUTO', 'APPROVAL', 'MANUAL'] as const
export type IssueMode = (typeof ISSUE_MODES)[number]
export const REVEAL_MODES = ['CEREMONY', 'AT_ONCE'] as const
export type RevealMode = (typeof REVEAL_MODES)[number]
/** HIDE = issue it, the family sees it only after paying · HOLD = do not issue until paid · IGNORE = invoices do not matter */
export const INVOICE_MODES = ['HIDE', 'HOLD', 'IGNORE'] as const
export type InvoiceMode = (typeof INVOICE_MODES)[number]
/** owner 11/12: may the family print it from the portal? (the owner opens / closes it; closed by default) */
export const PRINT_MODES = ['DENY', 'ALLOW'] as const
export type PrintMode = (typeof PRINT_MODES)[number]

export type ScopeType = 'COMPANY' | 'CAMPUS' | 'TRACK' | 'COURSE' | 'LEVEL'
export const SCOPE_ORDER: ScopeType[] = ['LEVEL', 'COURSE', 'TRACK', 'CAMPUS', 'COMPANY']

export interface CertRule {
  scope: ScopeType
  /** the id of the branch / track / course / level; empty for COMPANY */
  scopeId?: string | null
  issue?: IssueMode | null
  reveal?: RevealMode | null
  invoice?: InvoiceMode | null
  print?: PrintMode | null
}

export interface CertPolicy { issue: IssueMode; reveal: RevealMode; invoice: InvoiceMode; print: PrintMode; from: { issue: ScopeType; reveal: ScopeType; invoice: ScopeType; print: ScopeType } }

export const DEFAULT_POLICY: Omit<CertPolicy, 'from'> = { issue: 'AUTO', reveal: 'CEREMONY', invoice: 'HIDE', print: 'DENY' }

export interface PlaceOf { campusId?: string | null; trackId?: string | null; courseId?: string | null; levelId?: string | null }

const idFor = (scope: ScopeType, p: PlaceOf) =>
  scope === 'LEVEL' ? p.levelId : scope === 'COURSE' ? p.courseId : scope === 'TRACK' ? p.trackId : scope === 'CAMPUS' ? p.campusId : null

/** The rule that applies to one certificate (each field separately: a level may change only «reveal»). */
export function resolvePolicy(rules: CertRule[], place: PlaceOf): CertPolicy {
  const pick = <K extends 'issue' | 'reveal' | 'invoice' | 'print'>(key: K): [NonNullable<CertRule[K]>, ScopeType] => {
    for (const scope of SCOPE_ORDER) {
      const id = idFor(scope, place)
      if (scope !== 'COMPANY' && !id) continue
      const r = rules.find((x) => x.scope === scope && (scope === 'COMPANY' || x.scopeId === id) && x[key])
      if (r) return [r[key] as NonNullable<CertRule[K]>, scope]
    }
    return [DEFAULT_POLICY[key] as NonNullable<CertRule[K]>, 'COMPANY']
  }
  const [issue, fi] = pick('issue'), [reveal, fr] = pick('reveal'), [invoice, fv] = pick('invoice'), [print, fp] = pick('print')
  return { issue, reveal, invoice, print, from: { issue: fi, reveal: fr, invoice: fv, print: fp } }
}

/** Cleans what the settings screen sends: known values only, one rule per scope, at most 300. */
export function cleanRules(raw: unknown): CertRule[] {
  if (!Array.isArray(raw)) return []
  const out = new Map<string, CertRule>()
  for (const x of raw.slice(0, 300)) {
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    const scope = String(r.scope ?? '') as ScopeType
    if (!SCOPE_ORDER.includes(scope)) continue
    const scopeId = scope === 'COMPANY' ? null : String(r.scopeId ?? '').trim().slice(0, 40)
    if (scope !== 'COMPANY' && !scopeId) continue
    const issue = ISSUE_MODES.includes(r.issue as IssueMode) ? (r.issue as IssueMode) : null
    const reveal = REVEAL_MODES.includes(r.reveal as RevealMode) ? (r.reveal as RevealMode) : null
    const invoice = INVOICE_MODES.includes(r.invoice as InvoiceMode) ? (r.invoice as InvoiceMode) : null
    const print = PRINT_MODES.includes(r.print as PrintMode) ? (r.print as PrintMode) : null
    if (!issue && !reveal && !invoice && !print) continue
    out.set(`${scope}:${scopeId ?? ''}`, { scope, scopeId, issue, reveal, invoice, print })
  }
  return [...out.values()]
}

// ── what happens to one certificate when the student passes ──────────────────────────────────────────────────

/** null = nothing held · APPROVAL = waiting for a manager · INVOICE = hidden from the family until paid */
export type HoldReason = 'APPROVAL' | 'INVOICE' | null

export type IssueDecision =
  | { issue: false; why: 'MANUAL' | 'UNPAID' }
  | { issue: true; hold: HoldReason; reveal: boolean }

/**
 * `auto` = the system issues it on its own (a result passed, a recorded course finished) · false = a person pressed «issue».
 * `unpaid` = the student has an unpaid invoice for this group / course.
 */
export function decideIssue(p: Pick<CertPolicy, 'issue' | 'reveal' | 'invoice'>, o: { auto: boolean; unpaid: boolean }): IssueDecision {
  if (o.auto && p.issue === 'MANUAL') return { issue: false, why: 'MANUAL' }
  if (o.unpaid && p.invoice === 'HOLD') return { issue: false, why: 'UNPAID' }
  const hold: HoldReason = o.auto && p.issue === 'APPROVAL' ? 'APPROVAL' : o.unpaid && p.invoice === 'HIDE' ? 'INVOICE' : null
  return { issue: true, hold, reveal: p.reveal === 'AT_ONCE' && hold === null }
}

/** After approval / payment: the next hold, or none. Reveal at once only when the rule says so. */
export function afterRelease(p: Pick<CertPolicy, 'reveal' | 'invoice'>, o: { unpaid: boolean }): { hold: HoldReason; reveal: boolean } {
  const hold: HoldReason = o.unpaid && p.invoice === 'HIDE' ? 'INVOICE' : null
  return { hold, reveal: p.reveal === 'AT_ONCE' && hold === null }
}

/** Reveal / print / copy only for certificates that are not held. */
export const isReleased = (c: { holdReason: string | null; status: string }) => c.status === 'VALID' && !c.holdReason

export const LABELS = {
  issue: { AUTO: ['As soon as the student passes', 'أول ما الطالب ينجح'], APPROVAL: ['After a manager approves', 'بعد موافقة المدير'], MANUAL: ['Only when someone issues it', 'لما حد يطلّعها بنفسه'] },
  reveal: { CEREMONY: ['At the ceremony (reveal screen)', 'في الحفلة (شاشة الكشف)'], AT_ONCE: ['At once', 'على طول'] },
  invoice: { HIDE: ['Issue it, show it after payment', 'تطلع وتستخبى لحد الدفع'], HOLD: ['Do not issue until paid', 'ماتطلعش لحد الدفع'], IGNORE: ['Invoices do not matter', 'الفواتير مالهاش دعوة'] },
  print: { DENY: ['The family cannot print it', 'ولي الأمر مايطبعش'], ALLOW: ['The family may print it', 'ولي الأمر يقدر يطبع'] },
} as const
