'use client'

/**
 * S1032 (test 15/12): the browser's own month box shows «December 2026» in the browser's language even on the Arabic
 * screen. This picker lists the months in the screen's language («ديسمبر 2026») with Latin digits, newest first.
 * Drop-in for <Input type="month">: value / onChange give «YYYY-MM».
 */
import { useMemo } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'

const shift = (ym: string, by: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** the months to offer, newest first: from `max` (else 12 months ahead) back to `min` (else 36 months back); the value is always in */
export function monthOptions(value: string, today: string, min?: string, max?: string): string[] {
  const top = max || shift(today, 12)
  const bottom = min || shift(today, -36)
  const out: string[] = []
  for (let ym = top; ym >= bottom && out.length < 200; ym = shift(ym, -1)) out.push(ym)
  if (/^\d{4}-\d{2}$/.test(value) && !out.includes(value)) { out.push(value); out.sort().reverse() }
  return out
}

/** «2026-09» → «سبتمبر 2026» / «September 2026» (short = month only, «سبتمبر»). Bad input comes back as it was. */
export function monthName(ym: string, ar: boolean, short = false): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym
  return new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', ...(short ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(new Date(`${ym}-15T12:00:00Z`))
}

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Salary slips keep their month as English text («November 2026», read by the server with Date). ym → that text. */
export function slipMonthText(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym)
  return m ? `${EN_MONTHS[Number(m[2]) - 1]} ${m[1]}` : ym
}

/** «November 2026» → «2026-11» (null when it is not that shape, e.g. an old free-text value). */
export function ymOfMonthText(text: string): string | null {
  const m = /^([A-Za-z]+)\s+(\d{4})$/.exec((text ?? '').trim())
  if (!m) return null
  const i = EN_MONTHS.findIndex((x) => x.toLowerCase().startsWith(m[1].toLowerCase().slice(0, 3)))
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, '0')}`
}

export function MonthInput({ value, onChange, min, max, className, ...rest }: {
  value: string; onChange: (ym: string) => void; min?: string; max?: string; className?: string; 'aria-label'?: string; id?: string
}) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const options = useMemo(() => monthOptions(value, cairoToday().slice(0, 7), min, max), [value, min, max])
  const fmt = useMemo(() => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), [ar])
  return (
    <select
      {...rest}
      aria-label={rest['aria-label'] ?? L('Month', 'الشهر')}
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value)}
      className={`rounded-md border border-slate-200 bg-white px-2 text-sm ${className ?? 'h-9 w-40'}`}
    >
      {!value && <option value="">{L('Choose a month', 'اختار الشهر')}</option>}
      {options.map((ym) => <option key={ym} value={ym}>{fmt.format(new Date(`${ym}-01T00:00:00Z`))}</option>)}
    </select>
  )
}
