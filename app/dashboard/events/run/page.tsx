'use client'

/**
 * The run sheet of an event day, on the phone (S1263): the safety list first (S1254, the door opens after it), then the
 * pieces with their times, who runs each one, the piece running now and a «in 5 minutes» line; one switch per age copy
 * (S1252). At the end the exit screen (S1262): each child taps the piece he liked most.
 */
import { Suspense, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { pieceAt } from '@/lib/events/template-rules'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { BAND_TEXT, PIECE_ICON, WHO_TEXT, dayText } from '@/components/events/labels'
import { ArrowRight, Heart, ListChecks, Loader2, ShieldCheck } from 'lucide-react'

interface Row { id: string; kind: string; title: { en: string; ar: string }; minutes: number; who: string; from: string; to: string; offset: number }
interface Run { id: string; title: { en: string; ar: string }; date: string; start: string; goal: string | null; isShow: boolean; days: { date: string; isShow: boolean }[]; bands: string[]; sheets: Record<string, Row[]>; safety: { en: string; ar: string }[]; safetyDoneAt: string | null; votes: Record<string, number> }

const nowCairo = () => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date())
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '00'
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: (Number(g('hour')) % 24) * 60 + Number(g('minute')) }
}

export default function RunPageWrap() {
  return <Suspense><RunPage /></Suspense>
}

