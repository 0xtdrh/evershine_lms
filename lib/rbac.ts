/**
 * Role-Based Access Control (RBAC) Matrix
 *
 * WHY data-driven RBAC (not if/else chains): A matrix keeps permissions
 * auditable in one place. Adding a new role or resource only requires
 * updating this file, not hunting through 20 route handlers.
 *
 * TRADEOFF: This is a coarse-grained RBAC. Row-level security (e.g., a
 * teacher may only read their own assigned classes) is enforced in the
 * service layer, not here.
 */

import type { Role } from '@prisma/client'

// WHY export/approve added: originally only create/read/update/delete existed.
// 'export' gates bulk data exports (reports, spreadsheets); 'approve' gates
// workflow approval steps (e.g. admissions approval, leave approval).
export type Action = 'create' | 'read' | 'update' | 'delete' | 'export' | 'approve'
export type AcademicResource =
  | 'students'
  | 'teachers'
  | 'batches'
  | 'campuses'
  | 'classes'
  | 'houses'
  | 'fees'
  | 'attendance'
  | 'documents'
  | 'users'
  | 'audit_logs'
  | 'dashboard'
  | 'results'
  | 'exams'
  | 'announcements'
  | 'calendar'
  | 'academic_years'
  | 'shifts'
  | 'class_sections'
  | 'subject_offerings'
  | 'subject_enrollments'
  | 'timetable_engine'
  | 'grading_engine'
  | 'promotions'
  | 'fee_penalties'
  | 'teacher_penalties'
  | 'expenses'
  // WHY: Leads/Admissions was previously gated by a hardcoded role check in
  // app/api/admissions/**; it is now a first-class RBAC resource so it can be
  // managed from the Permissions page without touching code.
  | 'admissions'
  | 'teacher_absences'
  // Finance (phase 2): defaults copy the role lists that were hardcoded in the
  // accountant/salary routes, so nobody's access changed when they were added.
  | 'fee_collection'
  | 'salaries'
  | 'profit_loss'
  | 'financial_reports'
  // Phase 2b (same rule: defaults = the old hardcoded role lists)
  | 'attendance_import'
  | 'student_transfers'
  | 'leaves'
  | 'policies'
  | 'staff_applications'
  | 'account_management'
  | 'waiting_list'
  // Finance settings + discounts (2026-10-02, docs/design-discounts.md)
  | 'finance_settings'
  | 'discount_types'
  | 'discounts'
  | 'discount_approvals'
  // Refunds + student wallet (create = request, approve = approve)
  | 'refunds'
  // Move a student to another group (docs/design-student-transfer.md)
  | 'group_transfers'
  // Owner 15/12: add a student to a group / bring one back (the secretary has it; editing groups stays class_sections)
  | 'group_students'
  | 'student_requests'
  // X01 (owner 29/11): merge two records of one child (create = ask, approve = merge)
  | 'student_merge'
  // RL06 + NG25 (owner 15/12): papers in a student's file (signed contract, issued documents) + «show to the parent»
  | 'student_papers'
  | 'forms'
  | 'message_templates'
  | 'spotlight'
  | 'crm'
  | 'events'
  | 'tests'
  // S142 support: the help page (questions and answers) — create / update / delete answers
  | 'help_center'
  // S144: the safe community — read = see it; update = review what students write; create = challenges; approve = settings + any report
  | 'community'
  // S141: tasks & projects — create = give tasks to others + make projects; read = see the team's tasks; update = change anyone's
  | 'work_tasks'
  | 'learning_followup'
  | 'lesson_quality'
  | 'gamification'
  | 'nova_daily'
  | 'education_stats'
  | 'team_rankings'
  | 'certificates'
  | 'bulk_messages'
  | 'guarantee'
  // S1287 (owner 18/12): smart trial lessons (desk books, instructor answers 3 questions, family report)
  | 'trial_lessons'
  // S547: the incident log — create = report; read = every report of my places (else only my own); update = follow up + close
  | 'incidents'
  // S102 (owner 29/11): change how lessons are shown for a group (instructor; lockable per person / per group)
  | 'lesson_display'
  // Phase A (docs/design-phase-a.md)
  | 'contact_logs'
  | 'group_capacity'
  | 'renewals'
  | 'one_to_one'
  | 'recorded_courses'
  | 'family_accounts'
  | 'family_packages'
  | 'makeup_sessions'
  | 'group_entry'
  | 'group_start'
  | 'group_gathering'
  | 'video_protection'
  | 'holidays'
  // 1-ج temporary times for a period (Ramadan)
  | 'schedule_periods'
  // Phase B: wallet (create = top up, approve = approve proof top-ups and withdrawals)
  | 'wallet'
  // Phase C (docs/design-phase-c.md)
  | 'absence_excuses'
  | 'ratings'
  | 'birthdays'
  | 'notification_settings'
  // Phase D (docs/design-phase-d.md): complaints = handle (update) the complaints queue; referrals = report + settings
  | 'complaints'
  | 'referrals'
  // Foundations + LMS (docs/plan-learning-platform.md): platform settings (modules, language), agreements, curriculum
  | 'platform_settings'
  | 'agreements'
  | 'curriculum'
  // R1: session reports (read; update = instructor extras + send; approve = settings)
  | 'session_reports'
  // P1: passport (read; update = give stamps, print, event scan; approve = stamps library + settings)
  | 'passport'
  // M1: partners (schools, nurseries, …), their places, contracts and per-place / per-person permissions
  | 'partners'
  // Partners part 1-B: partner statements (read / create = make & edit drafts / approve = freeze / export)
  | 'partner_finance'
  // Phase 6: Excel / PDF export (read) and Excel import (create) — on top of each table's own permission
  | 'data_export'
  | 'data_import'
  // FIN-1: money accounts — read balances / movements, create transfers + cash counts, approve them, update = manage accounts + routes
  | 'treasury'
  // J01 (owner 14/11): the daily cash count alone — a secretary counts her branch box without seeing balances / movements
  | 'cash_count'
  // a03: month close — read = see closed months + the monthly report, create = close a month, approve = reopen (Super Admin)
  | 'month_close'
  | 'payment_voids'
  | 'business_growth'
  | 'website'
  | 'inventory'

