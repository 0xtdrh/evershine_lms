/**
 * Money and dates on screens that follow the language switch (final test wave 2, 12/12).
 * Arabic: «1,500.00 ج.م» and «11 ديسمبر 2026» with LATIN digits in Cairo time (owner rule); English keeps the old look.
 * The server / PDF helpers in lib/utils stay English on purpose.
 */
import { L } from '@/lib/i18n/client'
import { formatCurrency as moneyEn, formatDate as dateEn } from '@/lib/utils'

export function formatMoneyL(n?: number | string | null): string {
  const v = moneyEn(n)
  if (!v || L('en', 'ar') !== 'ar') return v
  const num = typeof n === 'number' ? n : parseFloat(String(n))
  return `${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م`
}

/** Short amount, no forced decimals: «800 ج.م» / «EGP 800» (the number first in Arabic, like the rest of the system). */
export const egp = (n?: number | string | null): string => {
  const v = (Number(n ?? 0) || 0).toLocaleString('en-US')
  return L(`EGP ${v}`, `${v} ج.م`)
}

export function formatDateL(d?: string | Date | null): string {
  if (!d || L('en', 'ar') !== 'ar') return dateEn(d)
  const dt = d instanceof Date ? d : new Date(d)
  return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
}
