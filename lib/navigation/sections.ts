/**
 * The menu. Screens batch 2 (owner 4/12, docs/design-screens-batch2.md): 8 sections ("hubs") instead of 12, by the WORK not by
 * the table (S314); each opens its first page and the pages of a section show as tabs on top (components/layout/HubTabs.tsx,
 * at most 8, the rest under «More»). A page lives in ONE section only (reports are also cards in the Reports centre).
 * MERGES (S315): look-alike pages are ONE tab, their pages switch inside it. The order of the sections follows the job title
 * (AppSetting `nav.order`, Super Admin) > the role (S316). Old template screens (LEGACY) are no longer in the menu at all
 * (S317): Super Admin opens them from Settings → «Old screens». Keys = the English item names in app/dashboard/layout-client.tsx.
 * Pure, tested in tests/nav-sections.test.ts.
 */

export const HUB_KEYS = ['home', 'admissions', 'students', 'learning', 'money', 'staff', 'communication', 'admin'] as const
export type HubKey = (typeof HUB_KEYS)[number]

/** Each section and its pages, in tab order (the most used first: only 8 show as tabs). */
export const HUBS: { key: HubKey; en: string; ar: string; items: string[] }[] = [
  { key: 'home', en: 'Home', ar: 'الرئيسية', items: ['Dashboard', 'Tasks & Projects', 'My Calendar', 'My Schedule', 'My Substitutions', 'My Certificates', 'One-to-One Requests', 'Owner Board', 'User Guide'] },
  { key: 'admissions', en: 'Customers & registration', ar: 'العملاء والتسجيل', items: ['Quick Registration', 'Customer Follow-up', 'Trial Lessons', 'Admissions', 'Family Accounts', 'Track & Placement Tests', 'Forms', 'Enrolment Codes', 'Landing Leads', 'Schools Board', 'Schools', 'School Class Lists'] },
  { key: 'students', en: 'Students & groups', ar: 'الطلاب والجروبات', items: ['Students', 'Groups', 'Attendance', 'Student Attendance', 'My Students', 'Groups Schedule', 'Reception', 'Pickup', 'Incidents', 'Session Photos', 'Waiting List', 'Renewals', 'Follow-ups', 'Learning Follow-up', 'Who May Leave', 'Absence Excuses', 'One-to-One', 'Holidays', 'Group Policies', 'First-Session Guarantee', 'Student Requests', 'Duplicate Students', 'Incomplete Groups', 'Birthdays', 'Attendance Report'] },
  { key: 'learning', en: 'Learning', ar: 'التعليم', items: ['LMS', 'Nova', 'Nova Challenges', 'Nova Daily', 'Brain Gym', 'Brain Gym (family)', 'Courses', 'Level Results', 'LMS Results', 'Session Reports', 'Recorded Courses', 'Live Lessons', 'Lesson Quality', 'Student Questions', 'Protected Videos', 'Passport & Stamps', 'ID Cards', 'All Certificates', 'Certificate Reveal', 'Certificate Designer', 'Documents', 'Prints', 'Education Stats', 'Grading Weights'] },
  { key: 'money', en: 'Money', ar: 'الفلوس', items: ['Fee Collection', 'Approvals', 'Fees', 'Accounting Hub', 'Accounts & Cash', 'Wallet & Top-ups', 'Family Packages', 'Discounts', 'Refunds', 'Expense Ledger', 'Month Close', 'Family Invoice', 'Closed Lessons', 'Fees & Charges', 'Payment Cancels', 'Financial Reports', 'Groups Financials'] },
  { key: 'staff', en: 'Team', ar: 'الفريق', items: ['All Staff', 'Staff Directory', 'Who Works Today', 'Leaves', 'Absence Requests', 'Payroll', 'Staff Salaries', 'Substitute Reconciliation', 'Team Needs & Goals', 'Instructor Performance', 'Team Rankings', 'My File', 'My Salary', 'HR & Salary', 'Limits & Leave Rules'] },
  { key: 'communication', en: 'Communication', ar: 'التواصل', items: ['Announcements', 'My Announcements', 'Events', 'Complaints', 'Bulk WhatsApp', 'WhatsApp Inbox', 'Community', 'Important Now', 'Referrals', 'Ratings', 'Help & FAQ'] },
  { key: 'admin', en: 'Management', ar: 'الإدارة', items: ['Reports Centre', 'Campuses', 'Partners', 'Kits & Tools', 'Business Growth', 'Profitability', 'Settings Centre', 'Easy Permissions', 'Permissions', 'Temporary Permissions', 'Credential Management', 'Import & Export', 'Website', 'Website Visitors', 'Platform', 'Agreements', 'Message Templates', 'Notifications', 'Backups', 'Change Log', 'Who Saw What', 'Data Health', 'Usage', 'Settings'] },
]

