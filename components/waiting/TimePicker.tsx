'use client'

/** A weekly time typed by the desk: day + hour, one row per session. */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { compactSlots } from '@/lib/groups/slot-text'
import type { TimeSlot } from '@/lib/waiting/times-rules'

const field = 'h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm'

/** `done` = the button that uses the whole time; without it every change is sent by onChange. */
export function TimePicker({ label, done, onDone, onChange }: { label: string; done?: string; onDone?: (s: TimeSlot[]) => void; onChange?: (s: TimeSlot[]) => void }) {
  const { dir } = useI18n()
  const [slots, setSlots] = useState<TimeSlot[]>([])
  const [day, setDay] = useState('6')
  const [time, setTime] = useState('17:00')
  const set = (s: TimeSlot[]) => { setSlots(s); onChange?.(s) }
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3">
      <p className="text-sm font-medium">{label}{slots.length > 0 && `: ${compactSlots(slots, dayName, dir === 'rtl')}`}</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label={L('Day', 'اليوم')} className={field} value={day} onChange={(e) => setDay(e.target.value)}>{[6, 0, 1, 2, 3, 4, 5].map((i) => <option key={i} value={i}>{dayName(i)}</option>)}</select>
        <input aria-label={L('Time', 'الساعة')} type="time" step={900} className={field} value={time} onChange={(e) => setTime(e.target.value)} />
        <Button size="sm" variant="outline" className="h-11" disabled={!time} onClick={() => set([...slots.filter((s) => s.dayOfWeek !== Number(day)), { dayOfWeek: Number(day), time }])}>{L('Add', 'ضيف')}</Button>
        {slots.length > 0 && <Button size="sm" variant="ghost" className="h-11" onClick={() => set([])}>{L('Clear', 'امسح')}</Button>}
        {done && slots.length > 0 && <Button size="sm" className="h-11" onClick={() => onDone?.(slots)}>{done}</Button>}
      </div>
    </div>
  )
}
