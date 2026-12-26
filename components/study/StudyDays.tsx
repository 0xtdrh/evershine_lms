'use client'

/** S2795: a square for each day of the last 12 weeks — the greener, the more he studied. A tap says what happened that day. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import type { DayCell, StudyBoard } from '@/lib/study/rules'

const TONE = ['bg-slate-100', 'bg-emerald-200', 'bg-emerald-400', 'bg-emerald-600'] as const
const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
export const studyTime = (m: number) => (m < 60 ? L(`${m} min`, arCount(m, AR_NOUN.minute)) : L(`${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim(), `${arCount(Math.floor(m / 60), AR_NOUN.hour)}${m % 60 ? ` و${arCount(m % 60, AR_NOUN.minute)}` : ''}`))
const said = (c: DayCell) => [c.session && L('came to the session', 'حضر الحصة'), c.minutes > 0 && L(`${studyTime(c.minutes)} on the platform`, `${studyTime(c.minutes)} على المنصة`)].filter(Boolean).join(L(' · ', ' · ')) || L('nothing that day', 'مفيش حاجة في اليوم ده')

export function StudyBoardView({ b }: { b: StudyBoard }) {
  const [open, setOpen] = useState<DayCell | null>(null)
  return (
    <div className="space-y-3 text-sm">
      <div className="grid grid-cols-3 gap-2 text-center">
        {([[b.days, L('study days', 'أيام مذاكرة')], [b.sessions, L('sessions', 'حصص حضرها')], [studyTime(b.minutes), L('on the platform', 'على المنصة')]] as const).map(([v, t]) => <div key={t} className="rounded-xl bg-slate-50 p-2"><b className="block text-base text-slate-900">{v}</b><span className="text-xs text-slate-600">{t}</span></div>)}
      </div>
      <div className="mx-auto grid max-w-sm grid-flow-col grid-rows-7 gap-1" role="group" aria-label={L('Study days, the last 12 weeks', 'أيام المذاكرة، آخر 12 أسبوع')}>
        {b.cells.map((c) => c.future ? <span key={c.day} className="aspect-square" /> : (
          <button key={c.day} type="button" onClick={() => setOpen(c)} aria-label={`${dayText(c.day)}: ${said(c)}`} aria-pressed={open?.day === c.day}
            className={`aspect-square rounded ${TONE[c.level]} ${open?.day === c.day ? 'ring-2 ring-indigo-600' : ''}`} />
        ))}
      </div>
      <p className="min-h-5 text-center text-xs text-slate-700" aria-live="polite">{open ? `${dayText(open.day)}: ${said(open)}` : L(`This week: ${b.week} day(s). Tap a square to see the day.`, `الأسبوع ده: ${arCount(b.week, AR_NOUN.day)}. دوس على أي مربع تشوف اليوم.`)}</p>
      <p className="flex items-center justify-center gap-1 text-xs text-slate-500">{L('less', 'أقل')}{TONE.map((t) => <span key={t} className={`h-3 w-3 rounded ${t}`} />)}{L('more', 'أكتر')}</p>
    </div>
  )
}

export function StudyDays({ studentId }: { studentId: string }) {
  const { data } = useQuery({ queryKey: ['study-days', studentId], queryFn: () => fetchApi<StudyBoard>(`/api/students/${studentId}/study-days`), retry: false })
  if (!data?.days) return null
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="study-days">
      <h2 className="text-sm font-bold text-slate-900">📅 {L('Study days', 'أيام المذاكرة')} <span className="font-normal text-slate-500">· {L('last 12 weeks', 'آخر 12 أسبوع')}</span></h2>
      <StudyBoardView b={data} />
    </section>
  )
}
