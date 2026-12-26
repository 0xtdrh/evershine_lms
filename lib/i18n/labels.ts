/**
 * Stored English labels shown in the screen language (final test 18/11). Pure; the screens call them with L().
 * Invoice titles are stored as "<Course> — <Level> — Month 2"; invoice statuses are enum codes (ISSUED…).
 */

export const INVOICE_STATUS: Record<string, { en: string; ar: string }> = {
  DRAFT: { en: 'Draft', ar: 'مسودة' },
  ISSUED: { en: 'Not paid yet', ar: 'لسه مادفعتش' },
  UNPAID: { en: 'Not paid yet', ar: 'لسه مادفعتش' },
  PARTIALLY_PAID: { en: 'Partly paid', ar: 'مدفوعة جزئيًا' },
  PARTIAL: { en: 'Partly paid', ar: 'مدفوعة جزئيًا' },
  PAID: { en: 'Paid', ar: 'مدفوعة' },
  OVERDUE: { en: 'Overdue', ar: 'متأخرة' },
  CANCELLED: { en: 'Cancelled', ar: 'ملغية' },
  PENDING: { en: 'Waiting', ar: 'مستنية' },
}

export function invoiceStatusText(status: string | null | undefined, lang: 'en' | 'ar'): string {
  if (!status) return ''
  return INVOICE_STATUS[status]?.[lang] ?? status.toLowerCase().replace(/_/g, ' ')
}

/** "NovaBuilders — Level 2 — Month 1" → "NovaBuilders — المستوى 2 — الشهر 1" in Arabic (names of courses stay as they are). */
export function cycleLabel(text: string | null | undefined, lang: 'en' | 'ar'): string {
  const t = text ?? ''
  if (lang === 'en') return t
  return t.replace(/\bMonth\s+(\d+)\b/gi, 'الشهر $1').replace(/\bLevel\s+(\d+)\b/g, 'المستوى $1').replace(/\(recorded\)/gi, '(كورس مسجّل)')
}

/** The month saved on a salary slip («December 2026» or «ديسمبر 2026», as whoever made it typed) in the screen's language. */
export function payMonthName(month: string | null | undefined, lang: 'en' | 'ar'): string {
  const t = (month ?? '').trim(), [, name, year] = t.match(/^(\S+)\s+(\d{4})$/) ?? []
  const i = PAY_MONTHS.findIndex((m) => m.some((x) => x.toLowerCase() === name?.toLowerCase()))
  return i < 0 ? t : `${PAY_MONTHS[i][lang === 'ar' ? 1 : 0]} ${year}`
}
const PAY_MONTHS = [['January', 'يناير'], ['February', 'فبراير'], ['March', 'مارس'], ['April', 'أبريل'], ['May', 'مايو'], ['June', 'يونيو'], ['July', 'يوليو'], ['August', 'أغسطس'], ['September', 'سبتمبر'], ['October', 'أكتوبر'], ['November', 'نوفمبر'], ['December', 'ديسمبر']]

/** Weekday names (0 = Sunday), Egyptian spelling — one list for the server and the screens (dayName in lib/i18n/client). */
export const WEEKDAY = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ar: ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'],
} as const