/** S315: look-alike pages = ONE tab; the first page the person may open leads, the others switch inside it. */
export const MERGES: string[][] = [
  ['All Staff', 'Staff Directory'],
  // S2681: four screens for the team — the people, who works today, the pay, the performance — and «my file»
  ['Who Works Today', 'Leaves', 'Absence Requests'],
  ['Payroll', 'Staff Salaries', 'Substitute Reconciliation'],
  ['Instructor Performance', 'Team Rankings'],
  ['My File', 'My Salary', 'HR & Salary'],
  ['Attendance', 'Student Attendance'],
  // S2069: «which families need us» = one tab; the child who went quiet and the risk list switch inside it
  ['Follow-ups', 'Learning Follow-up', 'Who May Leave'],
  ['Level Results', 'LMS Results'],
  // S2068: Nova (points, challenges, store) and Nova Daily (brain gym) are one game for the team — one tab, switch inside
  ['Nova', 'Nova Daily'],
  ['Easy Permissions', 'Permissions', 'Temporary Permissions', 'Credential Management'],
]

/** At most this many tabs on top of a page; the rest go under «More». */
export const MAX_TABS = 8

/** Old template screens (replaced by newer TechNova screens) — not in the menu; Super Admin opens them from Settings. */
export const LEGACY_LINKS: { name: string; href: string }[] = [
  { name: 'Admin Workspace', href: '/dashboard/admin' },
  { name: 'Classes (Legacy)', href: '/dashboard/classes' }, { name: 'Class Attendance (Legacy)', href: '/dashboard/attendance/legacy' },
  { name: 'Exams', href: '/dashboard/exams' }, { name: 'Results', href: '/dashboard/results' }, { name: 'Report Cards', href: '/dashboard/report-cards' },
  { name: 'Promotions', href: '/dashboard/promotions' }, { name: 'Timetable', href: '/dashboard/timetable' }, { name: 'Academic Engine', href: '/dashboard/academic' },
  { name: 'Academic Queries', href: '/dashboard/queries' }, { name: 'Calendar', href: '/dashboard/calendar' }, { name: 'My Courses', href: '/dashboard/enrollment' },
  { name: 'Staff Attendance', href: '/dashboard/teachers/attendance' }, { name: 'Biometric Import', href: '/dashboard/admin/attendance-import' },
  { name: 'Tasks & Marks', href: '/dashboard/teacher/tasks' }, { name: 'Daily Scores', href: '/dashboard/teacher/daily-scores' },
  { name: 'Grade Entry', href: '/dashboard/teacher/grade-entry' }, { name: 'Student Targets', href: '/dashboard/teacher/targets' },
  { name: 'Exam Results', href: '/dashboard/teacher/results' }, { name: 'Monthly Monitoring', href: '/dashboard/teacher/monthly-monitoring' },
  { name: 'Student Leaves', href: '/dashboard/teacher/leaves' },
]
export const LEGACY_ITEMS = new Set(LEGACY_LINKS.map((l) => l.name))

