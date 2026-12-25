/**
 * Staff overhaul piece ب (owner 4/12, docs/design-staff-and-permissions.md) — job titles, pure rules.
 * A title sits on a BASE staff role. Its permissions = the base role's (Permissions page + code matrix), changed by its own
 * rows. Order when checking (lib/rbac.ts): person > place > TITLE > role page > code. Only a Super Admin makes titles.
 * Safety: a title can never allow something an ADMIN cannot do (`aboveAdmin`), and risky permissions are flagged (S313).
 */
import { z } from 'zod'

export const BASE_ROLES = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] as const
export type BaseRole = (typeof BASE_ROLES)[number]
export const ACTIONS = ['create', 'read', 'update', 'delete', 'approve', 'export'] as const
export type Act = (typeof ACTIONS)[number]

export const titleSchema = z.object({
  nameEn: z.string().trim().min(2).max(80),
  nameAr: z.string().trim().min(2).max(80),
  baseRole: z.enum(BASE_ROLES),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
})
export const permsSchema = z.object({
  /** the full wanted state for the listed keys: true = allowed, false = refused, null = back to the base role */
  changes: z.array(z.object({ resource: z.string().min(2).max(60), action: z.enum(ACTIONS), allowed: z.boolean().nullable() })).min(1).max(600),
})

/** Money, people and security — giving these is flagged (owner rule: least access a job needs). */
export const RISKY_RESOURCES = new Set([
  'fees', 'fee_collection', 'salaries', 'profit_loss', 'financial_reports', 'expenses', 'refunds', 'payment_voids', 'wallet',
  'treasury', 'cash_count', 'month_close', 'partner_finance', 'finance_settings', 'discount_approvals', 'business_growth',
  'users', 'account_management', 'audit_logs', 'platform_settings', 'data_export', 'data_import', 'students', 'partners',
])
export const isRisky = (resource: string, action: string) => action === 'delete' || action === 'approve' || action === 'export' || (RISKY_RESOURCES.has(resource) && action !== 'read')

export type Can = (role: string, resource: string, action: string) => boolean

/** The state of one permission for a title: its own row, else the base role. */
export function effective(rows: Map<string, boolean>, base: Can, baseRole: string, resource: string, action: string): { allowed: boolean; from: 'TITLE' | 'ROLE' } {
  const k = `${resource}:${action}`
  if (rows.has(k)) return { allowed: rows.get(k)!, from: 'TITLE' }
  return { allowed: base(baseRole, resource, action), from: 'ROLE' }
}

/** A title may not allow what an ADMIN cannot do. */
export const aboveAdmin = (base: Can, resource: string, action: string) => !base('ADMIN', resource, action)

/** Risky permissions the title has ON TOP of its base role (S313 warning). */
export function riskyExtras(rows: Map<string, boolean>, base: Can, baseRole: string): string[] {
  return [...rows.entries()].filter(([k, v]) => {
    if (!v) return false
    const [r, a] = k.split(':')
    return !base(baseRole, r, a) && isRisky(r, a)
  }).map(([k]) => k)
}

