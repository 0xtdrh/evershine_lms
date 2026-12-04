/**
 * Screens batch 1 — S320 + S366 (owner 4/12): the 2–4 key numbers above a list. PURE (no prisma): the catalog of numbers per
 * screen, the default pick per role, and the job title's own pick (AppSetting `screens.numbers`, Super Admin) on top.
 * Order: job title's pick > role default > company default. A number the person may not see (money without fees:read…)
 * is dropped and the next allowed one takes its place, so a screen always shows up to 4.
 */
export const SCREENS = ['students', 'groups', 'collection', 'tasks'] as const
export type Screen = (typeof SCREENS)[number]

/** what a number needs: money = fees:read, risk = the «who may leave» list (office roles + students:read) */
export type Need = 'none' | 'money' | 'risk'

export interface NumberDef { key: string; en: string; ar: string; need: Need }

export const NUMBERS: Record<Screen, NumberDef[]> = {
  students: [
    { key: 'ACTIVE', en: 'Active', ar: 'نشطين', need: 'none' },
    { key: 'NEW_MONTH', en: 'New this month', ar: 'جداد الشهر ده', need: 'none' },
    { key: 'OVERDUE', en: 'Late paying', ar: 'متأخرين في الدفع', need: 'money' },
    { key: 'PARTIAL', en: 'Paid part', ar: 'دافعين جزء', need: 'money' },
    { key: 'AT_RISK', en: 'May leave', ar: 'في خطر', need: 'risk' },
    { key: 'NO_GROUP', en: 'Not in a group', ar: 'مش في جروب', need: 'none' },
  ],
  groups: [
    { key: 'RUNNING', en: 'Running', ar: 'شغالة', need: 'none' },
    { key: 'SOON', en: 'Starting soon', ar: 'هتبدأ قريب', need: 'none' },
    { key: 'BELOW_MIN', en: 'Below the minimum', ar: 'تحت الحد الأدنى', need: 'none' },
    { key: 'FULL', en: 'Full', ar: 'مليانة', need: 'none' },
    { key: 'NO_TEACHER', en: 'No instructor', ar: 'من غير مدرب', need: 'none' },
  ],
  collection: [
    { key: 'TODAY', en: 'Collected today', ar: 'اتحصّل النهارده', need: 'money' },
    { key: 'OVERDUE_INV', en: 'Late invoices', ar: 'فواتير متأخرة', need: 'money' },
    { key: 'PROOFS', en: 'Receipts to check', ar: 'إيصالات مستنية مراجعة', need: 'money' },
    { key: 'MONTH', en: 'This month', ar: 'الشهر ده', need: 'money' },
  ],
  tasks: [
    { key: 'MINE_TODAY', en: 'Mine today', ar: 'ليّا النهارده', need: 'none' },
    { key: 'LATE', en: 'Late', ar: 'متأخرة', need: 'none' },
    { key: 'GIVEN_OPEN', en: 'Waiting on others', ar: 'مستنية غيري', need: 'none' },
    { key: 'DONE_WEEK', en: 'Done this week', ar: 'خلصت الأسبوع ده', need: 'none' },
  ],
}

/** role defaults (owner 4/12): the secretary sees the late + new first, the manager «may leave» + active, the accountant money */
const ROLE_DEFAULTS: Partial<Record<Screen, Record<string, string[]>>> = {
  students: {
    SECRETARY: ['NEW_MONTH', 'OVERDUE', 'NO_GROUP', 'ACTIVE'],
    ACCOUNTANT: ['OVERDUE', 'PARTIAL', 'ACTIVE', 'NEW_MONTH'],
    BRANCH_MANAGER: ['ACTIVE', 'AT_RISK', 'NEW_MONTH', 'OVERDUE'],
    ADMIN: ['ACTIVE', 'AT_RISK', 'NEW_MONTH', 'OVERDUE'],
    SUPER_ADMIN: ['ACTIVE', 'AT_RISK', 'NEW_MONTH', 'OVERDUE'],
  },
  groups: {
    SECRETARY: ['RUNNING', 'SOON', 'FULL', 'NO_TEACHER'],
  },
}

