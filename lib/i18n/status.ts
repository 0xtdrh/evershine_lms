/**
 * ONE dictionary for the states a person reads on a screen. Screens printed the database code («PENDING», «ISSUED»,
 * «CASUAL») in the middle of Arabic text (final test 14/12). Unknown code = plain lower-case words, never CODE_NAME.
 * The screen must call `useI18n()` so it re-renders on a language switch. Tests: tests/status-names.test.ts.
 */
import { L } from './client'

export const STATUS_NAMES: Record<string, [en: string, ar: string]> = {
  // why a child left a group (StudentEnrollment.withdrawalReason), shown in the change log (23/12)
  PAYMENT_OVERDUE_WARNING: ['Payment overdue (warning)', 'تنبيه فلوس متأخرة'], UNPAID_AUTO: ['Left for not paying', 'خرج لعدم الدفع'], TRANSFERRED: ['Moved to another group', 'اتنقل لجروب تاني'],
  PENDING: ['Waiting', 'مستني'], UNDER_REVIEW: ['Under review', 'بيتراجع'], APPROVED: ['Approved', 'اتوافق عليه'], REJECTED: ['Rejected', 'اترفض'], DECLINED: ['Declined', 'اترفض'],
  CANCELLED: ['Cancelled', 'اتلغى'], COMPLETED: ['Completed', 'تمّ'], ACTIVE: ['Active', 'شغّال'], ENDED: ['Ended', 'خلص'], EXPIRED: ['Expired', 'انتهى'], USED: ['Used', 'اتستخدم'],
  PENDING_SUBSTITUTE_APPROVAL: ['Waiting for the substitute', 'مستني رد البديل'], CONFIRMED: ['Confirmed', 'اتأكد'],
  DRAFT: ['Draft', 'مسودة'], ISSUED: ['Issued', 'صادرة'], PARTIALLY_PAID: ['Partly paid', 'مدفوع جزء'], PAID: ['Paid', 'مدفوعة'], OVERDUE: ['Late', 'متأخرة'],
  FAILED: ['Failed', 'فشل'], REFUNDED: ['Refunded', 'اتردّ'], VOIDED: ['Voided', 'اتلغى'], POSTED: ['Posted', 'اتنفّذ'], WAIVED: ['Waived', 'اتسامح فيه'], REVERSED: ['Reversed', 'اترجّع'],
  // leaves and applications of the staff
  CASUAL: ['Casual leave', 'إجازة عارضة'], SICK: ['Sick leave', 'إجازة مرضي'], MATERNITY: ['Maternity leave', 'إجازة وضع'], EMERGENCY: ['Emergency leave', 'إجازة طارئة'],
  LEAVE: ['Leave', 'إجازة'], ADVANCE_SALARY: ['Salary advance', 'سلفة'], PROGRESS_UPDATE: ['Progress update', 'متابعة شغل'], OTHER: ['Other', 'حاجة تانية'],
  PRESENT: ['Present', 'حاضر'], ABSENT: ['Absent', 'غايب'], LATE: ['Late', 'متأخر'], EXCUSED: ['Excused', 'بعذر'],
}

export function statusName(code: string | null | undefined): string {
  if (!code) return '—'
  const n = STATUS_NAMES[code]
  return n ? L(n[0], n[1]) : code.toLowerCase().replace(/_/g, ' ')
}

/** The staff working shift in words (the old table was English only). */
export function shiftName(code: string | null | undefined): string {
  if (code === 'MORNING') return L('🌅 Morning', '🌅 صباحي')
  if (code === 'EVENING') return L('🌆 Evening', '🌆 مسائي')
  if (code === 'NIGHT') return L('🌙 Night', '🌙 ليلي')
  return code ?? '—'
}
