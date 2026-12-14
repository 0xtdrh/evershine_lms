'use client'

/**
 * Item 10 (owner 3/12) — Learning follow-up.
 *  «Stopped coming» (S82): students with lessons who stopped opening the platform, the step each one is at (student → parent →
 *  secretary task → branch manager). «Where they stop» (S81): lessons funnel, parts of a lesson, a video minute by minute.
 *  «Settings»: the days of the steps.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { UserX, TrendingDown, Settings2 } from 'lucide-react'

interface Row { studentId: string; name: string; reg: string; campus: string; days: number; stage: number; lastLesson: string | null }
interface ListData { settings: { on: boolean; days: number[] }; list: Row[]; canQuiet: boolean; canExits: boolean; canSettings: boolean }
interface Lesson { id: string; number: number; title: string; opened: number; done: number; pctOfStart: number | null; dropFromPrev: number | null }
interface Part { id: string; order: number; type: string; title: string; reached: number; done: number; stopPct: number | null; flag: boolean; video: boolean }
interface Exits { lessons: Lesson[]; parts: { session: number; title: string; rows: Part[] } | null; students: number }

const STAGE: Record<number, [string, string, string]> = {
  1: ['Student reminded', 'اتبعت للطالب', 'bg-sky-50 text-sky-800'],
  2: ['Parent told', 'اتبعت لولي الأمر', 'bg-amber-50 text-amber-800'],
  3: ['Secretary calls', 'السكرتيرة هتكلمهم', 'bg-orange-50 text-orange-800'],
  4: ['Branch manager told', 'وصل لمدير الفرع', 'bg-rose-50 text-rose-800'],
}

function Quiet({ data }: { data: ListData }) {
  if (!data.settings.on) return <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{L('The follow-up is switched off (Settings tab).', 'المتابعة مقفولة (تبويب الإعدادات).')}</p>
  if (!data.list.length) return <p className="py-8 text-center text-sm text-slate-500">{L('Every student with lessons opened the platform lately. 🎉', 'كل الطلاب اللي عندهم دروس دخلوا المنصة قريب. 🎉')}</p>
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{L(`Steps: day ${data.settings.days[0]} the student, day ${data.settings.days[1]} the parent, day ${data.settings.days[2]} a task for the secretary, day ${data.settings.days[3]} the branch manager.`, `الخطوات: يوم ${data.settings.days[0]} الطالب، يوم ${data.settings.days[1]} ولي الأمر، يوم ${data.settings.days[2]} مهمة للسكرتيرة، يوم ${data.settings.days[3]} مدير الفرع.`)}</p>
      {data.list.map((r) => {
        const st = STAGE[r.stage] ?? STAGE[1]
        return (
          <Link key={r.studentId} href={`/dashboard/students/${r.studentId}`} className="block rounded-2xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">{r.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st[2]}`}>{L(st[0], st[1])}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">{r.campus} · {L(`${r.days} days without lessons`, `${arCount(r.days, AR_NOUN.day)} من غير دروس`)}{r.lastLesson ? ` · ${L('last lesson', 'آخر درس')}: ${r.lastLesson}` : ''}</p>
          </Link>
        )
      })}
    </div>
  )
}

function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  const w = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0
  return <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${w}%` }} /></div>
}

function VideoMinutes({ levelId, blockId, days }: { levelId: string; blockId: string; days: number }) {
  const { data } = useQuery({ queryKey: ['exit-video', levelId, blockId, days], queryFn: () => fetchApi<{ minutes: number; watched: number[]; stopped: number[]; students: number; finished: number }>(`/api/learning-follow-up/video?levelId=${levelId}&blockId=${blockId}&days=${days}`) })
  if (!data) return <p className="text-xs text-slate-400">…</p>
  if (!data.students) return <p className="text-xs text-slate-500">{L('Nobody watched it in this period.', 'محدش اتفرج عليه في الفترة دي.')}</p>
  const max = Math.max(...data.watched, 1)
  return (
    <div className="space-y-1 rounded-xl bg-slate-50 p-2 text-xs">
      <p className="text-slate-600">{L(`${data.students} watched, ${data.finished} finished. Per minute: watching (green) and stopped here (red).`, `${data.students} اتفرجوا، ${data.finished} كمّلوه. كل دقيقة: بيتفرجوا (أخضر) ووقفوا هنا (أحمر).`)}</p>
      {data.watched.map((w, m) => (
        <div key={m} className="flex items-center gap-2"><span className="w-10 shrink-0 text-slate-500">{m}:00</span><Bar value={w} max={max} tone="bg-emerald-500" /><span className="w-6 text-end">{w}</span><span className={`w-6 text-end ${data.stopped[m] ? 'font-semibold text-rose-600' : 'text-slate-300'}`}>{data.stopped[m] || '·'}</span></div>
      ))}
    </div>
  )
}

function ExitsTab() {
  const [levelId, setLevelId] = useState('')
  const [days, setDays] = useState(90)
  const [session, setSession] = useState<number | null>(null)
  const [video, setVideo] = useState<string | null>(null)
  useEffect(() => {
    try { const sp = new URLSearchParams(window.location.search); if (sp.get('level')) setLevelId(sp.get('level')!); if (sp.get('session')) setSession(Number(sp.get('session'))) } catch { /* ignore */ }
  }, [])
  const levels = useQuery({ queryKey: ['exit-levels'], queryFn: () => fetchApi<{ levels: { id: string; label: string }[] }>('/api/learning-follow-up/exits') })
  const q = useQuery({ queryKey: ['exits', levelId, days, session], queryFn: () => fetchApi<Exits>(`/api/learning-follow-up/exits?levelId=${levelId}&days=${days}${session ? `&session=${session}` : ''}`), enabled: !!levelId })
  const box = 'h-10 rounded-md border border-slate-200 bg-white px-2 text-sm'
  const d = q.data
  const max = Math.max(...(d?.lessons ?? []).map((l) => l.opened), 1)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select className={`${box} min-w-0 flex-1`} value={levelId} onChange={(e) => { setLevelId(e.target.value); setSession(null); setVideo(null) }}>
          <option value="">{L('Pick a level…', 'اختار المستوى…')}</option>
          {(levels.data?.levels ?? []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <select className={box} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[30, 90, 180, 365].map((n) => <option key={n} value={n}>{L(`Last ${n} days`, `آخر ${arCount(n, AR_NOUN.day)}`)}</option>)}
        </select>
      </div>
      {!levelId && <p className="py-6 text-center text-sm text-slate-500">{L('Pick a level to see where its students stop.', 'اختار مستوى عشان تشوف طلابه بيقفوا فين.')}</p>}
      {levelId && q.isLoading && <PageSkeleton variant="list" rows={4} title={false} />}
      {d && !d.lessons.length && <p className="py-6 text-center text-sm text-slate-500">{L('No lessons opened yet for this level.', 'لسه محدش فتح دروس المستوى ده.')}</p>}
      {d && d.lessons.length > 0 && (
        <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <h2 className="text-sm font-bold text-slate-900">{L('Lessons: opened → finished', 'الدروس: فتحوا ← خلّصوا')}</h2>
          <p className="text-xs text-slate-500">{L('Tap a lesson to see its parts. Red = a big drop from the lesson before.', 'دوس على درس تشوف أجزاءه. الأحمر = نزول كبير عن الدرس اللي قبله.')}</p>
          {d.lessons.map((l) => (
            <button key={l.id} type="button" onClick={() => { setSession(session === l.number ? null : l.number); setVideo(null) }} className={`block w-full rounded-lg p-1.5 text-start ${session === l.number ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
              <div className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{l.number}. {l.title}</span><span className={l.dropFromPrev !== null && l.dropFromPrev >= 25 && (d.lessons.find((x) => x.number === l.number - 1)?.opened ?? 0) >= 5 ? 'font-semibold text-rose-600' : 'text-slate-500'}>{l.opened} → {l.done}{l.dropFromPrev ? ` (−${l.dropFromPrev}%)` : ''}</span></div>
              <div className="mt-1 flex gap-1"><Bar value={l.opened} max={max} tone="bg-indigo-400" /></div>
            </button>
          ))}
        </section>
      )}
      {d?.parts && (
        <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <h2 className="text-sm font-bold text-slate-900">{L('Parts of the lesson', 'أجزاء الدرس')}: {d.parts.title}</h2>
          {d.parts.rows.map((b) => (
            <div key={b.id} className={`rounded-lg p-2 ${b.flag ? 'bg-rose-50' : 'bg-slate-50'}`}>
              <div className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{b.order}. {b.title} <span className="text-slate-400">({b.type})</span></span><span className={b.flag ? 'font-semibold text-rose-700' : 'text-slate-600'}>{b.reached} → {b.done}{b.stopPct !== null ? ` · ${L('stopped', 'وقفوا')} ${b.stopPct}%` : ''}</span></div>
              {b.flag && <p className="mt-0.5 text-[11px] text-rose-700">{L('Many stop here — the curriculum team gets a task to review it.', 'طلاب كتير بيقفوا هنا — فريق المنهج بياخد مهمة يراجعه.')}</p>}
              {b.video && <button type="button" onClick={() => setVideo(video === b.id ? null : b.id)} className="mt-1 text-[11px] font-semibold text-indigo-700">{video === b.id ? L('Hide minutes', 'اخفي الدقايق') : L('The video minute by minute', 'الفيديو دقيقة بدقيقة')}</button>}
              {video === b.id && <div className="mt-1"><VideoMinutes levelId={levelId} blockId={b.id} days={days} /></div>}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

function SettingsTab({ data }: { data: ListData }) {
  const qc = useQueryClient()
  const [on, setOn] = useState(data.settings.on)
  const [days, setDays] = useState(data.settings.days.map(String))
  const save = useMutation({ mutationFn: () => fetchApi('/api/learning-follow-up/settings', { method: 'PUT', body: JSON.stringify({ on, days: days.map(Number) }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['learning-follow-up'] }) }, onError: (e: Error) => notify.error(e.message) })
  const run = useMutation({ mutationFn: () => fetchApi('/api/learning-follow-up/run', { method: 'POST' }), onSuccess: () => { notify.success(L('Checked now', 'اتشيّك دلوقتي')); qc.invalidateQueries({ queryKey: ['learning-follow-up'] }) } })
  const labels = [L('Remind the student after (days)', 'تذكير الطالب بعد (يوم)'), L('Tell the parent after', 'رسالة لولي الأمر بعد'), L('Task for the secretary after', 'مهمة للسكرتيرة بعد'), L('Tell the branch manager after', 'مدير الفرع يعرف بعد')]
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-5 w-5" />{L('Follow up students who stop opening their lessons', 'تابع الطلاب اللي بيبطّلوا يدخلوا دروسهم')}</label>
      {labels.map((l, i) => (
        <label key={i} className="flex items-center justify-between gap-3"><span>{l}</span><Input type="number" min={1} max={120} className="h-10 w-24" value={days[i]} onChange={(e) => setDays(days.map((x, n) => (n === i ? e.target.value : x)))} /></label>
      ))}
      <p className="text-xs text-slate-500">{L('Each step is sent once. When the student opens the platform again, everything starts from the beginning and the task closes by itself.', 'كل خطوة بتتبعت مرة واحدة. لما الطالب يدخل تاني، كله بيبدأ من الأول والمهمة بتتقفل لوحدها.')}</p>
      <div className="flex flex-wrap gap-2"><Button onClick={() => save.mutate()} disabled={save.isPending}>{L('Save', 'حفظ')}</Button><Button variant="outline" onClick={() => run.mutate()} disabled={run.isPending}>{L('Check now', 'شيّك دلوقتي')}</Button></div>
    </div>
  )
}

export default function LearningFollowUpPage() {
  useI18n()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading, error } = useQuery({ queryKey: ['learning-follow-up'], queryFn: () => fetchApi<ListData>('/api/learning-follow-up') })
  if (isLoading) return <PageSkeleton variant="list" rows={5} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message ?? L('Could not load', 'مقدرناش نحمّل')}</p>
  const tabs: [string, string, React.ReactNode][] = data.canQuiet ? [['quiet', L('Stopped coming', 'بطّلوا يدخلوا'), <UserX key="q" className="h-4 w-4" />]] : []
  if (data.canExits) tabs.push(['exits', L('Where they stop', 'بيقفوا فين'), <TrendingDown key="e" className="h-4 w-4" />])
  if (data.canSettings) tabs.push(['settings', L('Settings', 'الإعدادات'), <Settings2 key="s" className="h-4 w-4" />])
  const t = tabs.some((x) => x[0] === tab) ? tab! : tabs[0]?.[0]
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Learning follow-up', 'متابعة التعلّم')}</h1>
        <p className="text-sm text-slate-500">{L('Who stopped opening the lessons, and where students stop inside the lessons.', 'مين بطّل يدخل الدروس، والطلاب بيقفوا فين جوه الدروس.')}</p>
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map(([k, label, icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm ${t === k ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}>{icon}{label}{k === 'quiet' && data.list.length ? ` (${data.list.length})` : ''}</button>)}
      </div>
      {t === 'quiet' && <Quiet data={data} />}
      {t === 'exits' && <ExitsTab />}
      {t === 'settings' && <SettingsTab data={data} />}
    </div>
  )
}