export const COMPANY_DEFAULT: Record<Screen, string[]> = {
  students: ['ACTIVE', 'NEW_MONTH', 'OVERDUE', 'AT_RISK'],
  groups: ['RUNNING', 'SOON', 'BELOW_MIN', 'FULL'],
  collection: ['TODAY', 'OVERDUE_INV', 'PROOFS', 'MONTH'],
  tasks: ['MINE_TODAY', 'LATE', 'GIVEN_OPEN', 'DONE_WEEK'],
}

export const MAX_NUMBERS = 4

/** AppSetting `screens.numbers`: { titles: { <jobTitleId>: { <screen>: keys[] } } } */
export interface NumbersSetting { titles: Record<string, Partial<Record<Screen, string[]>>> }

export const isScreen = (s: unknown): s is Screen => typeof s === 'string' && (SCREENS as readonly string[]).includes(s)

/** keep only real keys of the screen, no repeats, at most 4 */
export function cleanKeys(screen: Screen, keys: unknown): string[] {
  if (!Array.isArray(keys)) return []
  const known = new Set(NUMBERS[screen].map((n) => n.key))
  return [...new Set(keys.filter((k): k is string => typeof k === 'string' && known.has(k)))].slice(0, MAX_NUMBERS)
}

export function cleanSetting(raw: unknown): NumbersSetting {
  const out: NumbersSetting = { titles: {} }
  const titles = (raw as NumbersSetting | null)?.titles
  if (!titles || typeof titles !== 'object') return out
  for (const [id, v] of Object.entries(titles)) {
    if (!id || typeof v !== 'object' || !v) continue
    const one: Partial<Record<Screen, string[]>> = {}
    for (const s of SCREENS) {
      const k = cleanKeys(s, (v as Record<string, unknown>)[s])
      if (k.length) one[s] = k
    }
    if (Object.keys(one).length) out.titles[id] = one
  }
  return out
}

/**
 * The numbers this person sees on a screen. `allowed(need)` says what they may see. The title's pick wins, then the role's,
 * then the company's; numbers not allowed are dropped and the rest of the catalog fills the gap (never more than 4).
 */
export function pickNumbers(screen: Screen, who: { role: string; jobTitleId?: string | null }, setting: NumbersSetting, allowed: (n: Need) => boolean): string[] {
  const byTitle = who.jobTitleId ? setting.titles[who.jobTitleId]?.[screen] : undefined
  const first = byTitle?.length ? byTitle : (ROLE_DEFAULTS[screen]?.[who.role] ?? COMPANY_DEFAULT[screen])
  const ok = (k: string) => { const d = NUMBERS[screen].find((n) => n.key === k); return !!d && allowed(d.need) }
  const out = first.filter(ok)
  // a title that chose fewer numbers keeps its choice; otherwise fill up from the catalog
  if (!byTitle?.length) for (const n of NUMBERS[screen]) { if (out.length >= MAX_NUMBERS) break; if (!out.includes(n.key) && ok(n.key)) out.push(n.key) }
  return [...new Set(out)].slice(0, MAX_NUMBERS)
}

/** % change, rounded; null when there is nothing to compare with */
export function changePct(now: number, before: number): number | null {
  if (!before) return null
  return Math.round(((now - before) / before) * 100)
}

/**
 * S369: «what is waiting for you» above a list — the today tasks (lib/today/catalog.ts keys) that belong to each screen,
 * most important first. The line shows the first one with a count.
 */
export const ATTENTION: Record<Screen, string[]> = {
  students: ['followUps', 'deskFixList', 'studentsAwaitingPayment', 'admissions', 'crmAtRisk', 'studentRequests'],
  groups: ['missingAttendance', 'groupsBelowMinimum', 'groupsToAdvance', 'noSubstitute', 'waitingList', 'renewalsUnanswered'],
  collection: ['proofs', 'overdueInvoices', 'lateInstallments', 'refunds', 'paymentVoids', 'topUps'],
  tasks: ['workMine', 'workTeamLate'],
}

export function attentionFor(screen: Screen, tasks: { key: string; count: number }[]) {
  for (const k of ATTENTION[screen]) {
    const t = tasks.find((x) => x.key === k && x.count > 0)
    if (t) return t
  }
  return null
}
