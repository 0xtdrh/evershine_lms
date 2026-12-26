'use client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { clearOfflineCopies } from '@/lib/portal/offline-copy'
import { notify } from '@/lib/notify'

import { PAGE_TITLE_EVENT } from '@/hooks/use-page-title'
import { roleName } from '@/lib/i18n/roles'
import { useAppStore } from '@/lib/store'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { signOut, useSession } from 'next-auth/react'
import { useRouter, usePathname } from 'next/navigation'
import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { notificationHref } from '@/lib/notifications/links'
import dynamic from 'next/dynamic'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { DEFAULT_PERMISSION_MATRIX, type AcademicResource, type Action } from '@/lib/rbac'
import { PageTransition } from '@/components/shared/page-transition'
import { MonitorPlay, UserX,
  LayoutDashboard,
  Gift,
  Settings2,
  Power,
  FileSignature,
  ClipboardX,
  Star,
  Cake,
  BellRing,
  Mail,
  Globe,
  Users,
  BookOpenCheck,
  UsersRound,
  GraduationCap,
  CreditCard,
  ClipboardCheck,
  FileText,
  LogOut,
  Menu,
  PauseCircle,
  School,
  X,
  BookOpen,
  BarChart2,
  Trophy,
  Megaphone,
  CalendarDays,
  Building,
  Handshake, ShieldAlert,
  Settings,
  CalendarClock,
  RefreshCcw,
  PhoneCall,
  CalendarOff,
  AlertOctagon,
  HelpCircle,
  Banknote,
  Bell,
  UserCheck,
  Wallet,
  ClipboardList,
  Table2,
  Images,
  ListChecks,
  Library,
  ShieldCheck,
  KeyRound,
  Inbox,
  LineChart,
  Target,
  Check,
  MessageCircleQuestion,
  MessageSquare,
  Info,
  AlertCircle,
  Archive,
  CheckCheck,
  UploadCloud,
  Award,
  BookMarked,
  UserRound,
  SlidersHorizontal,
  Palette,
  Sparkles,
  DatabaseBackup,
  Hourglass,
  Baby,
  BadgePercent,
  Undo2,
  CalendarCheck,
  Ban,
  PlayCircle,
  TrendingUp as TrendingUpIcon,
  Search,
  Lock, PartyPopper, PackageOpen } from 'lucide-react'
import { AcademyLogo } from '@/components/AcademyLogo'
import { PlaceSwitcher } from '@/components/places/PlaceSwitcher'
import { Breadcrumbs, pageItem } from '@/components/layout/Breadcrumbs'
import { navLabel, setNavRole } from '@/lib/i18n/nav'
import { MobileNav } from '@/components/layout/MobileNav'
import { isAcademicEnginePrimary } from '@/lib/academic/config'
import { getNotificationModuleForNavLabel } from '@/lib/notifications/module-map'
import { BirthdayCelebration, useBirthdayToday } from '@/components/birthdays/BirthdayCelebration'
import { SpotlightBar, SpotlightPopup } from '@/components/spotlight/SpotlightView'
import { PolicyLinks } from '@/components/policies/PolicyLinks'
import { AgreementsGate } from '@/components/agreements/AgreementsGate'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { daysInWords } from '@/lib/dates/in-words'
import { SidebarNav } from '@/components/layout/SidebarNav'
import { TourButton } from '@/components/onboarding/TourButton'
import { HubTabs } from '@/components/layout/HubTabs'
import type { HubKey } from '@/lib/navigation/sections'
import { ActivityPing } from '@/components/layout/ActivityPing'
import { DECISIONS } from '@/lib/today/catalog'
import { useBadgeCounts, useBellNotifications, usePulseSync, useTodayTasks } from '@/hooks/use-pulse'
import { PerfWatch } from '@/components/layout/PerfWatch'
import { SessionExpiredHold } from '@/components/layout/SessionExpiredHold'
import { DbDownBanner } from '@/components/layout/DbDownBanner'
import { DownloadLinks } from '@/components/layout/DownloadLinks'
import { OfflineAttendance } from '@/components/attendance/OfflineAttendance'
import { KeepText } from '@/components/layout/KeepText'
import { IdleSignOut } from '@/components/layout/IdleSignOut'
import { ListMemory } from '@/components/layout/ListMemory'
// S333 (speed): pieces only some people use load on their own (parents / students / staff), not with every page
const GuardianFeedbackModal = dynamic(() => import('@/components/feedback/GuardianFeedbackModal').then((m) => m.GuardianFeedbackModal), { ssr: false })
const FeeOverdueModal = dynamic(() => import('@/components/student/FeeOverdueModal').then((m) => m.FeeOverdueModal), { ssr: false })
const GroupRulesGate = dynamic(() => import('@/components/agreements/GroupRulesGate').then((m) => m.GroupRulesGate), { ssr: false })
const GlobalSearch = dynamic(() => import('@/components/layout/GlobalSearch').then((m) => m.GlobalSearch), { ssr: false })
const ScreenTour = dynamic(() => import('@/components/onboarding/ScreenTour').then((m) => m.ScreenTour), { ssr: false })
const StaffTour = dynamic(() => import('@/components/onboarding/StaffTour').then((m) => m.StaffTour), { ssr: false })

// ─── Role-gated nav items ─────────────────────────────────────────────────────
export interface NavItem {
  name: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  roles?: string[]
  legacy?: boolean
  /** Shown only if the role has ANY of these permissions (Permissions page aware). */
  perm?: Array<[AcademicResource, Action]>
  /** Shown only while this Platform module is switched on. */
  module?: string
  /** Other pages that light up this menu item (hub pages). */
  match?: string[]
}

