/**
 * Staff overhaul extras (owner 4/12): S306 onboarding steps, S310 staff file (contract / probation alerts),
 * S308 access review every 3 months. Pure rules — no database.
 */
import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

// ── S310 staff file ─────────────────────────────────────────────────────────────────────────────────────────
export const CONTRACT_TYPES = ['PERMANENT', 'FIXED', 'PART_TIME', 'TRAINEE', 'FREELANCE'] as const
export const CONTRACT_AR: Record<(typeof CONTRACT_TYPES)[number], string> = { PERMANENT: 'دائم', FIXED: 'محدد المدة', PART_TIME: 'جزئي', TRAINEE: 'تدريب', FREELANCE: 'بالقطعة' }
const day = realDay().nullable().optional()
export const staffFileSchema = z.object({
  hireDate: day, contractType: z.enum(CONTRACT_TYPES).nullable().optional(), contractStart: day, contractEnd: day, probationEnd: day,
  jobDescription: z.string().trim().max(2000).nullable().optional(), notes: z.string().trim().max(2000).nullable().optional(),
  /** S2731: leave days a year for this person (empty = the company's number) */
  leaveDays: z.coerce.number().int().min(0).max(90).nullable().optional(),
}).refine((v) => !v.contractStart || !v.contractEnd || v.contractEnd >= v.contractStart, { message: 'Contract end is before its start · نهاية العقد قبل بدايته', path: ['contractEnd'] })
export type StaffFileInput = z.infer<typeof staffFileSchema>

export const DOC_KINDS = ['ID_CARD', 'CONTRACT', 'CERTIFICATE', 'OTHER'] as const
export const DOC_AR: Record<(typeof DOC_KINDS)[number], string> = { ID_CARD: 'صورة البطاقة', CONTRACT: 'العقد', CERTIFICATE: 'شهادة', OTHER: 'تاني' }
export const DOC_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
export const DOC_MAX_BYTES = 3 * 1024 * 1024

/** Security review 2: the file's first bytes must match the type it claims (a page renamed «.png» is refused). */
export function bytesMatchType(mime: string, b: Uint8Array): boolean {
  const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x)
  switch (mime) {
    case 'image/jpeg': return at(0, 0xff, 0xd8, 0xff)
    case 'image/png': return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    case 'image/webp': return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)
    case 'application/pdf': return at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)
    default: return false
  }
}

/** Days from `today` to `date` (both YYYY-MM-DD); negative = past. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

/** S310: what to warn about today. Each warning has a key so it is sent once. */
export function fileAlerts(f: { contractEnd?: string | null; probationEnd?: string | null; alerted?: string[] }, today: string, contractDays = 30, probationDays = 7) {
  const out: { key: string; kind: 'CONTRACT_ENDING' | 'CONTRACT_ENDED' | 'PROBATION_ENDING'; date: string; days: number }[] = []
  const sent = new Set(f.alerted ?? [])
  if (f.contractEnd) {
    const d = daysUntil(f.contractEnd, today)
    if (d >= 0 && d <= contractDays && !sent.has(`C:${f.contractEnd}`)) out.push({ key: `C:${f.contractEnd}`, kind: 'CONTRACT_ENDING', date: f.contractEnd, days: d })
    if (d < 0 && d >= -7 && !sent.has(`CX:${f.contractEnd}`)) out.push({ key: `CX:${f.contractEnd}`, kind: 'CONTRACT_ENDED', date: f.contractEnd, days: d })
  }
  if (f.probationEnd) {
    const d = daysUntil(f.probationEnd, today)
    if (d >= 0 && d <= probationDays && !sent.has(`P:${f.probationEnd}`)) out.push({ key: `P:${f.probationEnd}`, kind: 'PROBATION_ENDING', date: f.probationEnd, days: d })
  }
  return out
}

