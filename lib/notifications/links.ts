/**
 * S591 (owner 9/12, parent piece 4): a notification opens the thing itself — the invoice list, the «continuing?» question,
 * the rating, the session report, the child's sessions / level / profile tab — not just the home page.
 * ONE pure rule used by the bell (layout-client) and the phone notification (lib/push/rules.ts urlFor).
 * Tests: tests/notification-links.test.ts.
 */

const FAMILY = new Set(['PARENT', 'GUARDIAN'])
const DECIDERS = new Set(['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'])
const WAITS = new Set(['TREASURY_APPROVAL', 'DISCOUNT_APPROVAL', 'DISCOUNT_REQUEST', 'REFUND_REQUEST', 'EXCUSE_PENDING', 'PAYMENT_VOID_REQUEST'])

const CHILD = (tab: 'sessions' | 'level' | 'profile') => `/dashboard/my-children?tab=${tab}`

const FAMILY_SESSIONS = ['ATTENDANCE_ABSENT', 'SESSION_MARKS', 'ATTENDANCE_LATE', 'EXCUSE_DECIDED', 'SESSION_CANCELLED', 'SESSION_SUBSTITUTE', 'INSTRUCTOR_CHANGED', 'HOLIDAY',
  'MAKEUP_SESSION', 'SESSION_MODE', 'PERFECT_ATTENDANCE', 'SCHEDULE_PERIOD', 'ONE_TO_ONE_SESSION', 'ONE_TO_ONE_BOOKED']
const FAMILY_LEVEL = ['RESULT_PUBLISHED', 'REPORT_READY', 'ASSIGNMENT_NEW', 'ASSIGNMENT_DUE', 'ASSIGNMENT_GRADED', 'LESSON_OPENED', 'LESSONS_OPEN',
  'PLATFORM_INACTIVE', 'BUILD_PHOTO_REVIEWED']
const FAMILY_PROFILE = ['SESSION_PHOTOS', 'INCIDENT_FAMILY', 'PICKUP', 'PICKUP_LATE', 'ID_CARD_FAMILY', 'PROFILE_UPDATE', 'PROFILE_RECAP']
const FAMILY_MONEY = ['INVOICE_NEW', 'INSTALLMENT_DUE', 'PAYMENT_VOIDED', 'LOW_BALANCE', 'REFUND_DONE']