export const NAV_ITEMS: NavItem[] = [
  { name: 'Dashboard',       href: '/dashboard',              icon: LayoutDashboard },
  { name: 'User Guide',      href: '/dashboard/guide',        icon: BookOpen },
  { name: 'Admin Workspace', href: '/dashboard/admin',        icon: ShieldCheck,     roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['users', 'read']] },
  { name: 'Easy Permissions', href: '/dashboard/admin/access',          icon: ShieldCheck,     roles: ['SUPER_ADMIN'] },
  { name: 'Permissions',     href: '/dashboard/admin/permissions',      icon: ShieldCheck,     roles: ['SUPER_ADMIN'] },
  { name: 'Temporary Permissions', href: '/dashboard/admin/temporary-permissions', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['account_management', 'update']] },
  { name: 'Website Visitors', href: '/dashboard/website-visitors',     icon: TrendingUpIcon,  roles: ['SUPER_ADMIN', 'ADMIN', 'MARKETING'], perm: [['website', 'read']] },
  { name: 'Website',         href: '/dashboard/website',              icon: Globe,           roles: ['SUPER_ADMIN', 'ADMIN', 'MARKETING'], perm: [['website', 'read']] },
  { name: 'Important Now',   href: '/dashboard/spotlight',     icon: BellRing,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['spotlight', 'read']] },
  { name: 'Message Templates', href: '/dashboard/admin/message-templates', icon: Mail,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['message_templates', 'read']] },
  { name: 'Notifications',   href: '/dashboard/admin/notifications',    icon: BellRing,        roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['notification_settings', 'read']] },
  // match: settings pages that are not menu items belong here (their tabs + title), not to the old Admin Workspace
  { name: 'Settings Centre', href: '/dashboard/settings-center',        icon: Settings2,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'], perm: [['platform_settings', 'update'], ['finance_settings', 'read'], ['notification_settings', 'read'], ['fees', 'read'], ['discount_types', 'read']], match: ['/dashboard/admin/finance-settings', '/dashboard/admin/lms', '/dashboard/admin/login-locks', '/dashboard/admin/setup', '/dashboard/admin/wipe-test-data', '/dashboard/admin/rubrics', '/dashboard/admin/reserve-fund'] },
  { name: 'Fees & Charges',   href: '/dashboard/fee-types',              icon: Wallet,          roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'], perm: [['finance_settings', 'update']] },
  { name: 'Accounts & Cash',  href: '/dashboard/treasury',               icon: Wallet,          roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'], perm: [['treasury', 'read'], ['cash_count', 'read']] },
  { name: 'Payment Cancels',  href: '/dashboard/payment-voids',          icon: Ban,             roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'], perm: [['payment_voids', 'read']] },
  { name: 'Month Close',      href: '/dashboard/month-close',            icon: CalendarCheck,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'], perm: [['month_close', 'read'], ['financial_reports', 'read']] },
  { name: 'Import & Export', href: '/dashboard/data',                   icon: BarChart2,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY', 'MARKETING'], perm: [['data_export', 'read'], ['data_import', 'create']] },
  { name: 'Owner Board',     href: '/dashboard/owner-board',          icon: TrendingUpIcon,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['business_growth', 'read']] },
  { name: 'Business Growth', href: '/dashboard/business-growth',        icon: TrendingUpIcon,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['business_growth', 'read']] },
  { name: 'Profitability', href: '/dashboard/profitability',        icon: TrendingUpIcon,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['business_growth', 'read']] },
  { name: 'Reports Centre',  href: '/dashboard/reports-center',         icon: BarChart2,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY', 'MARKETING'], perm: [['data_export', 'read'], ['admissions', 'read'], ['financial_reports', 'read']] },
  { name: 'Platform',        href: '/dashboard/admin/platform',         icon: Power,           roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['platform_settings', 'read']] },
  { name: 'Agreements',      href: '/dashboard/admin/agreements',       icon: FileSignature,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['agreements', 'read']] },
  { name: 'Credential Management', href: '/dashboard/admin/credential-management', icon: KeyRound, roles: ['SUPER_ADMIN'] },
  { name: 'Backups',         href: '/dashboard/admin/backups',          icon: DatabaseBackup,  roles: ['SUPER_ADMIN'] },
  { name: 'Data Health',     href: '/dashboard/data-health',            icon: DatabaseBackup,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'], perm: [['audit_logs', 'read']] },
  { name: 'Usage',           href: '/dashboard/usage',                  icon: DatabaseBackup,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'], perm: [['audit_logs', 'read']] },
  { name: 'Change Log',      href: '/dashboard/audit',                  icon: DatabaseBackup,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'], perm: [['audit_logs', 'read']] },
  { name: 'Who Saw What',    href: '/dashboard/admin/sensitive-log',    icon: DatabaseBackup,  roles: ['SUPER_ADMIN'] },
  { name: 'Track & Placement Tests', href: '/dashboard/tests',     icon: ListChecks,      roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['tests', 'read']] },
  { name: 'Quick Registration', href: '/dashboard/register',     icon: UserCheck,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['family_accounts', 'create']] },
  { name: 'Trial Lessons',   href: '/dashboard/trials',       icon: Sparkles,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING', 'TEACHER'], perm: [['trial_lessons', 'read']] },
  { name: 'Customer Follow-up', href: '/dashboard/crm',          icon: PhoneCall,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['crm', 'read']] },
  { name: 'Admissions',      href: '/dashboard/admissions',   icon: ClipboardCheck,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['admissions', 'read']] },
  { name: 'Forms',           href: '/dashboard/forms',        icon: FileText,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['forms', 'read']] },
  { name: 'Landing Leads',   href: '/dashboard/leads',        icon: Inbox,           roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['admissions', 'read']] },
  { name: 'Students',        href: '/dashboard/students',     icon: Users,           roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['students', 'read']] },
  { name: 'Waiting List',    href: '/dashboard/waiting-list', icon: Hourglass,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['waiting_list', 'read']] },
  { name: 'All Staff',        href: '/dashboard/staff',        icon: Users,           roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'], perm: [['users', 'read']] },
  { name: 'Who Works Today',  href: '/dashboard/staff/today',  icon: CalendarCheck,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'], perm: [['users', 'read']] },
  { name: 'Limits & Leave Rules', href: '/dashboard/staff/settings', icon: SlidersHorizontal, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['account_management', 'update']] },
  { name: 'Team Needs & Goals', href: '/dashboard/staff/goals', icon: Target, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['education_stats', 'approve'], ['teachers', 'update']] },
  { name: 'Staff Directory',  href: '/dashboard/teachers',     icon: Users,           roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['teachers', 'read']] },
  { name: 'Fees',            href: '/dashboard/fees',         icon: CreditCard,      roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'STUDENT', 'PARENT', 'GUARDIAN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['fees', 'read']] },
  { name: 'Accounting Hub',   href: '/dashboard/accountant',    icon: Wallet,          roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'], perm: [['fee_collection', 'read'], ['expenses', 'read'], ['profit_loss', 'read']] },
  { name: 'Fee Collection',  href: '/dashboard/accountant/fees', icon: CreditCard,     roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['fee_collection', 'read']] },
  { name: 'Reception',       href: '/dashboard/reception',      icon: Search,          roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['students', 'read']] },
  { name: 'Pickup',          href: '/dashboard/pickup',         icon: Baby,            roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['attendance', 'read']] },
  { name: 'Who May Leave',   href: '/dashboard/churn',          icon: TrendingUpIcon,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['students', 'read']] },
  { name: 'Closed Lessons',  href: '/dashboard/locked-lessons', icon: Lock,           roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['fees', 'create']] },
  { name: 'Family Invoice',  href: '/dashboard/family-invoice', icon: CreditCard,     roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['fees', 'read']] },
  { name: 'Family Accounts', href: '/dashboard/family-accounts', icon: Users,           roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['family_accounts', 'read']] },
  { name: 'Enrolment Codes', href: '/dashboard/enrolment-codes', icon: BadgePercent,    roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['discounts', 'read']] },
  { name: 'Family Packages', href: '/dashboard/family-packages', icon: BadgePercent,   roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['family_packages', 'read']] },
  { name: 'Discounts',       href: '/dashboard/discounts',    icon: BadgePercent,    roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['discounts', 'read'], ['discount_approvals', 'read'], ['discount_types', 'read']] },
  { name: 'First-Session Guarantee', href: '/dashboard/guarantee', icon: ShieldCheck,     roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['guarantee', 'read']] },
  { name: 'Approvals',       href: '/dashboard/approvals',    icon: CalendarCheck,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['expenses', 'approve'], ['refunds', 'approve'], ['payment_voids', 'approve'], ['leaves', 'approve'], ['wallet', 'approve'], ['treasury', 'approve'], ['absence_excuses', 'approve']] },
  { name: 'Refunds',         href: '/dashboard/refunds',      icon: Undo2,           roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['refunds', 'read']] },
  { name: 'Expense Ledger',  href: '/dashboard/accountant/expenses', icon: Wallet,     roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'], perm: [['expenses', 'read']] },
  { name: 'Financial Reports', href: '/dashboard/accountant/reports', icon: BarChart2, roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'], perm: [['financial_reports', 'read'], ['profit_loss', 'read']] },
  { name: 'My File',         href: '/dashboard/my-file',      icon: UserRound,       roles: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'] },
  { name: 'My Salary',       href: '/dashboard/my-salary',    icon: Wallet,          roles: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'] },
  { name: 'Leaves',          href: '/dashboard/leaves',       icon: CalendarClock,   roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['leaves', 'create'], ['leaves', 'approve']] },
  { name: 'Help & FAQ',      href: '/dashboard/help',         icon: HelpCircle },
  { name: 'Tasks & Projects', href: '/dashboard/work',         icon: ClipboardCheck,  roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] },
  { name: 'Events',          href: '/dashboard/events',       icon: PartyPopper,     roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'GUARDIAN'] },
  { name: 'Community',       href: '/dashboard/community',    icon: Users,           roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING', 'TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'] },
  { name: 'Complaints',      href: '/dashboard/complaints',   icon: AlertOctagon,    roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'STUDENT', 'PARENT', 'GUARDIAN'] },
  { name: 'Referrals',       href: '/dashboard/referrals',    icon: Gift,            roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'], perm: [['referrals', 'read']] },
  { name: 'Academic Queries',href: '/dashboard/queries',      icon: HelpCircle,      roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT'] },
  { name: 'Payroll',         href: '/dashboard/payroll',      icon: Banknote,        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'], perm: [['salaries', 'read']] },
  { name: 'Staff Salaries',  href: '/dashboard/salaries',     icon: Banknote,        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'], perm: [['salaries', 'read'], ['salaries', 'approve']] },
  { name: 'Attendance', href: '/dashboard/attendance/sections', icon: ClipboardCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['attendance', 'read']] },
  { name: 'Attendance Report', href: '/dashboard/reports/attendance', icon: BarChart2, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['attendance', 'read']] },
  { name: 'Staff Attendance', href: '/dashboard/teachers/attendance', icon: UserCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['teachers', 'update']] },
  { name: 'Biometric Import', href: '/dashboard/admin/attendance-import', icon: UploadCloud, roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['attendance_import', 'create']] },
  { name: 'Class Attendance (Legacy)', href: '/dashboard/attendance/legacy', icon: ClipboardCheck, roles: ['SUPER_ADMIN', 'ADMIN'], legacy: true },
  { name: 'Exams',           href: '/dashboard/exams',        icon: BookOpen,        roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['exams', 'read']] },
  // Teachers use the canonical Academic Engine result workflow below. Keep
  // the legacy page available for administrators and backwards-compatible
  // links, but do not expose two competing Results entries to teachers.
  { name: 'Results',         href: '/dashboard/results',      icon: BarChart2,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['results', 'read']] },
  { name: 'Announcements',   href: '/dashboard/announcements',icon: Megaphone,       roles: ['SUPER_ADMIN', 'ADMIN', 'GUARDIAN', 'PARENT', 'STUDENT', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING', 'ACCOUNTANT'], perm: [['announcements', 'read']] },
  { name: 'Bulk WhatsApp',   href: '/dashboard/bulk-messages', icon: Megaphone,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['bulk_messages', 'read']] },
  // fix batch part د (22/12): the WhatsApp API outbox / replies / «send by hand» list (off until the keys exist)
  { name: 'WhatsApp Inbox',  href: '/dashboard/whatsapp',      icon: Megaphone,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['bulk_messages', 'read']] },
  { name: 'Calendar',        href: '/dashboard/calendar',     icon: CalendarDays },
  { name: 'My Courses',      href: '/dashboard/enrollment',   icon: BookOpen,        roles: ['STUDENT'] },
  { name: 'Timetable',       href: '/dashboard/timetable',    icon: CalendarClock,   roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT', 'BRANCH_MANAGER', 'SECRETARY'] },
  { name: 'Prints',          href: '/dashboard/prints',       icon: FileText,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['documents', 'read']] },
  { name: 'Documents',       href: '/dashboard/documents',    icon: FileText,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['documents', 'read']] },
  { name: 'ID Cards',        href: '/dashboard/cards',        icon: FileText,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['documents', 'read']] },
  { name: 'Certificate Designer', href: '/dashboard/certificate-templates', icon: Palette, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['certificates', 'approve']] },
  { name: 'All Certificates',     href: '/dashboard/certificates/manage',    icon: Award, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['certificates', 'read']] },
  { name: 'Certificate Reveal',   href: '/dashboard/certificate-reveal',    icon: Sparkles, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['documents', 'update']] },
  { name: 'Campuses',        href: '/dashboard/campuses',     icon: Building,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['campuses', 'read']] },
  { name: 'Kits & Tools',  href: '/dashboard/inventory',            icon: PackageOpen,     roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'], perm: [['inventory', 'read']], module: 'inventory' },
  { name: 'Partners',        href: '/dashboard/partners',     icon: Handshake,       roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['partners', 'read']] },
  { name: 'Classes (Legacy)', href: '/dashboard/classes',      icon: GraduationCap,   roles: ['SUPER_ADMIN', 'ADMIN'], legacy: true },
  { name: 'Academic Engine', href: '/dashboard/academic',     icon: ClipboardList,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['subject_offerings', 'create']] },
  { name: 'Grading Weights', href: '/dashboard/grading-config', icon: SlidersHorizontal, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['grading_engine', 'update']] },
  { name: 'LMS',             href: '/dashboard/lms',          icon: GraduationCap,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'TEACHER'], perm: [['curriculum', 'read']], match: ['/dashboard/lms', '/dashboard/curriculum', '/dashboard/assignments', '/dashboard/quizzes', '/dashboard/question-bank', '/dashboard/admin/rubrics', '/dashboard/admin/lms', '/dashboard/gallery'] },
  { name: 'LMS Results',     href: '/dashboard/teacher/level-results', icon: Award,      roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['grading_engine', 'read']] },
  { name: 'Courses', href: '/dashboard/courses', icon: GraduationCap, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['class_sections', 'create']], match: ['/dashboard/courses', '/dashboard/course-config'] },
  { name: 'Groups', href: '/dashboard/groups', icon: Users, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['class_sections', 'read']] },
  { name: 'Group Policies', href: '/dashboard/group-policies', icon: Users, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['class_sections', 'read']] },
  { name: 'One-to-One', href: '/dashboard/one-to-one', icon: UserCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['one_to_one', 'read']] },
  { name: 'Protected Videos', href: '/dashboard/videos', icon: PlayCircle, roles: ['SUPER_ADMIN', 'ADMIN'], perm: [['video_protection', 'read']] },
  { name: 'Recorded Courses', href: '/dashboard/recorded', icon: PlayCircle, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['recorded_courses', 'read']] },
  { name: 'Wallet & Top-ups', href: '/dashboard/wallet', icon: Wallet, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['wallet', 'read']] },
  { name: 'Instructor Performance', href: '/dashboard/teacher-performance', icon: Award, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['education_stats', 'read']] },
  { name: 'Passport & Stamps', href: '/dashboard/admin/passport', icon: BookMarked, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['passport', 'read']] }, // 2026-10-25: not instructors (they give stamps from the student page)
  // G1 (22/12): «نوفا» settings — points, ranks, badges (off until the gamification module is on)
  { name: 'Nova',            href: '/dashboard/nova',          icon: Sparkles, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['gamification', 'read']] },
  // S2080 (owner 22/12 «أيوه ضيفها»): the instructor confirms «تحدّي المدرب» claims — only while the gamification module is on
  { name: 'Nova Challenges', href: '/dashboard/nova?tab=challenges', icon: Sparkles, roles: ['TEACHER'], perm: [['gamification', 'read']], module: 'gamification' },
  // N1 (22/12): Nova Daily — the games library + settings (staff) and the child's brain gym
  { name: 'Nova Daily',      href: '/dashboard/nova-daily',    icon: Sparkles, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER'], perm: [['nova_daily', 'read']] },
  { name: 'Brain Gym',       href: '/dashboard/daily',         icon: Sparkles, roles: ['STUDENT'] },
  { name: 'Brain Gym (family)', href: '/dashboard/daily/family', icon: Sparkles, roles: ['PARENT', 'GUARDIAN'] },
  { name: 'Learning Follow-up', href: '/dashboard/learning-follow-up', icon: UserX, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['learning_followup', 'read']] },
  { name: 'Education Stats', href: '/dashboard/education',   icon: BarChart2,       roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'TEACHER'], perm: [['education_stats', 'read']] },
  { name: 'Team Rankings', href: '/dashboard/team-rankings', icon: Trophy,          roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'TEACHER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'] },
  { name: 'Live Lessons',    href: '/dashboard/live',          icon: MonitorPlay,     roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['learning_followup', 'approve']] },
  { name: 'Lesson Quality', href: '/dashboard/lesson-quality', icon: ListChecks, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'TEACHER'], perm: [['lesson_quality', 'read']] },
  { name: 'Student Questions', href: '/dashboard/lesson-questions', icon: MessageCircleQuestion, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'TEACHER'] },
  { name: 'Session Reports', href: '/dashboard/session-reports', icon: FileText, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['session_reports', 'read']] },
  { name: 'Incidents', href: '/dashboard/incidents', icon: ShieldAlert, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER'], perm: [['incidents', 'create']] },
  { name: 'Session Photos', href: '/dashboard/session-photos', icon: Images, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['session_reports', 'update']] },
  { name: 'Schools Board', href: '/dashboard/schools/board', icon: Handshake, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['crm', 'read']] },
  { name: 'Schools', href: '/dashboard/schools', icon: School, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'], perm: [['students', 'read']] },
  // S1105 (owner 16/12): a partner school's class list → its children in their classes + family codes
  { name: 'School Class Lists', href: '/dashboard/class-lists', icon: School, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['students', 'create']] },
  { name: 'Incomplete Groups', href: '/dashboard/incomplete-groups', icon: UsersRound, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['class_sections', 'read']] },
  { name: 'Duplicate Students', href: '/dashboard/student-merge', icon: Users, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['student_merge', 'read']] },
  { name: 'Student Requests', href: '/dashboard/student-requests', icon: PauseCircle, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['student_requests', 'read']] },
  { name: 'Renewals', href: '/dashboard/renewals', icon: RefreshCcw, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['renewals', 'read']] },
  { name: 'Follow-ups', href: '/dashboard/follow-ups', icon: PhoneCall, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['contact_logs', 'read']] },
  { name: 'Holidays', href: '/dashboard/holidays', icon: CalendarOff, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['holidays', 'read']] },
  { name: 'Absence Excuses', href: '/dashboard/absence-excuses', icon: ClipboardX, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'], perm: [['absence_excuses', 'read']] },
  { name: 'Ratings', href: '/dashboard/ratings', icon: Star, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['ratings', 'read']] },
  { name: 'Birthdays', href: '/dashboard/birthdays', icon: Cake, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'], perm: [['birthdays', 'read']] },
  { name: 'Groups Schedule', href: '/dashboard/schedule', icon: CalendarClock, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'], perm: [['class_sections', 'read']] },
  { name: 'Groups Financials', href: '/dashboard/reports/groups-financials', icon: Wallet, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'], perm: [['fees', 'read']] },
  { name: 'Absence Requests', href: '/dashboard/absence-requests', icon: AlertOctagon, roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: [['teacher_absences', 'approve']] },
  { name: 'Substitute Reconciliation', href: '/dashboard/reports/substitute-reconciliation', icon: Wallet, roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], perm: [['salaries', 'read']] },
  { name: 'My Schedule', href: '/dashboard/teacher/my-schedule', icon: CalendarClock, roles: ['TEACHER'] },
  { name: 'One-to-One Requests', href: '/dashboard/teacher/one-to-one-offers', icon: UserCheck, roles: ['TEACHER'] },
  { name: 'My Calendar', href: '/dashboard/schedule', icon: CalendarDays, roles: ['TEACHER'] },
  { name: 'My Substitutions', href: '/dashboard/teacher/my-substitutions', icon: ClipboardList, roles: ['TEACHER'] },
  { name: 'My Certificates', href: '/dashboard/my-certificates', icon: Award, roles: ['TEACHER'] },
  { name: 'Promotions',      href: '/dashboard/promotions',   icon: GraduationCap,   roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['promotions', 'update']] },
  { name: 'Report Cards',    href: '/dashboard/report-cards', icon: FileText,        roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: [['grading_engine', 'read']] },
  { name: 'My Profile',      href: '/dashboard/profile',      icon: UserRound,       roles: ['STUDENT', 'PARENT', 'GUARDIAN'] },
  { name: 'My Passport',     href: '/dashboard/passport',     icon: BookMarked,      roles: ['STUDENT', 'PARENT', 'GUARDIAN'] },
  { name: 'My Learning',     href: '/dashboard/learning',     icon: BookOpen,        roles: ['STUDENT', 'PARENT', 'GUARDIAN'], module: 'lms', match: ['/dashboard/learning', '/dashboard/my-lessons', '/dashboard/my-assignments', '/dashboard/my-quizzes', '/dashboard/gallery'] },
  { name: 'Live Lesson',     href: '/live',                   icon: MonitorPlay,     roles: ['STUDENT'], module: 'lms' },
  { name: 'Family Home',     href: '/dashboard/parent-home',  icon: LayoutDashboard, roles: ['PARENT', 'GUARDIAN'] },
  { name: 'My Children',     href: '/dashboard/my-children',  icon: Users,           roles: ['PARENT', 'GUARDIAN'] },
  { name: 'My Requests',     href: '/dashboard/requests',     icon: PauseCircle,     roles: ['PARENT', 'GUARDIAN', 'STUDENT'] },
  { name: 'My Rules',        href: '/dashboard/my-rules',     icon: BookOpenCheck,   roles: ['PARENT', 'GUARDIAN', 'STUDENT'] },
  { name: 'More',            href: '/dashboard/more',         icon: Menu,            roles: ['PARENT', 'GUARDIAN'] },
  { name: 'Certificates',    href: '/dashboard/certificates', icon: Award,           roles: ['STUDENT', 'PARENT', 'GUARDIAN'] },
  { name: 'Settings',        href: '/dashboard/settings',     icon: Settings },
]

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { name: 'My Students',        href: '/dashboard/teacher/students',          icon: Users },
  { name: 'Student Attendance', href: '/dashboard/teacher/attendance',        icon: ClipboardCheck },
  { name: 'My Announcements',   href: '/dashboard/announcements',     icon: Megaphone },
  { name: 'Tasks & Marks',      href: '/dashboard/teacher/tasks',             icon: ClipboardList },
  { name: 'Daily Scores',       href: '/dashboard/teacher/daily-scores',      icon: Target },
  { name: 'Level Results',      href: '/dashboard/teacher/level-results',     icon: Award },
  { name: 'Grade Entry',        href: '/dashboard/teacher/grade-entry',       icon: GraduationCap },
  { name: 'Student Targets',    href: '/dashboard/teacher/targets',           icon: Target },
  { name: 'Exam Results',       href: '/dashboard/teacher/results',           icon: BarChart2 },
  { name: 'Monthly Monitoring', href: '/dashboard/teacher/monthly-monitoring', icon: LineChart },
  { name: 'Student Leaves',     href: '/dashboard/teacher/leaves',            icon: UserCheck },
  { name: 'My File',            href: '/dashboard/my-file',                   icon: UserRound },
  { name: 'HR & Salary',        href: '/dashboard/teacher/hr',                icon: Wallet },
]

