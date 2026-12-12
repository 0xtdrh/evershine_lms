'use client'

/**
 * S878 (12/12): birth date as day / month / year lists in Arabic — the same picker as the register page.
 * The browser's own date field showed «mm/dd/yyyy» in English on a parent's phone.
 * value / onChange use «YYYY-MM-DD» ('' until all three parts make a real day).
 */

import { useEffect, useState } from 'react'
import { L } from '@/lib/i18n/client'

const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** «YYYY-MM-DD» when the three parts are a real day, else null. */
export function joinDate(d: number, m: number, y: number): string | null {
  if (!d || !m || !y) return null
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function BirthDateSelect({ value, onChange, className, minAge = 3, years = 60 }: { value: string; onChange: (v: string) => void; className?: string; minAge?: number; years?: number }) {
  const split = (v: string) => { const [y, m, d] = (v || '').split('-'); return { d: d ? String(Number(d)) : '', m: m ? String(Number(m)) : '', y: y || '' } }
  const [p, setP] = useState(() => split(value))
  // a value set from outside (e.g. the form was reset) wins
  useEffect(() => { if (value && value !== joinDate(Number(p.d), Number(p.m), Number(p.y))) setP(split(value)); if (!value && joinDate(Number(p.d), Number(p.m), Number(p.y))) setP({ d: '', m: '', y: '' }) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: 'd' | 'm' | 'y', v: string) => { const n = { ...p, [k]: v }; setP(n); onChange(joinDate(Number(n.d), Number(n.m), Number(n.y)) ?? '') }
  const cls = className ?? 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
  const top = new Date().getFullYear() - minAge
  return (
    <div>
      <div className="grid grid-cols-[1fr_1.4fr_1.2fr] gap-2" dir="ltr">
        <select aria-label={L('Day', 'اليوم')} className={cls} value={p.d} onChange={(e) => set('d', e.target.value)}><option value="">{L('Day', 'يوم')}</option>{Array.from({ length: 31 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</select>
        <select aria-label={L('Month', 'الشهر')} className={cls} value={p.m} onChange={(e) => set('m', e.target.value)}><option value="">{L('Month', 'شهر')}</option>{MONTHS_EN.map((mo, n) => <option key={n} value={n + 1}>{L(mo, MONTHS_AR[n])}</option>)}</select>
        <select aria-label={L('Year', 'السنة')} className={cls} value={p.y} onChange={(e) => set('y', e.target.value)}><option value="">{L('Year', 'سنة')}</option>{Array.from({ length: years }, (_, n) => top - n).map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </div>
      {p.d && p.m && p.y && !joinDate(Number(p.d), Number(p.m), Number(p.y)) && <p className="mt-1 text-xs text-rose-600">{L('This day does not exist', 'اليوم ده مش موجود')}</p>}
    </div>
  )
}
