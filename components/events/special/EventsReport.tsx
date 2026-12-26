'use client'

/** S1289 — the owner's events report: a month or a year beside the one before; which kind and which template bring students. Prints as it is. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Loader2, PartyPopper, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { cairoToday } from '@/lib/dates/cairo'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { ListEmpty } from '@/components/ui/list-empty'
import type { ReportSum } from '@/lib/events/special-rules'
import { KIND_ICON, KIND_TEXT, dayText, money } from '../labels'

type Two = { en: string; ar: string }
interface Report {
  period: string; before: string; joinDays: number; total: ReportSum; last: ReportSum; byKind: (ReportSum & { key: string })[]; byTemplate: (ReportSum & { key: string; title: Two })[]; months: (ReportSum & { ym: string })[]
  events: { id: string; kind: string; title: Two; date: string; host: string | null; booked: number; came: number; income: number; cost: number; joined: number; rating: number | null; costFrom: string }[]
}
const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', month: 'long', year: 'numeric' })
const move = (p: string, by: number) => { if (p.length === 4) return String(Number(p) + by); const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7) }

function Line({ name, s, href }: { name: string; s: Pick<ReportSum, 'came' | 'booked' | 'income' | 'cost' | 'joined' | 'rating'> & { events?: number }; href?: string }) {
  const left = s.income - s.cost
  const body = <>
    <p className="flex items-start justify-between gap-2"><b className="min-w-0 text-slate-900">{name}</b><span className={`shrink-0 font-semibold ${left >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{left >= 0 ? '+' : '−'}{money(Math.abs(left))}</span></p>
    <p className="text-xs text-slate-600">{s.events !== undefined ? `${L(`${s.events} events`, `${s.events} فعالية`)} · ` : ''}{L(`came ${s.came} of ${s.booked}`, `حضر ${s.came} من ${s.booked}`)} · {L(`in ${money(s.income)}`, `دخل ${money(s.income)}`)} · {L(`cost ${money(s.cost)}`, `تكلفة ${money(s.cost)}`)} · <b className="text-indigo-700">{L(`${s.joined} joined`, `انضم ${s.joined}`)}</b>{s.rating !== null ? ` · ★ ${s.rating}` : ''}</p>
  </>
  const cls = 'block rounded-xl bg-slate-50 px-3 py-2 text-sm break-inside-avoid'
  return href ? <a href={href} className={`${cls} hover:bg-indigo-50`}>{body}</a> : <div className={cls}>{body}</div>
}

export function EventsReport() {
  useI18n()
  const [period, setPeriod] = useState(() => cairoToday().slice(0, 7))
  const { data: r, error } = useQuery({ queryKey: ['events-report', period], queryFn: () => fetchApi<Report>(`/api/events/report?period=${period}`) })
  const year = period.length === 4
  const name = (p: string) => (p.length === 4 ? p : monthName(p))
  const top = (label: string, f: (s: ReportSum) => number, show: (n: number) => string, good = true) => {
    const now = f(r!.total), was = f(r!.last), d = now - was
    return <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><p className="text-base font-bold text-slate-900">{show(now)}</p><p className={`text-xs ${!d ? 'text-slate-500' : d > 0 === good ? 'text-emerald-700' : 'text-rose-700'}`}>{!d ? L('the same as before', 'زي اللي قبله') : `${d > 0 ? '▲' : '▼'} ${show(Math.abs(d))}`}</p></div>
  }
  return (
    <section id="events-report" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" aria-label={L('Before', 'اللي قبله')} onClick={() => setPeriod(move(period, -1))}><ChevronRight className="h-4 w-4 ltr:rotate-180" /></Button>
          <b className="min-w-28 text-center text-slate-900">{name(period)}</b>
          <Button size="icon" variant="ghost" aria-label={L('After', 'اللي بعده')} disabled={period >= cairoToday().slice(0, period.length)} onClick={() => setPeriod(move(period, 1))}><ChevronLeft className="h-4 w-4 ltr:rotate-180" /></Button>
        </div>
        <div className="flex gap-1 print:hidden">
          {([['month', L('Month', 'شهر')], ['year', L('Year', 'سنة')]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={(k === 'year') === year} onClick={() => setPeriod(k === 'year' ? period.slice(0, 4) : year ? (period === cairoToday().slice(0, 4) ? cairoToday().slice(0, 7) : `${period}-12`) : period)} className={`min-h-9 rounded-full border px-3 text-sm ${(k === 'year') === year ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200'}`}>{t}</button>)}
          <Button size="sm" variant="outline" onClick={() => window.print()} aria-label={L('Print', 'اطبع')}><Printer className="h-4 w-4" /></Button>
        </div>
      </div>
      {!r ? (error ? <p className="text-sm text-rose-700">{(error as Error).message}</p> : <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>) : <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {top(L('Events', 'الفعاليات'), (s) => s.events, String)}
          {top(L('Children who came', 'أطفال حضروا'), (s) => s.came, String)}
          {top(L(`Joined within ${r.joinDays} days`, `انضموا خلال ${r.joinDays} يوم`), (s) => s.joined, String)}
          {top(L('Came in', 'دخلت'), (s) => s.income, money)}
          {top(L('Cost', 'التكلفة'), (s) => s.cost, money, false)}
          {top(L('What is left', 'الصافي'), (s) => s.profit, money)}
        </div>
        <p className="text-xs text-slate-500">{L(`Beside ${name(r.before)}.`, `بالمقارنة بـ ${name(r.before)}.`)}{r.total.perStudent !== null ? ` ${L(`Each new student cost ${money(r.total.perStudent)}.`, `كل طالب جديد كلّف ${money(r.total.perStudent)}.`)}` : ''} {L('An event without tied expenses counts the template’s estimate.', 'الفعالية اللي مالهاش مصاريف مربوطة بتتحسب بتقدير القالب.')}</p>
        {!r.events.length && <ListEmpty icon={PartyPopper} title={L('No events in this time', 'مفيش فعاليات في الفترة دي')} />}
        {r.byKind.length > 1 && <div className="space-y-1"><h3 className="text-sm font-semibold text-slate-800">{L('By kind (the best first)', 'حسب النوع (الأحسن الأول)')}</h3>{r.byKind.map((k) => <Line key={k.key} name={`${KIND_ICON[k.key] ?? ''} ${KIND_TEXT()[k.key] ?? k.key}`} s={k} />)}</div>}
        {r.byTemplate.length > 0 && <div className="space-y-1"><h3 className="text-sm font-semibold text-slate-800">{L('By template', 'حسب القالب')}</h3>{r.byTemplate.map((k) => <Line key={k.key} name={L(k.title.en, k.title.ar)} s={k} />)}</div>}
        {year && r.months.some((m) => m.events) && <div className="space-y-1"><h3 className="text-sm font-semibold text-slate-800">{L('Month by month', 'شهر بشهر')}</h3>{r.months.filter((m) => m.events).map((m) => <Line key={m.ym} name={monthName(m.ym)} s={m} />)}</div>}
        {r.events.length > 0 && <div className="space-y-1"><h3 className="text-sm font-semibold text-slate-800">{L('Every event', 'كل فعالية')}</h3>{r.events.map((e) => <Line key={e.id} href={`/dashboard/events?when=report&id=${e.id}&part=MONEY`} name={`${KIND_ICON[e.kind] ?? ''} ${L(e.title.en, e.title.ar)}${e.host ? ` (${e.host})` : ''} · ${dayText(e.date)}`} s={e} />)}</div>}
      </>}
    </section>
  )
}