// ── S306 onboarding ─────────────────────────────────────────────────────────────────────────────────────────
export type OnboardFacts = { hasTitle: boolean; hasPlace: boolean; twoStep: boolean; guideRead: boolean; changedPassword: boolean; signedIn: boolean; hasManager: boolean; firstWeekTasks: number; firstWeekDone: number }
export const ONBOARD_STEPS = [
  { key: 'account', en: 'Account made', ar: 'الحساب اتعمل' },
  { key: 'title', en: 'Job title', ar: 'المسمّى الوظيفي' },
  { key: 'place', en: 'Branch', ar: 'الفرع' },
  { key: 'manager', en: 'Direct manager', ar: 'المدير المباشر' },
  { key: 'signIn', en: 'First sign-in + own password', ar: 'أول دخول + باسورد خاص بيه' },
  { key: 'twoStep', en: 'Two-step sign-in', ar: 'الدخول بخطوتين' },
  { key: 'guide', en: 'Read the user guide', ar: 'قرا دليل الاستخدام' },
  { key: 'tasks', en: 'First-week tasks', ar: 'مهام أول أسبوع' },
] as const
export function onboardingSteps(f: OnboardFacts) {
  const done: Record<string, boolean> = {
    account: true, title: f.hasTitle, place: f.hasPlace, manager: f.hasManager, signIn: f.signedIn && f.changedPassword,
    twoStep: f.twoStep, guide: f.guideRead, tasks: f.firstWeekTasks > 0 && f.firstWeekDone >= f.firstWeekTasks,
  }
  const steps = ONBOARD_STEPS.map((s) => ({ ...s, done: done[s.key] }))
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length, complete: steps.every((s) => s.done) }
}

/** First-week tasks by role (day offset from the start, YYYY-MM-DD computed by the engine). */
export function firstWeekTasks(role: string): { day: number; en: string; ar: string; href?: string }[] {
  const common = [
    { day: 0, en: 'Sign in and change your password', ar: 'ادخل وغيّر الباسورد بتاعك', href: '/dashboard/profile' },
    { day: 0, en: 'Turn on two-step sign-in', ar: 'شغّل الدخول بخطوتين', href: '/dashboard/profile' },
    { day: 1, en: 'Read the user guide for your job', ar: 'اقرا دليل الاستخدام بتاع شغلك', href: '/dashboard/guide' },
    { day: 2, en: 'Meet your manager: what is expected this month', ar: 'اقعد مع مديرك: المطلوب منك الشهر ده' },
  ]
  const byRole: Record<string, { day: number; en: string; ar: string; href?: string }[]> = {
    SECRETARY: [{ day: 2, en: 'Sit with the front desk for a full day', ar: 'اقعد يوم كامل مع الاستقبال' }, { day: 4, en: 'Record a payment and a new admission with your manager watching', ar: 'سجّل دفعة وطالب جديد ومديرك جنبك', href: '/dashboard/reception' }],
    TEACHER: [{ day: 2, en: 'Watch a full session of a senior instructor', ar: 'احضر حصة كاملة مع مدرب قديم' }, { day: 3, en: 'Open the curriculum of your first level', ar: 'افتح منهج أول مستوى هتدرّسه', href: '/dashboard/curriculum' }, { day: 5, en: 'Take attendance in your first session', ar: 'خد الحضور في أول حصة ليك', href: '/dashboard/teacher/attendance' }],
    ACCOUNTANT: [{ day: 2, en: 'Go through the money screens with your manager', ar: 'لف على شاشات الفلوس مع مديرك', href: '/dashboard/treasury' }, { day: 4, en: 'Do a cash count with the branch', ar: 'اعمل جرد خزنة مع الفرع', href: '/dashboard/treasury?tab=count' }],
    MARKETING: [{ day: 2, en: 'Go through the CRM and the website requests', ar: 'لف على متابعة العملاء وطلبات الموقع', href: '/dashboard/crm' }],
    BRANCH_MANAGER: [{ day: 2, en: 'Open your branch page and today tasks', ar: 'افتح صفحة فرعك ومهام النهارده', href: '/dashboard' }, { day: 4, en: 'Meet every instructor of your branch', ar: 'اقعد مع كل مدربين فرعك' }],
    ADMIN: [{ day: 2, en: 'Go through the settings centre with the owner', ar: 'لف على مركز الإعدادات مع المالك', href: '/dashboard/settings' }],
  }
  return [...common, ...(byRole[role] ?? [])]
}

// ── S308 access review ─────────────────────────────────────────────────────────────────────────────────────
export const REVIEW_EVERY_DAYS = 90
export function reviewDue(lastReviewAt: string | null, now: Date) {
  if (!lastReviewAt) return true
  return now.getTime() - Date.parse(lastReviewAt) >= REVIEW_EVERY_DAYS * 86_400_000
}
/** An account counts as «not used» when nobody signed in with it for 90 days (or never, 14 days after it was made). */
export function unused(lastLogin: Date | null, createdAt: Date, now: Date) {
  if (lastLogin) return now.getTime() - lastLogin.getTime() >= REVIEW_EVERY_DAYS * 86_400_000
  return now.getTime() - createdAt.getTime() >= 14 * 86_400_000
}