/** Portal pages (parents / students): they keep a short flat menu. */
const PORTAL_ITEMS = new Set(['Family Home', 'More', 'My Requests', 'My Rules', 'User Guide', 'My Children', 'My Learning', 'Live Lesson', 'My Passport', 'My Profile', 'Certificates'])

/** S316: the sections in the order each role works (home always first; any section not listed follows in the usual order). */
export const ROLE_HUB_ORDER: Record<string, HubKey[]> = {
  SECRETARY: ['home', 'students', 'admissions', 'communication', 'money'],
  ACCOUNTANT: ['home', 'money', 'students', 'staff'],
  TEACHER: ['home', 'students', 'learning', 'communication'],
  BRANCH_MANAGER: ['home', 'students', 'admissions', 'money', 'staff', 'communication'],
}

export const isHubKey = (k: unknown): k is HubKey => typeof k === 'string' && (HUB_KEYS as readonly string[]).includes(k)

/** A saved order cleaned: known keys, no repeats. */
export function cleanOrder(v: unknown): HubKey[] {
  return Array.isArray(v) ? [...new Set(v.filter(isHubKey))] : []
}

export interface NavOrderSetting { titles: Record<string, HubKey[]> }
export function cleanNavOrderSetting(v: unknown): NavOrderSetting {
  const titles: Record<string, HubKey[]> = {}
  const raw = (v && typeof v === 'object' ? (v as { titles?: unknown }).titles : null) ?? {}
  if (raw && typeof raw === 'object') for (const [id, o] of Object.entries(raw as Record<string, unknown>)) {
    const c = cleanOrder(o)
    if (c.length) titles[id] = c
  }
  return { titles }
}

/** The person's section order: job title > role > the usual order. Home first, everything else after the listed ones. */
export function hubOrder(role: string, jobTitleId: string | null | undefined, setting?: NavOrderSetting | null): HubKey[] {
  const picked = (jobTitleId && setting?.titles[jobTitleId]) || ROLE_HUB_ORDER[role] || []
  const head = ['home' as HubKey, ...picked.filter((k) => k !== 'home')]
  return [...head, ...HUB_KEYS.filter((k) => !head.includes(k))]
}

export function hubOf(name: string): HubKey | 'legacy' {
  if (LEGACY_ITEMS.has(name)) return 'legacy'
  return HUBS.find((h) => h.items.includes(name))?.key ?? 'home'
}
export const isKnownItem = (name: string) => LEGACY_ITEMS.has(name) || PORTAL_ITEMS.has(name) || HUBS.some((h) => h.items.includes(name))

/** S850 (owner): a parent / student is not «management» — their sections read «My page» and «My account» */
const PORTAL_LABELS: Partial<Record<HubKey, { en: string; ar: string }>> = { home: { en: 'My page', ar: 'ملفي' }, admin: { en: 'My account', ar: 'حسابي' } }
const PORTAL_ROLES = new Set(['PARENT', 'GUARDIAN', 'STUDENT'])

export function hubLabel(key: HubKey | 'legacy', ar: boolean, role?: string | null) {
  if (key === 'legacy') return ar ? 'شاشات قديمة' : 'Old screens'
  const p = role && PORTAL_ROLES.has(role) ? PORTAL_LABELS[key] : undefined
  if (p) return ar ? p.ar : p.en
  const h = HUBS.find((x) => x.key === key)!
  return ar ? h.ar : h.en
}

/**
 * Training note 9 (16/12): per role, the pages that come FIRST inside their section, in this order (the rest keep the
 * section's order). A page the role cannot see is simply skipped. The open page always shows (splitTabs).
 */