type Resource = AcademicResource

type PermissionMap = Record<Role, Record<Resource, Action[]>>

const ROLE_ALIASES: Record<string, Role> = {
  SUPERADMIN: 'SUPER_ADMIN',
  SUPER_ADMIN: 'SUPER_ADMIN',
  SUPER_ADMINISTRATOR: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  ADMINISTRATOR: 'ADMIN',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
  GUARDIAN: 'GUARDIAN',
  ACCOUNTANT: 'ACCOUNTANT',
  ACCOUNT_MANAGER: 'ACCOUNTANT',
  SECRETARY: 'SECRETARY',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  MARKETING: 'MARKETING',
  PARTNER: 'PARTNER',
}

/**
 * Converts display/session role labels into the canonical Prisma Role enum.
 *
 * WHY: Some deployed sessions and impersonation flows can expose display labels
 * such as "Super Admin" while API authorization expects enum values like
 * "SUPER_ADMIN". Normalizing at the RBAC boundary prevents false 403s without
 * granting access to unknown roles.
 */
export function normalizeRole(role: Role | string | null | undefined): Role | null {
  if (!role) return null

  const key = String(role)
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()

  return ROLE_ALIASES[key] ?? null
}

// WHY typed as const: Ensures exhaustive coverage — TypeScript will error
// if a new Role or Resource is added without updating this matrix.
// SECURITY (2026-09-29): STUDENT / PARENT / GUARDIAN get NO staff-level reads.
// They used to have read on students, groups, attendance, fees, results...,
// which let a logged-in parent export every student or read teacher pay
// through general staff endpoints. Portal pages use their own endpoints
// (guardian-portal, guardian, student-portal, student) that check ownership,
// plus /api/fees and /api/fees/[id] which filter to the user's own children.
// Do not grant staff resources to these roles on the Permissions page.
const PERMISSIONS: PermissionMap = {
  SUPER_ADMIN: {
    students: ['create', 'read', 'update', 'delete'],
    teachers: ['create', 'read', 'update', 'delete'],
    batches: ['create', 'read', 'update', 'delete'],
    campuses: ['create', 'read', 'update', 'delete'],
    classes: ['create', 'read', 'update', 'delete'],
    houses: ['create', 'read', 'update', 'delete'],
    fees: ['create', 'read', 'update', 'delete'],
    attendance: ['create', 'read', 'update', 'delete'],
    documents: ['create', 'read', 'update', 'delete'],
    users: ['create', 'read', 'update', 'delete'],
    audit_logs: ['read'],
    dashboard: ['read'],
    results: ['create', 'read', 'update', 'delete'],
    exams: ['create', 'read', 'update', 'delete'],
    announcements: ['create', 'read', 'update', 'delete', 'approve'],
    calendar: ['create', 'read', 'update', 'delete'],
    academic_years: ['create', 'read', 'update', 'delete'],
    shifts: ['create', 'read', 'update', 'delete'],
    class_sections: ['create', 'read', 'update', 'delete'],
    subject_offerings: ['create', 'read', 'update', 'delete'],
    subject_enrollments: ['create', 'read', 'update', 'delete'],
    timetable_engine: ['create', 'read', 'update', 'delete'],
    grading_engine: ['create', 'read', 'update', 'delete'],
    promotions: ['create', 'read', 'update', 'delete'],
    fee_penalties: ['create', 'read', 'update', 'delete'],
    teacher_penalties: ['create', 'read', 'update', 'delete'],
    expenses: ['create', 'read', 'update', 'delete', 'export', 'approve'],
    admissions: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    teacher_absences: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    fee_collection: ['create', 'read', 'update', 'delete', 'export'],
    salaries: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    profit_loss: ['create', 'read', 'update', 'delete'],
    financial_reports: ['read', 'export'],
    attendance_import: ['create', 'read'],
    student_transfers: ['update'],
    leaves: ['read', 'approve'],
    policies: ['create', 'read', 'update'],
    staff_applications: ['read', 'approve', 'export'],
    account_management: ['update'],
    waiting_list: ['create', 'read', 'update', 'delete'],
    finance_settings: ['read', 'update'],
    discount_types: ['create', 'read', 'update', 'delete'],
    discounts: ['create', 'read', 'update', 'delete'],
    discount_approvals: ['read', 'approve'],
    refunds: ['create', 'read', 'approve'],
    payment_voids: ['create', 'read', 'approve'],
    business_growth: ['read', 'update', 'export'],
    website: ['read', 'update'],
    inventory: ['create', 'read', 'update', 'delete', 'export', 'approve'],
    group_transfers: ['create', 'read'],
    group_students: ['create'],
    student_requests: ['create', 'read', 'update', 'approve'],
    student_merge: ['create', 'read', 'approve'],
    student_papers: ['create', 'read', 'update', 'delete'],
    forms: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    message_templates: ['create', 'read', 'update', 'delete'],
    spotlight: ['create', 'read', 'update', 'delete'],
    crm: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    events: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    tests: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    help_center: ['create', 'read', 'update', 'delete'],
    community: ['create', 'read', 'update', 'delete', 'approve'],
    work_tasks: ['create', 'read', 'update'],
    learning_followup: ['read', 'update', 'approve', 'export'],
    lesson_quality: ['read', 'update', 'approve'],
    gamification: ['read', 'create', 'update', 'approve', 'export'],
    nova_daily: ['read', 'create', 'update', 'approve', 'export'],
    education_stats: ['read', 'update', 'export', 'approve'],
    team_rankings: ['read', 'export'],
    certificates: ['create', 'read', 'update', 'approve', 'export'],
    bulk_messages: ['create', 'read'],
    guarantee: ['read', 'update', 'approve', 'export'],
    trial_lessons: ['create', 'read', 'update', 'delete', 'export'],
    incidents: ['create', 'read', 'update', 'export'],
    lesson_display: ['read', 'update'],
    contact_logs: ['create', 'read', 'update'],
    group_capacity: ['approve'],
    renewals: ['read', 'update'],
    one_to_one: ['create', 'read', 'update', 'delete'],
    recorded_courses: ['create', 'read', 'update', 'delete'],
    family_accounts: ['create', 'read', 'update', 'delete'],
    family_packages: ['create', 'read', 'update', 'delete', 'approve'],
    makeup_sessions: ['create', 'read', 'update', 'approve'],
    group_entry: ['read', 'approve'],
    group_start: ['read', 'update', 'approve', 'delete'],
    group_gathering: ['read', 'update'],
    video_protection: ['read', 'update'],
    holidays: ['create', 'read', 'delete'],
    schedule_periods: ['create', 'read', 'update', 'delete'],
    wallet: ['create', 'read', 'approve'],
    absence_excuses: ['create', 'read', 'update', 'approve'],
    ratings: ['read', 'update'],
    birthdays: ['read'],
    notification_settings: ['read', 'update'],
    complaints: ['create', 'read', 'update', 'export'],
    referrals: ['create', 'read', 'update'],
    platform_settings: ['read', 'update'],
    agreements: ['create', 'read', 'update'],
    curriculum: ['create', 'read', 'update', 'delete', 'approve'],
    session_reports: ['read', 'update', 'approve'],
    passport: ['read', 'update', 'approve'],
    partners: ['create', 'read', 'update', 'delete'],
    partner_finance: ['read', 'create', 'update', 'approve', 'export'],
    data_export: ['read'],
    data_import: ['create'],
    treasury: ['read', 'create', 'update', 'approve', 'export'],
    cash_count: ['read', 'create'],
    month_close: ['read', 'create', 'approve', 'export'],
  },
  ADMIN: {
    students: ['create', 'read', 'update', 'delete'],
    teachers: ['create', 'read', 'update', 'delete'],
    batches: ['create', 'read', 'update', 'delete'],
    campuses: ['read', 'update'],
    classes: ['create', 'read', 'update', 'delete'],
    houses: ['read', 'update', 'delete'],
    fees: ['create', 'read', 'update', 'delete'],
    attendance: ['create', 'read', 'update', 'delete'],
    documents: ['create', 'read', 'update', 'delete'],
    users: ['read'],
    audit_logs: ['read'],
    dashboard: ['read'],
    results: ['create', 'read', 'update', 'delete'],
    exams: ['create', 'read', 'update', 'delete'],
    announcements: ['create', 'read', 'update', 'delete', 'approve'],
    calendar: ['create', 'read', 'update', 'delete'],
    academic_years: ['create', 'read', 'update'],
    shifts: ['read', 'update'],
    class_sections: ['create', 'read', 'update', 'delete'],
    subject_offerings: ['create', 'read', 'update', 'delete'],
    subject_enrollments: ['create', 'read', 'update', 'delete'],
    timetable_engine: ['create', 'read', 'update', 'delete'],
    grading_engine: ['create', 'read', 'update', 'delete'],
    promotions: ['create', 'read', 'update', 'delete'],
    fee_penalties: ['create', 'read', 'update', 'delete'],
    teacher_penalties: ['create', 'read', 'update'],
    expenses: ['create', 'read', 'update', 'delete', 'export', 'approve'],
    admissions: ['create', 'read', 'update', 'approve', 'export'],
    teacher_absences: ['create', 'read', 'update', 'approve', 'export'],
    fee_collection: ['create', 'read', 'update', 'delete', 'export'],
    salaries: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    profit_loss: ['create', 'read', 'update', 'delete'],
    financial_reports: ['read', 'export'],
    attendance_import: ['create', 'read'],
    student_transfers: ['update'],
    leaves: ['read', 'approve'],
    policies: ['create', 'read', 'update'],
    staff_applications: ['read'],
    account_management: ['update'],
    waiting_list: ['create', 'read', 'update', 'delete'],
    finance_settings: ['read', 'update'],
    discount_types: ['create', 'read', 'update', 'delete'],
    discounts: ['create', 'read', 'update', 'delete'],
    discount_approvals: ['read', 'approve'],
    refunds: ['create', 'read', 'approve'],
    payment_voids: ['create', 'read', 'approve'],
    business_growth: ['read', 'update', 'export'],
    website: ['read', 'update'],
    inventory: ['create', 'read', 'update', 'delete', 'export', 'approve'],
    group_transfers: ['create', 'read'],
    group_students: ['create'],
    student_requests: ['create', 'read', 'update', 'approve'],
    student_merge: ['create', 'read', 'approve'],
    student_papers: ['create', 'read', 'update', 'delete'],
    forms: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    message_templates: ['create', 'read', 'update', 'delete'],
    spotlight: ['create', 'read', 'update', 'delete'],
    crm: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    events: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    tests: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    help_center: ['create', 'read', 'update', 'delete'],
    community: ['create', 'read', 'update', 'delete', 'approve'],
    work_tasks: ['create', 'read', 'update'],
    learning_followup: ['read', 'update', 'approve', 'export'],
    lesson_quality: ['read', 'update', 'approve'],
    gamification: ['read', 'create', 'update', 'approve', 'export'],
    nova_daily: ['read', 'create', 'update', 'approve', 'export'],
    education_stats: ['read', 'update', 'export', 'approve'],
    team_rankings: ['read', 'export'],
    certificates: ['create', 'read', 'update', 'approve', 'export'],
    bulk_messages: ['create', 'read'],
    guarantee: ['read', 'update', 'approve', 'export'],
    trial_lessons: ['create', 'read', 'update', 'delete', 'export'],
    incidents: ['create', 'read', 'update', 'export'],
    lesson_display: ['read', 'update'],
    contact_logs: ['create', 'read', 'update'],
    group_capacity: ['approve'],
    renewals: ['read', 'update'],
    one_to_one: ['create', 'read', 'update', 'delete'],
    recorded_courses: ['create', 'read', 'update', 'delete'],
    family_accounts: ['create', 'read', 'update', 'delete'],
    family_packages: ['create', 'read', 'update', 'delete', 'approve'],
    makeup_sessions: ['create', 'read', 'update', 'approve'],
    group_entry: ['read', 'approve'],
    group_start: ['read', 'update', 'approve', 'delete'],
    group_gathering: ['read', 'update'],
    video_protection: ['read', 'update'],
    holidays: ['create', 'read', 'delete'],
    schedule_periods: ['create', 'read', 'update', 'delete'],
    wallet: ['create', 'read', 'approve'],
    absence_excuses: ['create', 'read', 'update', 'approve'],
    ratings: ['read', 'update'],
    birthdays: ['read'],
    notification_settings: ['read', 'update'],
    complaints: ['create', 'read', 'update', 'export'],
    referrals: ['create', 'read', 'update'],
    platform_settings: ['read', 'update'],
    agreements: ['create', 'read', 'update'],
    curriculum: ['create', 'read', 'update', 'delete', 'approve'],
    session_reports: ['read', 'update', 'approve'],
    passport: ['read', 'update', 'approve'],
    partners: ['create', 'read', 'update', 'delete'],
    partner_finance: ['read', 'create', 'update', 'approve', 'export'],
    data_export: ['read'],
    data_import: ['create'],
    treasury: ['read', 'create', 'update', 'approve', 'export'],
    cash_count: ['read', 'create'],
    month_close: ['read', 'create', 'export'],
  },
  TEACHER: {
    students: ['read'],
    teachers: ['read'],
    batches: ['read'],
    campuses: ['read'],
    classes: ['read'],
    houses: ['read'],
    fees: [], // 2026-10-24 owner: instructors never see invoices or money
    // WHY: Teachers can create and read attendance for their assigned classes
    attendance: ['create', 'read'],
    documents: ['read'],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: ['create', 'read', 'update', 'delete'],
    exams: ['read'],
    announcements: ['create', 'read'],
    calendar: ['read'],
    academic_years: ['read'],
    shifts: ['read'],
    class_sections: ['read'],
    subject_offerings: ['read'],
    subject_enrollments: ['read'],
    timetable_engine: ['read'],
    grading_engine: ['create', 'read'],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: ['read'],
    expenses: [],
    admissions: [],
    teacher_absences: ['create', 'read'],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: ['read'],
    student_transfers: [],
    leaves: ['create'],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: [],
    inventory: ['read'],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: ['read', 'update'],
    tests: ['read'],
    help_center: [],
    community: ['create', 'read', 'update'],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: ['read', 'create'],
    nova_daily: ['read', 'create'],
    education_stats: ['read'],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: ['read'],
    incidents: ['create'],
    lesson_display: ['read', 'update'],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: [],
    family_packages: [],
    makeup_sessions: ['read'],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: ['read'],
    ratings: [],
    birthdays: ['read'],
    notification_settings: [],
    complaints: [],
    referrals: [],
    platform_settings: [],
    agreements: [],
    curriculum: ['read'],
    session_reports: ['read', 'update'],
    passport: ['read', 'update'],
    partners: [],
    partner_finance: [],
    data_export: [],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
  STUDENT: {
    students: [],
    teachers: [],
    batches: [],
    campuses: ['read'],
    classes: [],
    houses: [],
    fees: [],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: [],
    exams: ['read'],
    announcements: ['read'],
    calendar: ['read'],
    academic_years: [],
    shifts: [],
    class_sections: [],
    subject_offerings: [],
    subject_enrollments: [],
    timetable_engine: [],
    grading_engine: [],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: [],
    expenses: [],
    admissions: [],
    teacher_absences: [],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: ['create'],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: [],
    inventory: [],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: [],
    tests: [],
    help_center: [],
    community: [],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: [],
    incidents: [],
    lesson_display: [],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: [],
    family_packages: [],
    makeup_sessions: [],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: [],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: [],
    data_export: [],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
  PARENT: {
    students: [],
    teachers: [],
    batches: [],
    campuses: ['read'],
    classes: [],
    houses: [],
    fees: [],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: [],
    exams: [],
    announcements: ['read'],
    calendar: ['read'],
    academic_years: [],
    shifts: [],
    class_sections: [],
    subject_offerings: [],
    subject_enrollments: [],
    timetable_engine: [],
    grading_engine: [],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: [],
    expenses: [],
    admissions: [],
    teacher_absences: [],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: [],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: [],
    inventory: [],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: [],
    tests: [],
    help_center: [],
    community: [],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: [],
    incidents: [],
    lesson_display: [],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: [],
    family_packages: [],
    makeup_sessions: [],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: [],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: [],
    data_export: [],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
  ACCOUNTANT: {
    students: ['read'],
    teachers: [],
    batches: [],
    campuses: ['read'],
    // Allow accountants to read class records so finance workflows can
    // filter by class/section when issuing invoices or exporting reports.
    classes: ['read'],
    houses: [],
    fees: ['create', 'read', 'update'],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [], // 2026-10-24 owner: the accountant does not see the change log (Permissions page can open it)
    dashboard: ['read'],
    results: [],
    exams: [],
    announcements: ['read'],
    calendar: ['read'],
    academic_years: ['read'],
    shifts: ['read'],
    class_sections: ['read'],
    subject_offerings: ['read'],
    subject_enrollments: ['read'],
    timetable_engine: ['read'],
    grading_engine: ['read'],
    promotions: [],
    fee_penalties: ['create', 'read', 'update'],
    teacher_penalties: [],
    expenses: ['create', 'read', 'update', 'delete', 'export'],
    admissions: ['read', 'export'],
    teacher_absences: ['read'],
    fee_collection: ['create', 'read', 'update', 'delete', 'export'],
    salaries: ['create', 'read', 'update', 'delete'],
    profit_loss: ['create', 'read', 'update', 'delete'],
    financial_reports: ['read', 'export'],
    attendance_import: [],
    student_transfers: [],
    leaves: ['create'],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: ['read'],
    discount_types: ['read'],
    discounts: ['create', 'read'],
    discount_approvals: [],
    refunds: ['create', 'read'],
    payment_voids: ['create', 'read'],
    business_growth: [],
    website: [],
    inventory: ['read', 'export'],
    group_transfers: ['read'],
    group_students: [],
    student_requests: ['read'],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: ['read', 'export'],
    tests: [],
    help_center: [],
    community: [],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: ['read'],
    trial_lessons: [],
    incidents: [],
    lesson_display: [],
    contact_logs: ['create', 'read'],
    group_capacity: [],
    renewals: ['read'],
    one_to_one: ['read'],
    recorded_courses: ['read'],
    family_accounts: ['read'],
    family_packages: ['read'],
    makeup_sessions: ['read'],
    group_entry: ['read'],
    group_start: ['read'],
    group_gathering: [],
    video_protection: [],
    holidays: ['read'],
    schedule_periods: [],
    wallet: ['create', 'read', 'approve'],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: ['read'],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: ['read', 'create', 'update', 'export'],
    data_export: ['read'],
    data_import: [],
    treasury: ['read', 'create', 'approve', 'export'],
    cash_count: ['read', 'create'],
    month_close: ['read', 'create', 'export'],
  },
  GUARDIAN: {
    students: [],
    teachers: [],
    batches: [],
    campuses: ['read'],
    classes: [],
    houses: [],
    fees: [],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: [],
    exams: [],
    announcements: ['read'],
    calendar: ['read'],
    academic_years: [],
    shifts: [],
    class_sections: [],
    subject_offerings: [],
    subject_enrollments: [],
    timetable_engine: [],
    grading_engine: [],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: [],
    expenses: [],
    admissions: [],
    teacher_absences: [],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: [],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: [],
    inventory: [],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: [],
    tests: [],
    help_center: [],
    community: [],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: [],
    incidents: [],
    lesson_display: [],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: [],
    family_packages: [],
    makeup_sessions: [],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: [],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: [],
    data_export: [],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
  // ── SECRETARY ────────────────────────────────────────────────────────────
  // Front-desk operations for a single campus: student registration/edits,
  // attendance, and recording fee payments. No financial reporting, no
  // administrative/user-management access.
  SECRETARY: {
    students: ['create', 'read', 'update'],
    teachers: ['read'],
    batches: ['read'],
    campuses: ['read'],
    classes: ['read'],
    houses: ['read'],
    fees: ['create', 'read'],
    attendance: ['create', 'read', 'update'],
    documents: ['create', 'read'],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: ['read'],
    exams: ['read'],
    announcements: ['create', 'read'],
    calendar: ['create', 'read', 'update'],
    academic_years: ['read'],
    shifts: ['read'],
    class_sections: ['read'],
    subject_offerings: ['read'],
    subject_enrollments: ['read'],
    timetable_engine: ['read'],
    grading_engine: [],
    promotions: [],
    fee_penalties: ['read'],
    teacher_penalties: [],
    expenses: [],
    admissions: ['create', 'read', 'update', 'approve'], // owner 12/12 (S888): the desk approves in its own places (approve route checks allowsCampus)
    teacher_absences: ['create', 'read', 'approve'],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: ['create'], // S2673: own leave requests
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: ['create', 'read', 'update', 'delete'],
    finance_settings: [],
    discount_types: ['read'],
    discounts: ['create', 'read'],
    discount_approvals: [],
    refunds: ['read'],
    payment_voids: ['create', 'read'],
    business_growth: [],
    website: [],
    inventory: ['read', 'create', 'update'],
    group_transfers: ['create', 'read'],
    group_students: ['create'],
    student_requests: ['create', 'read', 'update'],
    student_merge: ['create', 'read'],
    student_papers: ['create', 'read', 'update'],
    forms: ['read', 'update'],
    message_templates: ['read'],
    spotlight: ['read'],
    crm: ['create', 'read', 'update'],
    events: ['create', 'read', 'update'],
    tests: ['read'],
    help_center: ['read'],
    community: ['read', 'update'], // owner 2/12: the secretary reviews too (later a dedicated person via the Permissions page)
    work_tasks: [],
    learning_followup: ['read'],
    lesson_quality: [],
    gamification: ['read'],
    nova_daily: ['read'],
    education_stats: [],
    team_rankings: [],
    certificates: ['read'],
    bulk_messages: ['create', 'read'],
    guarantee: ['read'],
    trial_lessons: ['create', 'read', 'update'],
    incidents: ['create'],
    lesson_display: [],
    contact_logs: ['create', 'read', 'update'],
    group_capacity: [],
    renewals: ['read', 'update'],
    one_to_one: ['create', 'read', 'update'],
    recorded_courses: ['create', 'read', 'update'],
    family_accounts: ['create', 'read', 'update'],
    family_packages: ['read', 'update'],
    makeup_sessions: ['create', 'read', 'update'],
    group_entry: ['read'],
    group_start: ['read'],
    group_gathering: ['read', 'update'],
    video_protection: [],
    holidays: ['read'],
    schedule_periods: ['read'],
    wallet: ['create', 'read'],
    absence_excuses: ['create', 'read', 'approve'],
    ratings: [],
    birthdays: ['read'],
    notification_settings: [],
    complaints: ['create', 'read', 'update'],
    referrals: ['create', 'read'],
    platform_settings: [],
    agreements: ['read'],
    curriculum: [],
    session_reports: ['read'],
    passport: ['read', 'update'],
    partners: [],
    partner_finance: [],
    data_export: ['read'],
    data_import: [],
    treasury: [], // J01: no balances / movements / transfers
    cash_count: ['read', 'create'],
    month_close: [],
  },
  // ── BRANCH_MANAGER ───────────────────────────────────────────────────────
  // ADMIN-equivalent resource permissions, but data is scoped to the
  // manager's own campus via session.user.campusId in the API layer (see
  // the campus-scoping checks in app/api/**). Explicitly denied: managing
  // user accounts/roles and editing campus records (read-only on campuses).
  BRANCH_MANAGER: {
    students: ['create', 'read', 'update', 'delete'],
    teachers: ['create', 'read', 'update', 'delete'],
    batches: ['create', 'read', 'update', 'delete'],
    campuses: ['read'],
    classes: ['create', 'read', 'update', 'delete'],
    houses: ['read', 'update', 'delete'],
    fees: ['create', 'read', 'update', 'delete'],
    attendance: ['create', 'read', 'update', 'delete'],
    documents: ['create', 'read', 'update', 'delete'],
    users: ['read'],
    audit_logs: ['read'],
    dashboard: ['read'],
    results: ['create', 'read', 'update', 'delete'],
    exams: ['create', 'read', 'update', 'delete'],
    announcements: ['create', 'read', 'update', 'delete', 'approve'],
    calendar: ['create', 'read', 'update', 'delete'],
    academic_years: ['read'],
    shifts: ['read', 'update'],
    class_sections: ['create', 'read', 'update', 'delete'],
    subject_offerings: ['create', 'read', 'update', 'delete'],
    subject_enrollments: ['create', 'read', 'update', 'delete'],
    timetable_engine: ['create', 'read', 'update', 'delete'],
    grading_engine: ['create', 'read', 'update', 'delete'],
    promotions: ['create', 'read', 'update', 'delete'],
    fee_penalties: ['create', 'read', 'update', 'delete'],
    teacher_penalties: ['create', 'read', 'update'],
    expenses: [],
    admissions: ['create', 'read', 'update', 'delete', 'approve', 'export'],
    teacher_absences: ['create', 'read', 'update', 'approve', 'export'],
    fee_collection: [],
    salaries: [],
    profit_loss: [], // owner 8/12: shows salaries + profit — given from the Permissions page when wanted
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: ['create'], // S2673: own leave requests
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: ['create', 'read', 'update', 'delete'],
    finance_settings: ['read'],
    discount_types: ['read'],
    discounts: ['create', 'read', 'update'],
    discount_approvals: ['read', 'approve'],
    refunds: ['create', 'read', 'approve'],
    payment_voids: ['create', 'read', 'approve'],
    business_growth: ['read', 'export'],
    website: [],
    inventory: ['read', 'create', 'update', 'export', 'approve'],
    group_transfers: ['create', 'read'],
    group_students: ['create'],
    student_requests: ['create', 'read', 'update', 'approve'],
    student_merge: ['create', 'read', 'approve'],
    student_papers: ['create', 'read', 'update', 'delete'],
    forms: ['create', 'read', 'update', 'approve', 'export'],
    message_templates: ['read'],
    spotlight: ['create', 'read', 'update'],
    crm: ['create', 'read', 'update', 'approve', 'export'],
    events: ['create', 'read', 'update', 'approve', 'export'],
    tests: ['read'],
    help_center: ['create', 'read', 'update'],
    community: ['create', 'read', 'update'],
    work_tasks: ['create', 'read', 'update'],
    learning_followup: ['read', 'approve'],
    lesson_quality: ['read', 'approve'],
    gamification: ['read', 'create', 'approve'],
    nova_daily: ['read'],
    education_stats: ['read', 'export', 'approve'],
    team_rankings: [],
    certificates: ['create', 'read', 'update', 'approve', 'export'],
    bulk_messages: ['create', 'read'],
    guarantee: ['read', 'approve'],
    trial_lessons: ['create', 'read', 'update', 'export'],
    incidents: ['create', 'read', 'update', 'export'],
    lesson_display: ['read', 'update'],
    contact_logs: ['create', 'read', 'update'],
    group_capacity: ['approve'],
    renewals: ['read', 'update'],
    one_to_one: ['create', 'read', 'update'],
    recorded_courses: ['create', 'read', 'update'],
    family_accounts: ['create', 'read', 'update'],
    family_packages: ['read', 'update'],
    makeup_sessions: ['create', 'read', 'update', 'approve'],
    group_entry: ['read', 'approve'],
    group_start: ['read', 'update', 'delete'],
    group_gathering: ['read', 'update'],
    video_protection: [],
    holidays: ['create', 'read', 'delete'],
    schedule_periods: ['read'],
    wallet: ['create', 'read', 'approve'],
    absence_excuses: ['create', 'read', 'update', 'approve'],
    ratings: ['read'],
    birthdays: ['read'],
    notification_settings: [],
    complaints: ['create', 'read', 'update', 'export'],
    referrals: ['create', 'read', 'update'],
    platform_settings: [],
    agreements: ['read'],
    curriculum: ['read'],
    session_reports: ['read', 'update'],
    passport: ['read', 'update'],
    partners: [],
    partner_finance: [],
    data_export: ['read'],
    data_import: ['create'],
    treasury: ['read', 'create', 'approve', 'export'],
    cash_count: ['read', 'create'],
    month_close: ['read', 'export'],
  },
  // ── MARKETING ────────────────────────────────────────────────────────────
  // Leads/Admissions only. No visibility into enrolled students, finance,
  // or any administrative resource.
  MARKETING: {
    students: [],
    teachers: [],
    batches: [],
    campuses: ['read'],
    classes: [],
    houses: [],
    fees: [],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [],
    dashboard: ['read'],
    results: [],
    exams: [],
    announcements: ['create', 'read'],
    calendar: ['read'],
    academic_years: [],
    shifts: [],
    class_sections: [],
    subject_offerings: [],
    subject_enrollments: [],
    timetable_engine: [],
    grading_engine: [],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: [],
    expenses: [],
    admissions: ['create', 'read', 'update', 'export'],
    teacher_absences: [],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: ['create'], // S2673: own leave requests
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: ['read', 'update'],
    inventory: [],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: ['create', 'read', 'update', 'export'],
    message_templates: ['create', 'read', 'update'],
    spotlight: ['create', 'read', 'update'],
    crm: ['create', 'read', 'update', 'export'],
    events: ['create', 'read', 'update', 'export'],
    tests: ['create', 'read', 'update'],
    help_center: [],
    community: ['read'],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: ['create', 'read'],
    incidents: [],
    lesson_display: [],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: ['create', 'read'],
    family_packages: ['read'],
    makeup_sessions: [],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: ['read'],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: [],
    data_export: ['read'],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
  // ── PARTNER (partners B1, 2026-12-11) ─────────────────────────────────────
  // A person of a partner body. NO staff permission at all: the portal has its own APIs (/api/partner-portal/*)
  // that check the partner, and the middleware lets this role open nothing else.
  PARTNER: {
    students: [],
    teachers: [],
    batches: [],
    campuses: [],
    classes: [],
    houses: [],
    fees: [],
    attendance: [],
    documents: [],
    users: [],
    audit_logs: [],
    dashboard: [],
    results: [],
    exams: [],
    announcements: [],
    calendar: [],
    academic_years: [],
    shifts: [],
    class_sections: [],
    subject_offerings: [],
    subject_enrollments: [],
    timetable_engine: [],
    grading_engine: [],
    promotions: [],
    fee_penalties: [],
    teacher_penalties: [],
    expenses: [],
    admissions: [],
    teacher_absences: [],
    fee_collection: [],
    salaries: [],
    profit_loss: [],
    financial_reports: [],
    attendance_import: [],
    student_transfers: [],
    leaves: [],
    policies: [],
    staff_applications: [],
    account_management: [],
    waiting_list: [],
    finance_settings: [],
    discount_types: [],
    discounts: [],
    discount_approvals: [],
    refunds: [],
    payment_voids: [],
    business_growth: [],
    website: [],
    inventory: [],
    group_transfers: [],
    group_students: [],
    student_requests: [],
    student_merge: [],
    student_papers: [],
    forms: [],
    message_templates: [],
    spotlight: [],
    crm: [],
    events: [],
    tests: [],
    help_center: [],
    community: [],
    work_tasks: [],
    learning_followup: [],
    lesson_quality: [],
    gamification: [],
    nova_daily: [],
    education_stats: [],
    team_rankings: [],
    certificates: [],
    bulk_messages: [],
    guarantee: [],
    trial_lessons: [],
    incidents: [],
    lesson_display: [],
    contact_logs: [],
    group_capacity: [],
    renewals: [],
    one_to_one: [],
    recorded_courses: [],
    family_accounts: [],
    family_packages: [],
    makeup_sessions: [],
    group_entry: [],
    group_start: [],
    group_gathering: [],
    video_protection: [],
    holidays: [],
    schedule_periods: [],
    wallet: [],
    absence_excuses: [],
    ratings: [],
    birthdays: [],
    notification_settings: [],
    complaints: [],
    referrals: [],
    platform_settings: [],
    agreements: [],
    curriculum: [],
    session_reports: [],
    passport: [],
    partners: [],
    partner_finance: [],
    data_export: [],
    data_import: [],
    treasury: [],
    cash_count: [],
    month_close: [],
  },
}

/**
 * Check if a role has permission to perform an action on a resource.
 * @param role - The user's role from the session
 * @param resource - The resource being accessed
 * @param action - The action being attempted
 * @returns true if permitted, false otherwise
 */
export function checkPermission(role: Role | string | null | undefined, resource: Resource, action: Action): boolean {
  const normalizedRole = normalizeRole(role)
  if (!normalizedRole) return false

  // M1: one person's own setting, then their place's setting (only for the signed-in person's own role)
  const personal = getContextOverride(normalizedRole, resource, action)
  if (personal !== undefined) return personal

  const override = getOverride(normalizedRole, resource, action)
  if (override !== undefined) return override

  const allowed = PERMISSIONS[normalizedRole]?.[resource] ?? []
  return allowed.includes(action)
}

/**
 * Returns the allowed actions for a role on a resource (overrides applied).
 * Useful for building role-aware UI navigation.
 */
export function getAllowedActions(role: Role | string | null | undefined, resource: Resource): Action[] {
  const normalizedRole = normalizeRole(role)
  if (!normalizedRole) return []

  return ALL_ACTIONS.filter((action) => checkPermission(normalizedRole, resource, action))
}

// ── Overrides from the Permissions page (RolePermission table) ───────────────
// WHY kept here without Prisma: this file is also imported by client pages.
// The server loads the rows (lib/rbac-overrides.ts) and registers them here;
// checkPermission stays synchronous. Until they are loaded, or if loading fails,
// the static matrix above applies unchanged.
//
// SUPER_ADMIN overrides are ignored on purpose: the owner must never be able to
// lock himself out of the Permissions page.

const ALL_ACTIONS: Action[] = ['create', 'read', 'update', 'delete', 'export', 'approve']

let permissionOverrides: Map<string, boolean> | null = null

function overrideKey(role: Role, resource: string, action: string) {
  return `${role}:${resource}:${action}`
}

function getOverride(role: Role, resource: string, action: Action): boolean | undefined {
  if (role === 'SUPER_ADMIN' || !permissionOverrides) return undefined
  return permissionOverrides.get(overrideKey(role, resource, action))
}

export function setPermissionOverrides(rows: Array<{ role: Role; resource: string; action: string; isEnabled: boolean }>) {
  const next = new Map<string, boolean>()
  for (const row of rows) {
    if (row.role === 'SUPER_ADMIN') continue
    next.set(overrideKey(row.role, row.resource, row.action), row.isEnabled)
  }
  permissionOverrides = next
}

// ── M1: per-person and per-place overrides (UserPermissionOverride / LocationPermissionOverride) ─────────
// The server registers a provider (lib/permission-context.ts) that returns the signed-in person's settings for the
// current request; checkPermission stays synchronous. "The most specific wins": person > place > role > matrix.
// Applied only when the role being checked is the signed-in person's own role (a check about another role, e.g. "who
// should get this notification", keeps the role rules). Super Admin is never affected.

export interface PermissionContext { role: string; user: Map<string, boolean>; place: Map<string, boolean>; /** staff overhaul ب: the person's job title rows (below place, above the role) */ title?: Map<string, boolean> }
let contextProvider: (() => PermissionContext | undefined) | null = null

export function setPermissionContextProvider(fn: () => PermissionContext | undefined) {
  contextProvider = fn
}

function getContextOverride(role: Role, resource: string, action: Action): boolean | undefined {
  if (role === 'SUPER_ADMIN' || !contextProvider) return undefined
  const ctx = contextProvider()
  if (!ctx || ctx.role !== role) return undefined
  const key = `${resource}:${action}`
  return ctx.user.get(key) ?? ctx.place.get(key) ?? ctx.title?.get(key)
}

/** The ROLE's own permission (Permissions page + code matrix), never the signed-in person's settings — for job titles. */
export function rolePermission(role: Role | string | null | undefined, resource: string, action: string): boolean {
  const r = normalizeRole(role)
  if (!r) return false
  if (r === 'SUPER_ADMIN') return true
  const o = getOverride(r, resource, action as Action)
  if (o !== undefined) return o
  return ((PERMISSIONS[r] as Record<string, Action[]> | undefined)?.[resource] ?? []).includes(action as Action)
}

/** The Permissions page's own setting for a role (undefined = not set there, the code decides) — staff page «where from». */
export function rolePagePermission(role: Role | string | null | undefined, resource: string, action: string): boolean | undefined {
  const r = normalizeRole(role)
  if (!r || r === 'SUPER_ADMIN') return undefined
  return getOverride(r, resource, action as Action)
}

/**
 * Default permission matrix used for admin configuration and fallback checks.
 */
export const DEFAULT_PERMISSION_MATRIX = PERMISSIONS

/** Roles that have admin-level system access */
export const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']

/** Roles that can mark attendance */
export const ATTENDANCE_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'BRANCH_MANAGER', 'SECRETARY']

/** Roles that can mark teacher HR attendance */
export const TEACHER_HR_ATTENDANCE_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']

/** Roles that can manage financial records */
export const FINANCE_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']

/** Roles whose data access must be scoped to their own campus (session.user.campusId) */
export const CAMPUS_SCOPED_ROLES: Role[] = ['ADMIN', 'BRANCH_MANAGER']

/** Roles that may only access the Leads/Admissions workflow */
export const ADMISSIONS_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'MARKETING']
