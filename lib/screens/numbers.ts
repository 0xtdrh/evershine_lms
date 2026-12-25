/**
 * Screens batch 1 — S320 + S366 (owner 4/12): the 2–4 key numbers above a list. PURE (no prisma): the catalog of numbers per
 * screen, the default pick per role, and the job title's own pick (AppSetting `screens.numbers`, Super Admin) on top.
 * Order: job title's pick > role default > company default. A number the person may not see (money without fees:read…)
 * is dropped and the next allowed one takes its place, so a screen always shows up to 4.
 */
// batch 3 (owner 4/12): + attendance, invoices, waiting list, CRM, complaints; 3-ج (5/12): + 10 more
export const SCREENS = ['students', 'groups', 'collection', 'tasks', 'attendance', 'invoices', 'waiting', 'crm', 'complaints',
  'renewals', 'wallet', 'refunds', 'expenses', 'treasury', 'staff', 'leaves', 'announcements', 'sessionReports', 'levelResults', 'partners'] as const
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
  attendance: [
    { key: 'TODAY_SESSIONS', en: 'Sessions today', ar: 'حصص النهارده', need: 'none' },
    { key: 'TAKEN_TODAY', en: 'Attendance taken today', ar: 'اتاخد حضورها النهارده', need: 'none' },
    { key: 'MISSING_WEEK', en: 'Not taken (last 7 days)', ar: 'حضور ماتاخدش (آخر 7 أيام)', need: 'none' },
    { key: 'ABSENT_TODAY', en: 'Absent today', ar: 'غايبين النهارده', need: 'none' },
  ],
  invoices: [
    { key: 'OVERDUE_INV', en: 'Late invoices', ar: 'فواتير متأخرة', need: 'money' },
    { key: 'UNPAID', en: 'Not paid', ar: 'مادفعتش', need: 'money' },
    { key: 'PARTIAL_INV', en: 'Paid part', ar: 'مدفوع جزء', need: 'money' },
    { key: 'PROOFS', en: 'Receipts to check', ar: 'إيصالات مستنية مراجعة', need: 'money' },
  ],
  waiting: [
    { key: 'WAITING', en: 'Waiting', ar: 'مستنيين', need: 'none' },
    { key: 'WAIT_LONG', en: 'Waiting over 2 weeks', ar: 'مستنيين أكتر من أسبوعين', need: 'none' },
    { key: 'FOR_GROUP', en: 'Waiting for a full group', ar: 'مستنيين جروب مليان', need: 'none' },
    { key: 'NEW_WEEK', en: 'New this week', ar: 'جداد الأسبوع ده', need: 'none' },
  ],
  crm: [
    { key: 'CRM_LATE', en: 'Nobody called yet (late)', ar: 'ماحدش كلّمهم (متأخر)', need: 'none' },
    { key: 'CRM_MINE', en: 'New for me', ar: 'جداد ليّا', need: 'none' },
    { key: 'CRM_TASKS', en: 'My follow-ups due', ar: 'متابعاتي المستحقة', need: 'none' },
    { key: 'CRM_HOT', en: 'Hot 🔥', ar: 'سخنين 🔥', need: 'none' },
  ],
  complaints: [
    { key: 'C_OPEN', en: 'Open', ar: 'مفتوحة', need: 'none' },
    { key: 'C_LATE', en: 'Past the deadline', ar: 'عدّت ميعادها', need: 'none' },
    { key: 'C_MINE', en: 'Given to me', ar: 'معايا أنا', need: 'none' },
    { key: 'C_RESOLVED_WEEK', en: 'Solved this week', ar: 'اتحلّت الأسبوع ده', need: 'none' },
  ],
  // 3-ج (owner 5/12): the screen's own permission already covers its money (wallet / refunds / expenses / treasury)
  renewals: [
    { key: 'RN_WAITING', en: 'Not answered yet', ar: 'لسه مارّدوش', need: 'none' },
    { key: 'RN_YES', en: 'Continuing', ar: 'مكمّلين', need: 'none' },
    { key: 'RN_NO', en: 'Not continuing', ar: 'مش مكمّلين', need: 'none' },
  ],
  wallet: [
    { key: 'W_PREPAID', en: 'Prepaid in wallets', ar: 'فلوس مقدّم في المحافظ', need: 'none' },
    { key: 'W_TOPUPS', en: 'Receipts to check', ar: 'إيصالات للمراجعة', need: 'none' },
    { key: 'W_WITHDRAW', en: 'Withdrawals to approve', ar: 'سحب مستني موافقة', need: 'none' },
    { key: 'W_TODAY', en: 'Topped up today', ar: 'اتشحن النهارده', need: 'none' },
  ],
  refunds: [
    { key: 'RF_PENDING', en: 'Waiting approval', ar: 'مستني موافقة', need: 'none' },
    { key: 'RF_MONTH', en: 'Refunded this month', ar: 'اترجّع الشهر ده', need: 'none' },
    { key: 'RF_COUNT_MONTH', en: 'Refunds this month', ar: 'عمليات الشهر ده', need: 'none' },
    { key: 'RF_WALLET_MONTH', en: 'To wallets this month', ar: 'للمحافظ الشهر ده', need: 'none' },
  ],
  expenses: [
    { key: 'EX_TODAY', en: 'Spent today', ar: 'اتصرف النهارده', need: 'none' },
    { key: 'EX_MONTH', en: 'This month', ar: 'الشهر ده', need: 'none' },
    { key: 'EX_COUNT_MONTH', en: 'Expenses this month', ar: 'عدد مصاريف الشهر', need: 'none' },
    { key: 'EX_LAST_MONTH', en: 'Last month', ar: 'الشهر اللي فات', need: 'none' },
  ],
  treasury: [
    { key: 'TR_TOTAL', en: 'All accounts', ar: 'كل الحسابات', need: 'none' },
    { key: 'TR_TRANSFERS', en: 'Transfers to approve', ar: 'تحويلات مستنية موافقة', need: 'none' },
    { key: 'TR_COUNTS', en: 'Cash counts to approve', ar: 'جرد مستني موافقة', need: 'none' },
    { key: 'TR_NOT_PLACED', en: 'Money with no account', ar: 'فلوس من غير حساب', need: 'none' },
  ],
  staff: [
    { key: 'ST_ALL', en: 'Staff', ar: 'الموظفين', need: 'none' },
    { key: 'ST_TEACHERS', en: 'Instructors', ar: 'المدربين', need: 'none' },
    { key: 'ST_NEW_MONTH', en: 'Joined this month', ar: 'جداد الشهر ده', need: 'none' },
    { key: 'ST_STOPPED', en: 'Stopped accounts', ar: 'حسابات موقوفة', need: 'none' },
  ],
  // S1126 (owner 18/12): the partners screen
  partners: [
    { key: 'PT_ACTIVE', en: 'Active partners', ar: 'شركاء شغّالين', need: 'none' },
    { key: 'PT_KIDS', en: 'Children at partners', ar: 'أطفال عند الشركاء', need: 'none' },
    { key: 'PT_DRAFTS', en: 'Statements to approve', ar: 'كشوف مستنية موافقة', need: 'none' },
    { key: 'PT_REQUESTS', en: 'Requests to answer', ar: 'طلبات مستنية رد', need: 'none' },
    { key: 'PT_OWED', en: 'Partners owe us', ar: 'لينا عند الشركاء', need: 'money' },
  ],
  leaves: [
    { key: 'LV_PENDING', en: 'Waiting a decision', ar: 'مستنية قرار', need: 'none' },
    { key: 'LV_TODAY', en: 'On leave today', ar: 'في إجازة النهارده', need: 'none' },
    { key: 'LV_MONTH', en: 'Approved this month', ar: 'اتوافق عليها الشهر ده', need: 'none' },
  ],
  announcements: [
    { key: 'AN_PENDING', en: 'Waiting approval', ar: 'مستنية موافقة', need: 'none' },
    { key: 'AN_MONTH', en: 'Sent this month', ar: 'اتبعتت الشهر ده', need: 'none' },
    { key: 'AN_ACK_WAIT', en: 'Not confirmed yet', ar: 'لسه ماأكّدوش القراية', need: 'none' },
  ],
  sessionReports: [
    { key: 'SR_DRAFT', en: 'Not sent yet', ar: 'لسه ماتبعتتش', need: 'none' },
    { key: 'SR_TODAY', en: 'Made today', ar: 'اتعملت النهارده', need: 'none' },
    { key: 'SR_SENT_WEEK', en: 'Sent this week', ar: 'اتبعتت الأسبوع ده', need: 'none' },
  ],
  levelResults: [
    { key: 'LR_MONTH', en: 'Results this month', ar: 'نتايج الشهر ده', need: 'none' },
    { key: 'LR_PASSED', en: 'Passed this month', ar: 'نجحوا الشهر ده', need: 'none' },
    { key: 'LR_FAILED', en: 'Did not pass', ar: 'مانجحوش', need: 'none' },
    { key: 'LR_NO_NOTE', en: 'No instructor note', ar: 'من غير كلمة المدرب', need: 'none' },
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
  attendance: ['TODAY_SESSIONS', 'TAKEN_TODAY', 'MISSING_WEEK', 'ABSENT_TODAY'],
  invoices: ['OVERDUE_INV', 'UNPAID', 'PARTIAL_INV', 'PROOFS'],
  waiting: ['WAITING', 'WAIT_LONG', 'FOR_GROUP', 'NEW_WEEK'],
  crm: ['CRM_LATE', 'CRM_MINE', 'CRM_TASKS', 'CRM_HOT'],
  complaints: ['C_OPEN', 'C_LATE', 'C_MINE', 'C_RESOLVED_WEEK'],
  renewals: ['RN_WAITING', 'RN_YES', 'RN_NO'],
  wallet: ['W_PREPAID', 'W_TOPUPS', 'W_WITHDRAW', 'W_TODAY'],
  refunds: ['RF_PENDING', 'RF_MONTH', 'RF_COUNT_MONTH', 'RF_WALLET_MONTH'],
  expenses: ['EX_TODAY', 'EX_MONTH', 'EX_COUNT_MONTH', 'EX_LAST_MONTH'],
  treasury: ['TR_TOTAL', 'TR_TRANSFERS', 'TR_COUNTS', 'TR_NOT_PLACED'],
  staff: ['ST_ALL', 'ST_TEACHERS', 'ST_NEW_MONTH', 'ST_STOPPED'],
  leaves: ['LV_PENDING', 'LV_TODAY', 'LV_MONTH'],
  partners: ['PT_ACTIVE', 'PT_KIDS', 'PT_DRAFTS', 'PT_REQUESTS'],
  announcements: ['AN_PENDING', 'AN_MONTH', 'AN_ACK_WAIT'],
  sessionReports: ['SR_DRAFT', 'SR_TODAY', 'SR_SENT_WEEK'],
  levelResults: ['LR_MONTH', 'LR_PASSED', 'LR_FAILED', 'LR_NO_NOTE'],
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

/** S363: numbers where going UP is bad news (the arrow turns red when they rise, green when they fall) */
export const UP_IS_BAD = new Set(['RF_MONTH', 'RF_COUNT_MONTH', 'EX_MONTH', 'EX_COUNT_MONTH'])

/** S363: green / red / none for a change — red when it moves the wrong way */
export function changeTone(change: number | null | undefined, upIsBad = false): 'good' | 'bad' | null {
  if (change == null || change === 0) return null
  return (change > 0) !== upIsBad ? 'good' : 'bad'
}

/** % change, rounded; null when there is nothing to compare with */
export function changePct(now: number, before: number): number | null {
  if (!before) return null
  return Math.round(((now - before) / before) * 100)
}

/**
 * S1039 (test 15/12): when the period before was small (under 10), «↑ 550%» says little — the card shows the count instead
 * («↑ 11 more than before»). Counts only; money keeps the percent. null = show the percent.
 */
export function changeByCount(now: number, before: number): number | null {
  if (!before || before >= 10) return null
  return now - before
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
  attendance: ['missingAttendance', 'noSubstitute', 'excuses'],
  invoices: ['proofs', 'overdueInvoices', 'lateInstallments'],
  waiting: ['waitingReady', 'waitingCalls'], // the count itself is already the first number of the screen
  crm: ['crmLate', 'crmMine', 'crmTasks'],
  complaints: ['complaintsLate', 'complaintsMine'],
  renewals: ['renewalsUnanswered', 'groupsToAdvance'],
  wallet: ['topUps', 'withdrawals'],
  refunds: ['refunds'],
  expenses: ['expensesToApprove', 'budgetOver'],
  treasury: ['boxDiffsToDecide', 'cashCountsToApprove', 'transfersToApprove', 'cashBoxesNotCounted', 'moneyNotPlaced', 'bankNotReconciled'],
  staff: ['staffContractsEnding', 'accessReviewDue'],
  leaves: ['leaves'],
  partners: ['partnerStatements', 'partnerRequests'],
  announcements: ['announcementsToApprove', 'announcementsToConfirm'],
  sessionReports: ['reportsNotRated'],
  levelResults: ['homeworkToGrade'],
}

export function attentionFor(screen: Screen, tasks: { key: string; count: number }[]) {
  for (const k of ATTENTION[screen]) {
    const t = tasks.find((x) => x.key === k && x.count > 0)
    if (t) return t
  }
  return null
}