function RunPage() {
  useI18n()
  const id = useSearchParams().get('id') ?? ''
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [date, setDate] = useState('')
  const key = ['event-run', id, date]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Run>(`/api/events/${id}/run${date ? `?date=${date}` : ''}`), enabled: !!id })
  const [band, setBand] = useState('')
  const [ticks, setTicks] = useState<number[]>([])
  const [voting, setVoting] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t) }, [])
  const safety = useMutation({
    mutationFn: () => fetchApi(`/api/events/${id}/safety`, { method: 'POST', body: JSON.stringify({ ticked: ticks.length }) }),
    onSuccess: () => { notify.success(L('Safety list done — the door can open', 'قائمة الأمان خلصت — الباب يقدر يفتح')); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const vote = useMutation({
    mutationFn: (pieceId: string) => fetchApi(`/api/events/${id}/vote`, { method: 'POST', body: JSON.stringify({ pieceId }) }),
    onSuccess: () => { notify.success(L('Thank you! 🎉', 'شكرًا! 🎉')); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!isLoading && !data) return <p className="p-4 text-sm text-slate-600">{(error as Error | null)?.message ?? L('Open the day sheet from the event itself.', 'افتح جدول اليوم من الفعالية نفسها.')}</p>
  if (isLoading || !data) return <p className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const b = data.bands.includes(band) ? band : data.bands[0]
  const sheet = data.sheets[b] ?? []
  const now = nowCairo()
  const [h, m] = data.start.split(':').map(Number)
  const since = now.date === data.date ? now.minutes - (h * 60 + m) : now.date < data.date ? -1 : 100000
  const at = pieceAt(sheet, since)
  const next = at >= 0 && at < sheet.length - 1 ? sheet[at + 1] : at === -1 ? sheet[0] : null
  const inMin = next && now.date === data.date ? next.offset - since : null
  const all = Object.values(data.sheets).flat().filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i)

  if (voting) return (
    <div className="keep-light fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-white p-4">
      <p className="text-2xl font-bold text-slate-900">{L('What did you like most?', 'إيه أكتر حاجة حبيتها؟')}</p>
      <div className="grid w-full max-w-xl grid-cols-2 gap-3">
        {all.filter((r) => r.kind !== 'WELCOME' && r.kind !== 'BREAK').map((r) => (
          <button key={r.id} type="button" disabled={vote.isPending} onClick={() => vote.mutate(r.id)} className="rounded-2xl border-2 border-indigo-200 p-4 text-lg font-semibold text-indigo-900 active:scale-95">
            <span className="block text-4xl">{PIECE_ICON[r.kind]}</span>{L(r.title.en, r.title.ar)}
          </button>
        ))}
      </div>
      <Button variant="ghost" onClick={() => setVoting(false)}>{L('Back to the run sheet', 'رجوع للجدول')}</Button>
    </div>
  )

  return (
    <PageFrame>
      <PageHeader icon={ListChecks} title={L(data.title.en, data.title.ar)} help={`${dayText(data.date)} · ${data.start}`} />
      <a href={`/dashboard/events?id=${id}`} className="inline-flex items-center gap-1 text-sm text-indigo-700"><ArrowRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /> {L('Back to the event', 'رجوع للفعالية')}</a>

      {data.days.length > 1 && <div className="flex gap-1.5 overflow-x-auto pb-1">{data.days.map((d) => <button key={d.date} type="button" aria-pressed={d.date === data.date} onClick={() => setDate(d.date)} className={`min-h-9 shrink-0 rounded-full border px-3 text-sm ${d.date === data.date ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white'}`}>{d.isShow ? '🎤 ' : ''}{dayText(d.date)}</button>)}</div>}
      {data.goal && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">🎯 {data.goal}</p>}

      {!!data.safety.length && (
        <section className={`space-y-2 rounded-2xl border p-3 ${data.safetyDoneAt ? 'border-emerald-200 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
          <p className="flex items-center gap-1 text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> {data.safetyDoneAt ? L('Safety list done', 'قائمة الأمان خلصت') : L('Safety list — before the door opens', 'قائمة الأمان — قبل ما الباب يفتح')}</p>
          {!data.safetyDoneAt && data.safety.map((s, i) => (
            <label key={i} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={ticks.includes(i)} onChange={(e) => setTicks(e.target.checked ? [...ticks, i] : ticks.filter((x) => x !== i))} /> {L(s.en, s.ar)}</label>
          ))}
          {!data.safetyDoneAt && can('events', 'update') && <Button size="sm" disabled={ticks.length !== data.safety.length || safety.isPending} onClick={() => safety.mutate()}>{L('All done', 'كله تمام')}</Button>}
        </section>
      )}

      {data.bands.length > 1 && (
        <div className="flex gap-1.5">{data.bands.map((x) => <button key={x} type="button" onClick={() => setBand(x)} className={`rounded-full border px-3 py-1 text-sm ${b === x ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white'}`}>{BAND_TEXT()[x]}</button>)}</div>
      )}

      {next && inMin != null && inMin <= 5 && inMin >= 0 && <p className="rounded-xl bg-indigo-600 p-3 text-sm font-semibold text-white">{L(`In ${inMin} min: ${next.title.en} (${WHO_TEXT()[next.who]})`, `بعد ${inMin} دقيقة: ${next.title.ar} (${WHO_TEXT()[next.who]})`)}</p>}

      <ol className="space-y-1.5">
        {sheet.map((r, i) => (
          <li key={r.id} className={`flex items-center gap-3 rounded-xl border p-3 ${i === at ? 'border-indigo-500 bg-indigo-50' : i < at ? 'border-slate-100 bg-slate-50 opacity-60' : 'border-slate-200 bg-white'}`}>
            <span className="w-14 shrink-0 text-xs font-semibold text-slate-700" dir="ltr">{r.from}<span className="block font-normal text-slate-400">{r.to}</span></span>
            <span className="text-2xl">{PIECE_ICON[r.kind]}</span>
            <span className="min-w-0 flex-1"><b className="block text-sm text-slate-900">{L(r.title.en, r.title.ar)}</b><span className="text-xs text-slate-500">{WHO_TEXT()[r.who]} · {L(`${r.minutes} min`, `${r.minutes} دقيقة`)}{data.votes[r.id] ? ` · ❤️ ${data.votes[r.id]}` : ''}</span></span>
            {i === at && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] text-white">{L('Now', 'دلوقتي')}</span>}
          </li>
        ))}
      </ol>
      {!sheet.length && <p className="text-sm text-slate-500">{L('This event has no pieces (it was not made from a template).', 'الفعالية دي مالهاش فقرات (ماتعملتش من قالب).')}</p>}

      {!!sheet.length && can('events', 'update') && <Button variant="outline" onClick={() => setVoting(true)}><Heart className="me-1 h-4 w-4" /> {L('Exit screen: what did you like most?', 'شاشة الخروج: إيه أكتر حاجة حبيتها؟')}</Button>}
    </PageFrame>
  )
}