type EffectivePermissions = Record<string, Action[]>

/**
 * Role list first (unchanged behaviour), then the Permissions page:
 * - a revoked permission hides the item;
 * - an item listed for the role but whose permission the role never had is
 *   hidden too (it only led to a "Forbidden" page);
 * - a permission GRANTED by an override (not in the base matrix) shows the
 *   item even if the role is not in `roles`.
 * Until /api/me/permissions has loaded, only the role list is used.
 */
export function isNavItemVisible(item: NavItem, role: string, effective?: EffectivePermissions): boolean {
  const listed = !item.roles || item.roles.length === 0 || item.roles.includes(role)
  if (!item.perm || !effective) return listed

  const base = DEFAULT_PERMISSION_MATRIX[role as keyof typeof DEFAULT_PERMISSION_MATRIX]
  return item.perm.some(([resource, action]) => {
    if (!effective[resource]?.includes(action)) return false
    if (listed) return true
    const inBase = base?.[resource]?.includes(action) ?? false
    return !inBase
  })
}

/** Language provider around the dashboard; defaults come from Platform settings. */
export default function DashboardLayoutClient({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession()
  const { data: platform } = useQuery({
    queryKey: ['platform-settings'],
    queryFn: () => fetchApi<{ language: { staff: 'en' | 'ar'; portal: 'en' | 'ar' }; modules: Record<string, boolean> }>('/api/platform/settings'),
    enabled: !!session?.user,
    staleTime: 5 * 60 * 1000,
  })
  return <I18nProvider defaults={platform?.language}><DashboardShell>{children}</DashboardShell></I18nProvider>
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const { sidebarOpen, setSidebarOpen, setUser } = useAppStore()
  const role = (session?.user?.role as string) ?? ''
  setNavRole(role) // S863: role-aware menu names (a plain module value, read while rendering)
  const { active: birthdayToday } = useBirthdayToday()
  const { locale } = useI18n()
  const { data: platformData } = useQuery({
    queryKey: ['platform-settings'],
    queryFn: () => fetchApi<{ language: { staff: 'en' | 'ar'; portal: 'en' | 'ar' }; modules: Record<string, boolean> }>('/api/platform/settings'),
    enabled: !!session?.user,
    staleTime: 5 * 60 * 1000,
  })
  const platformModules = platformData?.modules

  // final test J05: an old screen (or a page outside the person's rights) sent them home with no word — say why once
  useEffect(() => {
    const u = new URL(window.location.href)
    if (u.searchParams.get('denied') !== 'old-screen') return
    notify.info(L('That old screen is closed for your account. Use the menu to find the new one, or ask the Super Admin.', 'الشاشة القديمة دي مقفولة على حسابك. دوّر على الجديدة من القايمة، أو كلّم المدير العام.'))
    u.searchParams.delete('denied')
    window.history.replaceState(null, '', u.pathname + (u.search ? u.search : ''))
  }, [])

  // S50: a page may give itself an exact name (usePageTitle), e.g. «جواز يوسف»
  const [pageTitle, setPageTitle] = useState<string | null>(null)
  useEffect(() => {
    const on = (e: Event) => setPageTitle((e as CustomEvent<string | null>).detail ?? null)
    window.addEventListener(PAGE_TITLE_EVENT, on)
    return () => window.removeEventListener(PAGE_TITLE_EVENT, on)
  }, [])
  useEffect(() => { setPageTitle(null) }, [pathname])
  // browser tab = the page's name (it used to say "Dashboard" on every page)
  useEffect(() => {
    const item = pageItem(pathname, [...NAV_ITEMS, ...TEACHER_NAV_ITEMS])
    const name = pageTitle || (pathname === '/dashboard' ? (locale === 'ar' ? 'الرئيسية' : 'Home') : item ? navLabel(item.name, locale) : null)
    // S486: a page that is not in the menu takes its own heading (never the old «Dashboard | TechNova Management»)
    if (!name) {
      const t = setTimeout(() => {
        const h = document.querySelector('main h1')?.textContent?.trim()
        document.title = h ? `${h.slice(0, 60)} | TechNova` : 'TechNova'
      }, 900)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => { document.title = `${name} | TechNova` }, 50)
    return () => clearTimeout(t)
  }, [pathname, locale, pageTitle, role]) // S863: the role arrives after the first paint (menu names follow it)

  useEffect(() => {
    if (status === 'authenticated' && !role) {
      console.warn(
        '[DASHBOARD] Role is empty in session — RBAC nav filtering will hide all role-gated items. ' +
        'Check NEXTAUTH_URL, NEXTAUTH_SECRET, and whether trustHost: true is set in auth config.',
        'session user:', session?.user,
      )
    }
  }, [status, role, session])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    } else if (session?.user) {
      setUser({
        id: session.user.id,
        email: session.user.email!,
        role: role,
        name: session.user.name ?? '',
        campusId: session.user.campusId as string | null,
      })
    }
  }, [session, status, router, setUser, role])

  useEffect(() => {
    setSidebarOpen(false)
  }, [pathname, setSidebarOpen])

  // S332: one request every 2 min (paused while the tab is hidden) feeds the badges, the bell and today's tasks
  usePulseSync(status === 'authenticated')
  const { data: countsData } = useBadgeCounts(status === 'authenticated')

  const { data: myPermissions } = useQuery({
    queryKey: ['my-permissions', role],
    queryFn: () => fetchApi<{ role: string; permissions: EffectivePermissions; hubOrder?: HubKey[] }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: status === 'authenticated' && !!role,
  })

  const waiting = (useTodayTasks<{ key: string; count: number }>().data?.tasks ?? []).reduce((n, t) => n + (t.key in DECISIONS ? t.count : 0), 0)
  const getBadgeCount = (itemName: string) => {
    if (itemName === 'Approvals') return waiting
    if (!countsData?.modules) return 0
    const key = getNotificationModuleForNavLabel(itemName)
    return key ? (countsData.modules[key] ?? 0) : 0
  }

  useEffect(() => {
    const badgeApi = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>
      clearAppBadge?: () => Promise<void>
    }

    if (!badgeApi.setAppBadge || !badgeApi.clearAppBadge) return

    const updateBadge = countsData?.total && countsData.total > 0
      ? badgeApi.setAppBadge(countsData.total)
      : badgeApi.clearAppBadge()

    void updateBadge.catch(() => {})
  }, [countsData?.total])

  // Hooks must stay ABOVE the loading return (React #310 on every page otherwise).
  // B02 (11/12): an 18+ student who made the account for himself is a «PARENT» account, but it is HIS learning, not «my children»
  const { data: familyMine } = useQuery({
    queryKey: ['family'],
    queryFn: () => fetchApi<{ account: { selfAccount: boolean } }>('/api/guardian-portal/family'),
    enabled: role === 'PARENT' || role === 'GUARDIAN',
    retry: false,
    staleTime: 5 * 60_000,
  })
  const selfStudent = !!familyMine?.account?.selfAccount

  if (status === 'loading') {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">{L('Opening your pages…', 'بيفتح صفحاتك…')}</p>
        </div>
      </div>
    )
  }

  const enginePrimary = isAcademicEnginePrimary()
  const visibleNav = NAV_ITEMS.filter(
    (item) => isNavItemVisible(item, role, myPermissions?.permissions) && (!enginePrimary || !item.legacy) && (!item.module || !!platformModules?.[item.module])
  )
  const isTeacher   = role === 'TEACHER'
  const sideItems = selfStudent ? visibleNav.map((i) => (i.href === '/dashboard/my-children' ? { ...i, name: 'My Study' } : i)) : visibleNav

  const getRoleBadge = (r: string) => {
    const color: Record<string, string> = {
      SUPER_ADMIN: 'bg-red-100 text-red-700', ADMIN: 'bg-blue-100 text-blue-700', BRANCH_MANAGER: 'bg-indigo-100 text-indigo-700',
      SECRETARY: 'bg-sky-100 text-sky-700', ACCOUNTANT: 'bg-teal-100 text-teal-700', TEACHER: 'bg-green-100 text-green-700',
      STUDENT: 'bg-purple-100 text-purple-700', PARENT: 'bg-orange-100 text-orange-700', GUARDIAN: 'bg-orange-100 text-orange-700',
    }
    // final test 18/11: names in the screen language (was BRANCH_MANAGER / SECRETARY raw, "Guardian" in English)
    if (selfStudent) return { label: L('Student', 'طالب'), className: color.STUDENT }
    return { label: L(roleName(r, 'en'), roleName(r, 'ar')), className: color[r] ?? 'bg-gray-100 text-gray-700' }
  }

  const roleBadge = getRoleBadge(role)

  const isActive = (href: string, match?: string[]) => {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname.startsWith(href) || !!match?.some((m) => pathname.startsWith(m))
  }

  return (
    <div className="tn-dash min-h-screen bg-gray-50 flex">
      {/* S333: plain CSS (no framer-motion in the frame of every page); still follows «reduce motion» */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[60] md:hidden motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
          className={`fixed inset-y-0 start-0 bg-white border-e border-slate-200 w-64 z-[60] md:z-30 flex flex-col md:sticky md:bottom-auto md:h-screen md:!translate-x-0 md:shadow-none motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out ${sidebarOpen ? 'translate-x-0 shadow-soft-lg' : '-translate-x-full rtl:translate-x-full'}`}
        >
          <div className="flex items-center justify-between h-16 px-5 border-b border-gray-100 flex-shrink-0">
            <Link href="/dashboard" className="flex items-center gap-3">
              <AcademyLogo variant="compact" className="h-10" />
            </Link>
            <button aria-label={L('Close', 'اقفل')} className="md:hidden p-1 rounded-md hover:bg-gray-100" onClick={() => setSidebarOpen(false)}>
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto py-3 px-3">
            {/* 5-A: sections, search, favourites; old template screens only for Super Admin */}
            <SidebarNav
              items={isTeacher ? [...visibleNav, ...TEACHER_NAV_ITEMS] : sideItems}
              role={role}
              userId={session?.user?.id ?? ''}
              locale={locale}
              isActive={isActive}
              badge={getBadgeCount}
              order={myPermissions?.hubOrder}
            />
          </nav>

          <div className="flex-shrink-0 border-t border-gray-100 p-3 space-y-2">
            <div className="flex items-center gap-3 px-2 py-2 rounded-xl bg-gray-50/80">
              <div className="w-9 h-9 rounded-full flex-shrink-0 ring-2 ring-white shadow-sm overflow-hidden">
                {session?.user?.profilePicture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={session.user.profilePicture}
                    alt={session.user.name ?? 'Profile'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">
                    {session?.user?.name?.[0] ?? session?.user?.email?.[0] ?? '?'}
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {session?.user?.name ?? session?.user?.email}
                </p>
                <span className={`inline-flex text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${roleBadge.className}`}>
                  {roleBadge.label}
                </span>
              </div>
            </div>
            <button
              onClick={() => { clearOfflineCopies(); void signOut({ callbackUrl: '/login' }) }}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-gray-500 rounded-lg hover:bg-red-50 hover:text-red-600 transition-all duration-200 group"
            >
              <LogOut className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
              {locale === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
            </button>
          </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className={`relative z-50 h-16 border-b flex items-center px-4 md:px-6 gap-4 flex-shrink-0 shadow-[0_1px_3px_0_rgba(0,0,0,0.04)] ${birthdayToday ? 'keep-light border-pink-200 bg-gradient-to-r from-pink-100 via-amber-50 to-pink-100' : 'border-gray-200/80 bg-white/95 backdrop-blur-sm'}`}>
          <button
            className="md:hidden p-2 rounded-xl hover:bg-gray-100 transition-colors"
            onClick={() => setSidebarOpen(true)}
            aria-label={L('Open the menu', 'افتح القايمة')}
          >
            <Menu className="w-5 h-5 text-gray-600" />
          </button>

          <div className="flex-1 min-w-0 flex items-center gap-1">
            <div className="min-w-0"><Breadcrumbs pathname={pathname} items={[...NAV_ITEMS, ...TEACHER_NAV_ITEMS]} locale={locale} title={pageTitle} /></div>
            <TourButton pathname={pathname} />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {!['STUDENT', 'PARENT', 'GUARDIAN'].includes(role ?? '') && <GlobalSearch items={isTeacher ? [...visibleNav, ...TEACHER_NAV_ITEMS] : visibleNav} locale={locale} />}
            {!['STUDENT', 'PARENT', 'GUARDIAN'].includes(role ?? '') && <PlaceSwitcher />}
            <LanguageSwitch />
            <ThemeToggle />
            <NotificationBell />
            <div className="hidden sm:flex md:max-lg:hidden items-center gap-3 pl-3 border-l border-gray-200">
              <div className="text-right">
                <p className="text-sm font-semibold text-gray-800 leading-tight">{birthdayToday && <span className="mr-1" title={L('Happy birthday!', 'كل سنة وإنت طيب!')}>🎂</span>}{session?.user?.name ?? session?.user?.email}</p>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${roleBadge.className}`}>
                  {roleBadge.label}
                </span>
              </div>
              <div className="w-9 h-9 rounded-full flex-shrink-0 ring-2 ring-gray-100 shadow-sm overflow-hidden">
                {session?.user?.profilePicture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={session.user.profilePicture}
                    alt={session.user.name ?? 'Profile'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">
                    {session?.user?.name?.[0] ?? '?'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* MB02 (12/12): on a phone the WINDOW scrolls; an overflow-auto frame here stopped every `sticky` bar inside (save attendance, phone action bars) — clip only the sides */}
        <div id="tn-main-scroll" className="flex-1 overflow-auto max-md:[overflow:clip_visible] p-4 pb-24 sm:p-6 md:pb-6 relative bg-slate-50/50" style={{ paddingBottom: 'clamp(6rem, calc(6rem + env(safe-area-inset-bottom, 0px)), 8rem)' }}>
          <HubTabs items={isTeacher ? [...visibleNav, ...TEACHER_NAV_ITEMS] : visibleNav} role={role} locale={locale} isActive={isActive} order={myPermissions?.hubOrder} />
          <SpotlightBar placement="DASH_BAR" />
          <SpotlightPopup />
          <PageTransition>
            <BirthdayCelebration />
            <AgreementsGate />
            {(role === 'PARENT' || role === 'GUARDIAN') && <GroupRulesGate />}
            <ActivityPing />
            <ListMemory />
            <PerfWatch />
            <SessionExpiredHold />
            <DbDownBanner />
            <DownloadLinks />
            {role && <StaffTour role={role} />}
            {role && <ScreenTour role={role} pathname={pathname} />}
            <IdleSignOut />
            <OfflineAttendance />
            <KeepText />
            {/* 2026-10-24 (owner): the template's monthly questionnaire (CompulsoryFeedbackBlocker, English, wrong month) is
                gone for students; the student's rating of each session + the instructor comes with lib/ratings (plan). */}
            {role === 'STUDENT' && <FeeOverdueModal />}
            {(role === 'PARENT' || role === 'GUARDIAN') && (
              <>
                <GuardianFeedbackModal />
                <FeeOverdueModal />
              </>
            )}
            {children}
          </PageTransition>
          <PolicyLinks className="mt-8 pb-20 md:pb-4" />
        </div>
        <div className="md:hidden">
          <MobileNav pathname={pathname} role={role} selfStudent={selfStudent} />
        </div>
      </main>
    </div>
  )
}

interface Notif { id: string; title: string; message: string; titleAr?: string | null; messageAr?: string | null; type: string; isRead: boolean; relatedId?: string | null; createdAt: string }

function NotificationBell() {
  const ar = useI18n().locale === 'ar'
  const queryClient = useQueryClient()
  const router = useRouter()
  const bellRole = (useSession().data?.user?.role as string) ?? ''
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'inbox' | 'archive'>('inbox')
  const ref = useRef<HTMLDivElement>(null)

  const { data } = useBellNotifications<Notif>()
  const { data: countsData } = useBadgeCounts()

  // the pulse sends the unread ones in their own list (+ their real number); `data` = the newest READ ones (archive)
  const bell = data as (typeof data & { unread?: Notif[]; unreadTotal?: number }) | undefined
  const notifications = data?.data ?? []
  const unreadNotifications = bell?.unread ?? notifications.filter(n => !n.isRead)
  const readNotifications = notifications.filter(n => n.isRead)
  const unreadInbox = bell?.unreadTotal ?? unreadNotifications.length
  const unreadCount = countsData?.total ?? unreadInbox

  const displayedNotifications = activeTab === 'inbox' ? unreadNotifications : readNotifications

  const markAllMutation = useMutation({
    mutationFn: () => fetchApi('/api/notifications', { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notification-counts'] })
    },
  })

  const markOneMutation = useMutation({
    meta: { quiet: true },
    mutationFn: (id: string) => fetchApi(`/api/notifications/${id}`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notification-counts'] })
    },
  })

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const getCategoryBadge = (type: string) => {
    const map: Record<string, { label: string; className: string }> = {
      RESULT_PUBLISHED: { label: 'Academics', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      DATE_SHEET_PUBLISHED: { label: 'Exams', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      DAILY_SCORE_POSTED: { label: 'Daily Scores', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      TARGET_ASSIGNED: { label: 'Targets', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      ATTENDANCE_ALERT: { label: 'Attendance', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      TIMETABLE_CHANGE: { label: 'Timetable', className: 'bg-purple-50 text-purple-700 border-purple-100' },
      TIMETABLE_REQUEST: { label: 'Timetable', className: 'bg-purple-50 text-purple-700 border-purple-100' },
      TIMETABLE_UPDATE: { label: 'Timetable', className: 'bg-purple-50 text-purple-700 border-purple-100' },
      LEAVE_SUBMITTED:  { label: 'Leaves', className: 'bg-blue-50 text-blue-700 border-blue-100' },
      LEAVE_APPROVED:   { label: 'Leaves', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      LEAVE_REJECTED:   { label: 'Leaves', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      ADMISSION_APPROVED: { label: 'Admissions', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      ADMISSION_DECLINED: { label: 'Admissions', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      QUERY_RECEIVED:   { label: 'Academic Query', className: 'bg-blue-50 text-blue-700 border-blue-100' },
      QUERY_ANSWERED:   { label: 'Academic Query', className: 'bg-blue-50 text-blue-700 border-blue-100' },
      FEE_INVOICE_GENERATED: { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      FEE_OVERDUE:      { label: 'Finance', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      FEE_REMINDER:     { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      FEE_STATUS_UPDATE: { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      FEE_UPDATE:       { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      PROOF_RECEIVED:   { label: 'Payment Proof', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      PROOF_APPROVED:   { label: 'Payment Proof', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      PROOF_REJECTED:   { label: 'Payment Proof', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      COMPLAINT_SUBMITTED: { label: 'Complaints', className: 'bg-blue-50 text-blue-700 border-blue-100' },
      COMPLAINT_RESOLVED: { label: 'Complaints', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      ANNOUNCEMENT: { label: 'Announcement', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      WALLET:         { label: 'Wallet', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      WALLET_PAYMENT: { label: 'Wallet', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      LOW_BALANCE:    { label: 'Wallet', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      ATTENDANCE_ABSENT: { label: 'Attendance', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      ATTENDANCE_LATE:   { label: 'Attendance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      EXCUSE_DECIDED:    { label: 'Excuse', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      EXCUSE_PENDING:    { label: 'Excuse', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      INVOICE_NEW:       { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      SESSION_CANCELLED: { label: 'Schedule', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      SESSION_SUBSTITUTE: { label: 'Schedule', className: 'bg-purple-50 text-purple-700 border-purple-100' },
      INSTRUCTOR_CHANGED: { label: 'Schedule', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      SUBSTITUTE_DROPPED: { label: 'Schedule', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      HOLIDAY:           { label: 'Schedule', className: 'bg-purple-50 text-purple-700 border-purple-100' },
      CERTIFICATE_ISSUED: { label: 'Certificate', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      REPORT_READY:      { label: 'Report', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      NEXT_LEVEL_WISH:   { label: 'Next level', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      PASSPORT_STAMP:    { label: 'Passport', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      PROFILE_UPDATE:    { label: 'Profile', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      PROFILE_RECAP:     { label: 'Year recap', className: 'bg-pink-50 text-pink-700 border-pink-100' },
      SESSION_REPORT:    { label: 'Session report', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      PERFECT_ATTENDANCE: { label: 'Well done', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      FEEDBACK_REQUEST:  { label: 'Your opinion', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      BIRTHDAY:          { label: 'Birthday', className: 'bg-pink-50 text-pink-700 border-pink-100' },
      BIRTHDAY_STAFF:    { label: 'Birthdays', className: 'bg-pink-50 text-pink-700 border-pink-100' },
      CONSECUTIVE_ABSENCE: { label: 'Follow-up', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      LOW_RATING:        { label: 'Follow-up', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      MORNING_SUMMARY:   { label: 'Summary', className: 'bg-slate-50 text-slate-700 border-slate-100' },
      RENEWAL_REQUEST:   { label: 'Renewal', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      WEEKLY_DIGEST:     { label: 'Your week', className: 'bg-sky-50 text-sky-700 border-sky-100' },
      PICKUP:            { label: 'Pickup', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      PICKUP_LATE:       { label: 'Pickup', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      NEXT_MONTH_MONEY:  { label: 'Next month', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      INVOICE_DUE_SOON:  { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      LESSONS_LOCK:      { label: 'Finance', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      LESSONS_OPEN:      { label: 'Academics', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      INSTALLMENT_DUE:   { label: 'Finance', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      COMPLAINT_NEW:     { label: 'Complaints', className: 'bg-blue-50 text-blue-700 border-blue-100' },
      COMPLAINT_UPDATE:  { label: 'Your message', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      COMPLAINT_ESCALATED: { label: 'Escalated', className: 'bg-rose-50 text-rose-700 border-rose-100' },
      ASSIGNMENT_NEW:    { label: 'Homework', className: 'bg-violet-50 text-violet-700 border-violet-100' },
      ASSIGNMENT_DUE:    { label: 'Homework', className: 'bg-amber-50 text-amber-700 border-amber-100' },
      ASSIGNMENT_GRADED: { label: 'Homework', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
      ASSIGNMENT_UNGRADED: { label: 'To grade', className: 'bg-violet-50 text-violet-700 border-violet-100' },
      CURRICULUM_REVIEW: { label: 'Curriculum', className: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
      REFERRAL_UPDATE:   { label: 'Referral', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
    }
    // training note 20 (16/12): most new event types had no line here and all showed «عام» — group them by their first word
    const byPrefix: [RegExp, string, string][] = [
      [/^BOOKING|^REGISTER|^FAMILY_INVITE/, 'Bookings', 'bg-indigo-50 text-indigo-700 border-indigo-100'],
      [/^WALLET|^INVOICE|^PAYMENT|^REFUND|^FEE|^MONTH_CLOSE|^PARTNER_MONEY|^NEXT_MONTH_MONEY|^TREASURY|^SALARY/, 'Finance', 'bg-amber-50 text-amber-700 border-amber-100'],
      [/^COMPLAINT|^SUPPORT/, 'Complaints', 'bg-blue-50 text-blue-700 border-blue-100'],
      [/^WORK_TASK|^STAFF_FILE/, 'Tasks', 'bg-slate-100 text-slate-700 border-slate-200'],
      [/^CRM|^PARTNER_REQUEST|^PARTNER_CONTRACT/, 'Customers', 'bg-teal-50 text-teal-700 border-teal-100'],
      [/^WAITING|^SEAT_OFFER|^GROUP_GATHERING|^GROUP_START/, 'Waiting list', 'bg-orange-50 text-orange-700 border-orange-100'],
      [/^SESSION_REPORT|^REPORT/, 'Report', 'bg-sky-50 text-sky-700 border-sky-100'],
      [/^HOLIDAY|^SCHEDULE|^MAKEUP/, 'Schedule', 'bg-cyan-50 text-cyan-700 border-cyan-100'],
      [/^RENEWAL/, 'Renewal', 'bg-emerald-50 text-emerald-700 border-emerald-100'],
      [/ATTENDANCE|^ABSENCE|^EXCUSE/, 'Attendance', 'bg-emerald-50 text-emerald-700 border-emerald-100'],
      [/^PASSPORT|^CERT/, 'Certificate', 'bg-violet-50 text-violet-700 border-violet-100'],
      [/^FEEDBACK|^RATING|^NPS/, 'Your opinion', 'bg-pink-50 text-pink-700 border-pink-100'],
      [/WELCOME/, 'Welcome', 'bg-emerald-50 text-emerald-700 border-emerald-100'],
    ]
    const hit = byPrefix.find(([re]) => re.test(type))
    const config = map[type] ?? (hit ? { label: hit[1], className: hit[2] } : { label: 'General', className: 'bg-slate-50 text-slate-700 border-slate-100' })
    // 2026-10-25: category names in Arabic too
    const AR_LABEL: Record<string, string> = {
      Academics: 'الدراسة', Exams: 'امتحانات', 'Daily Scores': 'درجات يومية', Targets: 'أهداف', Attendance: 'الحضور', Timetable: 'المواعيد',
      Leaves: 'الإجازات', Admissions: 'التسجيل', 'Academic Query': 'سؤال', Finance: 'الفلوس', 'Payment Proof': 'إيصال دفع', Complaints: 'الشكاوى',
      Announcement: 'إعلان', Wallet: 'المحفظة', Excuse: 'عذر', Schedule: 'المواعيد', Certificate: 'شهادة', Report: 'تقرير', 'Next level': 'المستوى الجاي',
      Passport: 'الباسبور', Profile: 'البروفايل', 'Year recap': 'ملخص السنة', 'Session report': 'تقرير الحصة', 'Well done': 'برافو', 'Your opinion': 'رأيك',
      Birthday: 'عيد ميلاد', Birthdays: 'أعياد ميلاد', 'Follow-up': 'متابعة', Summary: 'ملخص', Renewal: 'التجديد', 'Your message': 'رسالتك', Escalated: 'متصعّدة',
      Homework: 'الواجب', 'To grade': 'للتصحيح', Curriculum: 'المنهج', Referral: 'الترشيح', General: 'عام', Bookings: 'الحجوزات', Tasks: 'المهام', Customers: 'العملاء', 'Waiting list': 'قايمة الانتظار', Welcome: 'ترحيب',
    }
    return (
      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${config.className}`}>
        {(ar && AR_LABEL[config.label]) || config.label}
      </span>
    )
  }

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'LEAVE_APPROVED':
      case 'ADMISSION_APPROVED':
      case 'COMPLAINT_RESOLVED':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 flex-shrink-0">
            <Check className="h-4.5 w-4.5" strokeWidth={3} />
          </span>
        )
      case 'LEAVE_REJECTED':
      case 'ADMISSION_DECLINED':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-50 text-rose-600 flex-shrink-0">
            <X className="h-4.5 w-4.5" strokeWidth={3} />
          </span>
        )
      case 'QUERY_RECEIVED':
      case 'QUERY_ANSWERED':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-600 flex-shrink-0">
            <MessageSquare className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
      case 'FEE_INVOICE_GENERATED':
      case 'FEE_OVERDUE':
      case 'FEE_REMINDER':
      case 'FEE_STATUS_UPDATE':
      case 'FEE_UPDATE':
      case 'PROOF_RECEIVED':
      case 'PROOF_APPROVED':
      case 'PROOF_REJECTED':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-50 text-amber-600 flex-shrink-0">
            <AlertCircle className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
      case 'RESULT_PUBLISHED':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 flex-shrink-0">
            <GraduationCap className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
      case 'ATTENDANCE_ALERT':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-50 text-rose-600 flex-shrink-0">
            <AlertOctagon className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
      case 'TIMETABLE_CHANGE':
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-50 text-purple-600 flex-shrink-0">
            <CalendarClock className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
      default:
        return (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-50 text-slate-600 flex-shrink-0">
            <Info className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
        )
    }
  }

  const formatTimeAgo = (dateStr: string) => {
    try {
      const now = new Date()
      const past = new Date(dateStr)
      const diffMs = now.getTime() - past.getTime()
      const diffMins = Math.floor(diffMs / 60000)
      if (diffMins < 1) return ar ? 'دلوقتي' : 'Just now'
      if (diffMins < 60) return ar ? `من ${arCount(diffMins, AR_NOUN.minute)}` : `${diffMins}m ago`
      const diffHours = Math.floor(diffMins / 60)
      if (diffHours < 24) return ar ? `من ${arCount(diffHours, AR_NOUN.hour)}` : `${diffHours}h ago`
      const diffDays = Math.floor(diffHours / 24)
      if (diffDays === 1) return ar ? 'امبارح' : 'Yesterday'
      if (diffDays < 7) return ar ? `من ${diffDays} أيام` : `${diffDays}d ago`
      return past.toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'short', day: 'numeric' })
    } catch {
      return ''
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className="relative p-2 rounded-lg hover:bg-gray-100 transition-colors"
        aria-label={L('Notifications', 'التنبيهات')}
      >
        <Bell className="w-5 h-5 text-gray-600" />
        {unreadCount > 0 && (
          <span
            className="absolute top-0.5 right-0.5 bg-red-500 text-white text-[9px] font-extrabold w-4 h-4 rounded-full flex items-center justify-center leading-none"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
          <div
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150 fixed inset-x-2 top-16 sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-[440px] bg-white border border-slate-200 rounded-2xl shadow-xl z-[9999] overflow-hidden"
          >
            <div className="flex flex-col border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
                <span className="font-bold text-sm text-slate-800">{ar ? 'الإشعارات' : 'Notifications'}</span>
                {unreadInbox > 0 && (
                  <button disabled={markAllMutation.isPending}
                    onClick={() => markAllMutation.mutate()}
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 transition-colors hover:underline"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {ar ? 'تعليم الكل كمقروء' : 'Mark all read'}
                  </button>
                )}
              </div>

              <div className="flex gap-4 px-4 border-t border-slate-100/50 pt-1">
                <button
                  onClick={() => setActiveTab('inbox')}
                  className={`py-2 text-xs font-semibold border-b-2 transition-all relative ${
                    activeTab === 'inbox'
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Inbox className="w-3.5 h-3.5" />
                    {ar ? 'الوارد' : 'Inbox'}
                    {unreadInbox > 0 && (
                      <span className="bg-indigo-600 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                        {unreadInbox}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  onClick={() => setActiveTab('archive')}
                  className={`py-2 text-xs font-semibold border-b-2 transition-all relative ${
                    activeTab === 'archive'
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5" />
                    {ar ? 'الأرشيف' : 'Archive'}
                    {readNotifications.length > 0 && (
                      <span className="bg-slate-200 text-slate-600 text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                        {readNotifications.length}
                      </span>
                    )}
                  </span>
                </button>
              </div>
            </div>

            <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
              {displayedNotifications.length === 0 ? (
                <div className="py-12 text-center px-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-50 text-slate-400 mx-auto mb-3">
                    {activeTab === 'inbox' ? <Inbox className="w-5 h-5" /> : <Archive className="w-5 h-5" />}
                  </div>
                  <p className="text-sm font-semibold text-slate-700">
                    {activeTab === 'inbox' ? (ar ? 'مفيش إشعارات جديدة' : 'Your inbox is clear') : (ar ? 'مفيش إشعارات قديمة' : 'No archived alerts')}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {activeTab === 'inbox'
                      ? (ar ? 'كله اتقرا. الإشعارات الجديدة هتظهر هنا.' : 'You are all caught up. New messages will appear here.')
                      : (ar ? 'الإشعارات اللي اتقرت بتتنقل هنا.' : 'Read notifications will be archived here.')}
                  </p>
                </div>
              ) : (
                <>
                  {displayedNotifications.map(n => (
                    <div
                      key={n.id}
                      className={`flex gap-3 px-4 py-3.5 transition-colors border-l-[3px] ${
                        n.isRead
                          ? 'border-transparent bg-white hover:bg-slate-50/50'
                          : 'border-indigo-600 bg-indigo-50/10 hover:bg-indigo-50/20'
                      }`}
                    >
                      {getNotifIcon(n.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {getCategoryBadge(n.type)}
                              {!n.isRead && (
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 flex-shrink-0 animate-pulse" />
                              )}
                            </div>
                            <p className={`text-[13px] leading-snug break-words mt-0.5 ${!n.isRead ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>
                              {ar && n.titleAr ? daysInWords(n.titleAr) : n.title}
                            </p>
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap flex-shrink-0 mt-0.5">
                            {formatTimeAgo(n.createdAt)}
                          </span>
                        </div>
                        <p className={`text-xs mt-1.5 leading-relaxed whitespace-pre-wrap break-words ${!n.isRead ? 'text-slate-700 font-normal' : 'text-slate-500 font-normal'}`}>
                          {ar && n.titleAr ? daysInWords(n.messageAr || n.message) : n.message}
                        </p>
                        {/* S591: the notification opens the thing itself (one rule with the phone notification: lib/notifications/links.ts) */}
                        {(() => {
                          const href = notificationHref(n.type, n.relatedId, bellRole)
                          if (!href) return null
                          return (
                            <button disabled={markOneMutation.isPending} type="button"
                              onClick={() => { if (!n.isRead) markOneMutation.mutate(n.id); setOpen(false); router.push(href) }}
                              className="mt-1.5 mr-3 inline-flex min-h-8 items-center gap-1 rounded-lg bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                              {ar ? 'افتح' : 'Open'} ›
                            </button>
                          )
                        })()}
                        {!n.isRead && (
                          <button disabled={markOneMutation.isPending}
                            onClick={() => markOneMutation.mutate(n.id)}
                            className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold mt-2.5 inline-flex items-center gap-1 transition-colors hover:underline"
                          >
                            {ar ? 'علّمه مقروء' : 'Mark as read'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
      )}
    </div>
  )
}
