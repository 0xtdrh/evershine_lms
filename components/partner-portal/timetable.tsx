'use client'
/**
 * S2408 (owner 24/12): the term timetable in the partner portal — the coming sessions of every group until the term ends,
 * grouped by week. Print = a PDF with both logos (browser print); «Add to calendar» = an .ics file for the phone / Outlook.
 */
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Download, Printer } from 'lucide-react'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { get, portalUrl, dayText } from './bits'

interface Row { groupId: string; group: string; course: string | null; level: string | null; place: string; date: string; time: string; minutes: number; cancelled: boolean; session: number | null; total: number; extra: boolean; online: boolean }
interface Data { partner: string; from: string; to: string; sessions: Row[]; logo: string | null }

/** Saturday-first weeks (the school week in Egypt starts on Saturday). */
function weekOf(d: string) {
  const t = new Date(`${d}T12:00:00Z`)
  const back = (t.getUTCDay() + 1) % 7
  return new Date(t.getTime() - back * 86_400_000).toISOString().slice(0, 10)
}

export function TimetableView({ as, back }: { as: string | null; back: () => void }) {
  const { locale } = useI18n()
  const q = useQuery({ queryKey: ['pp-timetable', as], queryFn: () => get<Data>('/api/partner-portal/timetable', as) })
  if (q.isLoading) return <p className="py-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  if (q.error || !q.data) return <p className="text-sm text-rose-600">{(q.error as Error)?.message ?? L('Could not load', 'ماقدرناش نحمّل')}</p>
  const d = q.data
  const weeks = new Map<string, Row[]>()
  for (const r of d.sessions) weeks.set(weekOf(r.date), [...(weeks.get(weekOf(r.date)) ?? []), r])
  const live = d.sessions.filter((r) => !r.cancelled).length
  return (
    <div className="space-y-3" data-testid="pp-timetable">
      <button type="button" onClick={back} className="text-sm text-blue-700 hover:underline print:hidden">{L('← Groups', '→ الجروبات')}</button>
      <div className="hidden items-center justify-between gap-3 border-b border-slate-300 pb-2 print:flex">
        <img src="/brand/bglogo.png" alt="TechNova" className="h-12 w-auto" />
        <p className="text-sm font-bold text-slate-900">{L('Term timetable', 'جدول الترم')} · {d.partner}</p>
        {d.logo ? <img src={d.logo} alt="" className="h-12 w-auto" /> : <span />}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><CalendarDays className="h-5 w-5 text-blue-600" />{L('Term timetable', 'جدول الترم')}</h2>
          <p className="text-xs text-slate-500">{dayText(d.from, locale)} – {dayText(d.to, locale)} · {L(`${live} session(s)`, arCount(live, AR_NOUN.session))}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"><Printer className="h-4 w-4" />{L('Print / PDF', 'اطبع / PDF')}</button>
          <a href={portalUrl('/api/partner-portal/timetable?format=ics', as)} className="inline-flex h-10 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white" data-testid="pp-timetable-ics"><Download className="h-4 w-4" />{L('Add to calendar', 'ضيفه للتقويم')}</a>
        </div>
      </div>
      {!d.sessions.length ? <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('No sessions planned until the end of the term.', 'مفيش حصص متخططة لحد آخر الترم.')}</p> : (
        [...weeks.entries()].map(([w, rows]) => (
          <section key={w} className="break-inside-avoid rounded-2xl border border-slate-200 bg-white">
            <h3 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">{L('Week of', 'أسبوع')} {dayText(w, locale)}</h3>
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => (
                <li key={`${r.groupId}-${r.date}-${r.time}`} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm ${r.cancelled ? 'text-slate-400 line-through' : ''}`}>
                  <span className="min-w-0">
                    <b className="text-slate-900">{dayName(new Date(`${r.date}T12:00:00Z`).getUTCDay())} {dayText(r.date, locale)}</b> · <span dir="ltr">{r.time}</span>
                    <span className="block truncate text-xs text-slate-500">{[r.group, r.course, r.place].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-600">
                    {r.cancelled ? L('Cancelled', 'اتلغت') : r.extra ? L('Makeup session', 'حصة تعويض') : r.session ? L(`Session ${r.session} of ${r.total}`, `حصة ${r.session} من ${r.total}`) : ''}
                    {r.online && !r.cancelled ? ` · ${L('online', 'أونلاين')}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