export const ROLE_TAB_FIRST: Record<string, string[]> = {
  SECRETARY: ['Students', 'Attendance', 'Reception', 'Groups', 'Waiting List', 'Pickup', 'Absence Excuses', 'Renewals', 'Quick Registration', 'Family Accounts', 'Customer Follow-up'],
  BRANCH_MANAGER: ['Students', 'Groups', 'Attendance', 'Waiting List', 'Incomplete Groups', 'Renewals', 'Who May Leave', 'Groups Schedule'],
  TEACHER: ['My Students', 'Student Attendance', 'Groups Schedule', 'Absence Excuses'],
  ACCOUNTANT: ['Students', 'Reception', 'Renewals'],
  MARKETING: ['Customer Follow-up', 'Quick Registration', 'Landing Leads', 'Forms', 'Track & Placement Tests'],
}

export interface Hub<T> { key: HubKey; items: T[]; members: Record<string, T[]> }

/**
 * The sections a person sees, each with their visible pages in tab order. Old template screens never show here. Pages of a
 * merge collapse into their first visible page (`members[lead]` = all of them, the lead first); two pages with the same
 * link show once. `order` = hubOrder(...) (default: the usual order).
 */
export function buildHubs<T extends { name: string; href?: string }>(items: T[], role: string, order: HubKey[] = [...HUB_KEYS]): Hub<T>[] {
  const visible = items.filter((i) => !LEGACY_ITEMS.has(i.name))
  // training note 9 (16/12): the pages a role uses every day come first inside their section (before «More»)
  const first = ROLE_TAB_FIRST[role] ?? []
  const pos = (key: HubKey, name: string) => {
    const f = first.indexOf(name)
    return f >= 0 ? f - 1000 : (HUBS.find((h) => h.key === key)?.items.indexOf(name) ?? 99)
  }
  const keys = [...order, ...HUB_KEYS.filter((k) => !order.includes(k))]
  return keys
    .map((key) => {
      const hub = HUBS.find((h) => h.key === key)!
      const mine = visible
        .filter((i) => hub.items.includes(i.name) || (key === 'home' && !HUBS.some((h) => h.items.includes(i.name))))
        .sort((a, b) => pos(key, a.name) - pos(key, b.name))
      const members: Record<string, T[]> = {}
      const out: T[] = []
      const seenHref = new Set<string>()
      for (const i of mine) {
        const merge = MERGES.find((m) => m.includes(i.name))
        const lead = merge ? out.find((o) => merge.includes(o.name)) : undefined
        if (lead) {
          if (!i.href || !members[lead.name].some((m) => m.href === i.href)) members[lead.name].push(i)
          continue
        }
        if (i.href && seenHref.has(i.href)) continue
        if (i.href) seenHref.add(i.href)
        out.push(i)
        members[i.name] = [i]
      }
      return { key, items: out, members }
    })
    .filter((h) => h.items.length > 0)
}

/** S314: the tabs shown (≤ MAX_TABS; the open page always shows, taking the last place when it is far down) + the rest. */
export function splitTabs<T>(items: T[], current: T | undefined, max = MAX_TABS): { shown: T[]; more: T[] } {
  if (items.length <= max) return { shown: items, more: [] }
  let shown = items.slice(0, max - 1)
  const rest = items.slice(max - 1)
  if (current && rest.includes(current)) shown = [...shown, current]
  else shown = [...shown, rest[0]]
  return { shown, more: items.filter((i) => !shown.includes(i)) }
}

/** S316: the last pages a person opened (newest first, at most `max`, no repeats). */
export function pushRecent(list: string[], name: string, max = 5): string[] {
  return [name, ...list.filter((n) => n !== name)].slice(0, max)
}

/** Menu search: matches the English or Arabic name (case-insensitive, Arabic letters normalised a little). */
export function normalizeSearch(s: string) {
  return s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim()
}
export function matchesSearch(q: string, en: string, ar: string): boolean {
  const n = normalizeSearch(q)
  return !n || normalizeSearch(en).includes(n) || normalizeSearch(ar).includes(n)
}
