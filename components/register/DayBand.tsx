'use client'

/** «When suits you?»: the days + the time of day (registration, the waiting list card, the answer to a seat). */

import { dayName, L, useI18n } from '@/lib/i18n/client'
import { BAND_TEXT, BANDS, type Band } from '@/lib/register/wish'

export interface DayBandValue { days: number[]; band: Band | null }
export const isFull = (v: DayBandValue): v is { days: number[]; band: Band } => v.days.length > 0 && !!v.band

export function DayBand({ value: v, onChange }: { value: DayBandValue; onChange: (v: DayBandValue) => void }) {
  useI18n()
  const chip = (on: boolean) => `min-h-11 rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={L('Days', 'الأيام')}>
        {[6, 0, 1, 2, 3, 4, 5].map((d) => <button key={d} type="button" aria-pressed={v.days.includes(d)} onClick={() => onChange({ ...v, days: v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d] })} className={chip(v.days.includes(d))}>{dayName(d)}</button>)}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={L('Time', 'الوقت')}>
        {BANDS.map((b) => <button key={b} type="button" aria-pressed={v.band === b} onClick={() => onChange({ ...v, band: b })} className={chip(v.band === b)}>{L(BAND_TEXT[b].en, BAND_TEXT[b].ar)}</button>)}
      </div>
    </>
  )
}