/** Owner 4/12: four ready titles. Rows are DIFFERENCES from the base role. */
const MONEY = ['fees', 'fee_collection', 'salaries', 'profit_loss', 'financial_reports', 'expenses', 'refunds', 'payment_voids', 'wallet', 'treasury', 'cash_count', 'month_close', 'partner_finance', 'finance_settings', 'discount_approvals', 'business_growth', 'fee_penalties']
const all = (resources: string[], allowed: boolean) => resources.flatMap((r) => ACTIONS.map((a) => ({ resource: r, action: a as Act, allowed })))
export const READY_TITLES: { key: string; nameEn: string; nameAr: string; baseRole: BaseRole; color: string; description: string; rows: { resource: string; action: Act; allowed: boolean }[] }[] = [
  {
    key: 'RECEPTION', nameEn: 'Receptionist', nameAr: 'موظف استقبال', baseRole: 'SECRETARY', color: '#0EA5E9',
    description: 'الاستقبال: العائلات والتحصيل والحضور والتسجيل. من غير خصومات ولا نقل طلاب ولا دمج ولا رسائل جماعية.',
    rows: [
      { resource: 'discounts', action: 'create', allowed: false }, { resource: 'payment_voids', action: 'create', allowed: false },
      { resource: 'group_transfers', action: 'create', allowed: false }, { resource: 'student_merge', action: 'create', allowed: false },
      { resource: 'student_merge', action: 'read', allowed: false }, { resource: 'bulk_messages', action: 'create', allowed: false },
      { resource: 'recorded_courses', action: 'create', allowed: false }, { resource: 'recorded_courses', action: 'update', allowed: false },
      { resource: 'one_to_one', action: 'create', allowed: false }, { resource: 'one_to_one', action: 'update', allowed: false },
      { resource: 'data_export', action: 'read', allowed: false }, { resource: 'community', action: 'update', allowed: false },
      { resource: 'forms', action: 'update', allowed: false },
    ],
  },
  {
    key: 'CURRICULUM_SUPERVISOR', nameEn: 'Curriculum supervisor', nameAr: 'مشرف منهج', baseRole: 'TEACHER', color: '#8B5CF6',
    description: 'مدرب وكمان بيكتب المنهج ويراجعه ويتابع التعلّم. من غير فلوس.',
    rows: [
      { resource: 'curriculum', action: 'create', allowed: true }, { resource: 'curriculum', action: 'update', allowed: true },
      { resource: 'learning_followup', action: 'read', allowed: true }, { resource: 'lesson_quality', action: 'read', allowed: true }, { resource: 'session_reports', action: 'read', allowed: true },
    ],
  },
  {
    key: 'TRAINEE_INSTRUCTOR', nameEn: 'Trainee instructor', nameAr: 'مدرب متدرّب', baseRole: 'TEACHER', color: '#F59E0B',
    description: 'بيشوف جروباته وياخد الحضور. من غير درجات ولا إعلانات ولا تقارير.',
    rows: [
      { resource: 'results', action: 'create', allowed: false }, { resource: 'results', action: 'update', allowed: false }, { resource: 'results', action: 'delete', allowed: false },
      { resource: 'grading_engine', action: 'create', allowed: false }, { resource: 'announcements', action: 'create', allowed: false },
      { resource: 'community', action: 'create', allowed: false }, { resource: 'community', action: 'update', allowed: false },
      { resource: 'session_reports', action: 'update', allowed: false }, { resource: 'passport', action: 'update', allowed: false },
      { resource: 'lesson_display', action: 'update', allowed: false },
    ],
  },
  {
    key: 'OPERATIONS_MANAGER', nameEn: 'Operations manager', nameAr: 'مدير عمليات', baseRole: 'ADMIN', color: '#10B981',
    description: 'بيدير الفروع والجروبات والطلاب والموظفين — من غير فلوس ولا أرباح ولا مرتبات.',
    rows: all(MONEY, false),
  },
  {
    key: 'INVENTORY_KEEPER', nameEn: 'Inventory keeper', nameAr: 'مسؤول مخزون', baseRole: 'SECRETARY', color: '#64748B',
    description: 'الكيتات والأدوات (المالك 24/12): الأصناف والوحدات والاستلام والتسليم والجرد والصيانة والموافقة على الجرد.',
    rows: [
      { resource: 'inventory', action: 'delete', allowed: true }, { resource: 'inventory', action: 'export', allowed: true },
      { resource: 'inventory', action: 'approve', allowed: true },
    ],
  },
]
/** Titles added after the first seeding: made once each on databases that were already seeded (key → its own flag). */
export const LATER_TITLES: Record<string, string> = { INVENTORY_KEEPER: 'jobTitles.seeded.inventory' }

/** The title shown next to a person: «موظف استقبال» (or the role when none). */
export function titleLabel(t: { nameEn: string; nameAr: string } | null | undefined, lang: 'en' | 'ar'): string | null {
  return t ? (lang === 'ar' ? t.nameAr : t.nameEn) : null
}