/** Where a notification opens for this role; null = it has no page of its own (the bell keeps it). */
export function notificationHref(type: string, relatedId: string | null | undefined, role: string | null | undefined): string | null {
  const id = relatedId ? encodeURIComponent(relatedId) : ''
  // shared by everybody who receives them
  if (type === 'SESSION_REPORT' && id) return `/reports/session/${id}`
  if (type === 'ANNOUNCEMENT' || type === 'BULK_MESSAGE') return '/dashboard/announcements'
  if (type === 'COMPLAINT_UPDATE') return '/dashboard/complaints'
  if (type === 'CERTIFICATE_ISSUED') return '/dashboard/certificates'
  if (type === 'CERT_APPROVAL_WAITING') return '/dashboard/certificates/manage?tab=approve'
  if (type === 'STUDENT_PAPER') return '/dashboard/my-children?tab=profile&open=papers'
  if (type === 'STAFF_CERTIFICATE') return role === 'TEACHER' ? '/dashboard/my-certificates' : '/dashboard/certificates/manage?tab=staff'
  if (type === 'PASSPORT_STAMP') return '/dashboard/passport'
  if (type === 'EVENT_UPDATE' || type === 'EVENT_INVITE') return '/dashboard/events'
  if (type === 'EVENT_BOOKING') return id ? `/dashboard/events?id=${id}` : '/dashboard/events'
  if (type === 'GROUP_GATHERING_STAFF') return '/dashboard/incomplete-groups'
  if (type === 'GROUP_LOSS') return id ? `/dashboard/groups?group=${id}` : '/dashboard/profitability#risk'
  // S2799: who decides goes to the one list; who only asked keeps the page of his request
  if (role && DECIDERS.has(role) && WAITS.has(type)) return '/dashboard/approvals'
  if (type === 'DISCOUNT_APPROVAL') return '/dashboard/discounts?tab=requests'
  if (type === 'BRANCH_EXPENSES') return '/dashboard/accountant/expenses'
  if (type === 'INCIDENT_NEW') return id ? `/dashboard/incidents?id=${id}` : '/dashboard/incidents'
  if (type === 'INCIDENT_PARTNER') return '/partner?s=requests'
  if (type === 'SCHOOLS_WEEKLY') return '/dashboard/schools/board'
  if (type === 'OWNER_DIGEST') return '/dashboard/owner-board'
  if (type === 'GROUP_ATTENDANCE_HELP') return id ? `/dashboard/groups?group=${id}` : '/dashboard/groups'
  if (type === 'APPROVAL_ABOVE') return /^(PaySheet|SalarySlip|StaffAdvance):/.test(relatedId ?? '') ? '/dashboard/payroll' : '/dashboard/approvals'
  if (type === 'TEACHER_WEEK') return '/dashboard/education'
  if (type === 'TEAM_MONTH') return id === 'BRANCH' ? '/dashboard/business-growth' : '/dashboard/my-file?tab=work'
  if (type === 'STUDENT_MONTH') return '/dashboard/profile?tab=journey'
  if (type === 'QUALITY_VISIT') return '/dashboard/my-file?tab=work'
  if (type === 'STAFF_DEPUTY') return '/dashboard/my-file?tab=time'
  if (type === 'PAYROLL') return '/dashboard/payroll?tab=deals'
  if (type === 'MAKEUP_GUEST') return role === 'TEACHER' ? '/dashboard/teacher/attendance' : '/dashboard/attendance/sections'
  if (type === 'LIVE_STARTED') return '/live'
  if (type === 'TEST_RESULT') return id ? `/t/r/${id}` : null
  if (type === 'NOVA_RANK' || type === 'NOVA_CHALLENGE' || type === 'NOVA_BADGE' || type === 'NOVA_STORE') return '/dashboard'
  if (type === 'TEAM_DAY_OFF') return '/dashboard/schedule'
  if (type === 'LESSON_RED') return id ? `/dashboard/lesson-quality?live=${id}` : '/dashboard/lesson-quality'
  if (type === 'COURSE_WORDS') return role === 'STUDENT' ? '/dashboard' : '/dashboard/parent-home?sheet=rating'
  if (type === 'LESSON_ASK' || type === 'LESSON_ASK_MANY') return `/dashboard/lesson-questions${type === 'LESSON_ASK_MANY' ? '?tab=most' : ''}`
  if (type === 'LESSON_ANSWER') return id ? `/dashboard/my-lessons/${id}` : '/dashboard/my-lessons'
  if (type === 'PRACTICE_HOME') return role === 'STUDENT' ? '/dashboard/my-lessons' : CHILD('sessions')
  if (type === 'WEEKLY_CHECKIN') return '/dashboard/work?tab=week'
  if (type === 'WEEKLY_MEETING') return '/dashboard/work?tab=meetings'
  if (type === 'FRIDAY_BOARD') return '/dashboard/owner-board?tab=week'
  if (type === 'GUIDE_ALERT') return '/dashboard/week-file?tab=alerts'
  if (type === 'KIT_RENT') return CHILD('sessions')
  if (type === 'INVENTORY_ALERT') return '/dashboard/inventory'
  if (type === 'WORK_TASK' || type === 'WORK_TASK_LATE') return '/dashboard/work' // S2117 (23/12): «new tasks for you today» opens the tasks
  if (type === 'DAILY_REMIND') return '/dashboard/daily'
  if (type === 'DAILY_TRIAL_END') return '/dashboard/daily/family'
  if (type === 'DAILY_MONTH') return '/dashboard/daily?tab=report'
  if (type === 'WHATSAPP_REPLY') return '/dashboard/whatsapp?tab=inbox'
  if (type === 'WHATSAPP_LIMIT') return '/dashboard/whatsapp?tab=settings'
  // S2677: a payslip of my own opens my page; the people who make the slips keep the list
  if (type.startsWith('SALARY')) return role === 'TEACHER' ? '/dashboard/teacher/salary' : type === 'SALARY_SLIP_ISSUED' || (role && ['SECRETARY', 'BRANCH_MANAGER', 'MARKETING'].includes(role)) ? '/dashboard/my-salary' : '/dashboard/accountant/salary-slips'
  if (type === 'SUBSTITUTE_DROPPED') return '/dashboard/absence-requests?status=APPROVED'
  if (type === 'SUBSTITUTE_CANCELLED') return '/dashboard/teacher/my-substitutions'

  if (role && FAMILY.has(role)) {
    if (type === 'INVOICE_DUE_SOON' || type === 'LESSONS_LOCK') return id ? `/dashboard/fees?pay=${id}` : '/dashboard/fees'
    if (FAMILY_MONEY.includes(type)) return '/dashboard/fees'
    if (type === 'WALLET_PAYMENT') return id ? `/receipts/${id}` : '/dashboard/fees'
    if (type === 'NEXT_MONTH_MONEY' || type === 'RENEWAL_REQUEST') return '/dashboard/parent-home?sheet=renewal'
    if (type === 'FEEDBACK_REQUEST') return '/dashboard/parent-home?sheet=rating'
    if (type === 'WEEKLY_DIGEST') return id ? `/dashboard/week?w=${id}` : '/dashboard/week'
    if (type === 'GROUP_GATHERING' || type === 'WAITING_POLL' || type === 'WAITING_LIST') return '/dashboard/parent-home' // the seat offer / «the seat is kept» are there
    if (FAMILY_SESSIONS.includes(type)) return CHILD('sessions')
    if (FAMILY_LEVEL.includes(type)) return CHILD('level')
    if (FAMILY_PROFILE.includes(type)) return CHILD('profile')
    return null
  }
  if (role === 'STUDENT') {
    if (type === 'LESSON_OPENED' || type === 'LESSONS_OPEN' || type.startsWith('ASSIGNMENT_') || type === 'PLATFORM_INACTIVE') return '/dashboard/my-lessons'
    return null
  }
  return null
}
