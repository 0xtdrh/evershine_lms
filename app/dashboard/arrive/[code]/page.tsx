'use client'

/**
 * S795 + S796: the page behind the QR in a partner's hall. The instructor scans it with the phone camera: «I arrived»
 * is recorded with the place and the time, and from the same page he can tell the place about a problem.
 */
import { use, useEffect, useRef, useState } from 'react'
import { CheckCircle2, MapPin, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { TOPIC_LABELS, topicsFor } from '@/lib/partner-portal/ops-rules'

interface Arrival { place: string; group: string | null; time: string | null; at: string; again: boolean }

export default function ArrivePage({ params }: { params: Promise<{ code: string }> }) {
  useI18n()
  const { code } = use(params)
  const [state, setState] = useState<{ ok: Arrival } | { error: string } | null>(null)
  const [topic, setTopic] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const once = useRef(false)
  useEffect(() => {
    if (once.current) return
    once.current = true
    fetchApi<Arrival>('/api/arrive', { method: 'POST', body: JSON.stringify({ code }) })
      .then((ok) => setState({ ok }))
      .catch((e: Error) => setState({ error: e.message }))
  }, [code])
  const report = async () => {
    setSending(true)
    try {
      await fetchApi('/api/arrive', { method: 'POST', body: JSON.stringify({ code, topic, text }) })
      setSent(true); setTopic(''); setText('')
      notify.success(L('Sent to the place and to the office', 'اتبعت للمكان وللمكتب'))
    } catch (e) { notify.error((e as Error).message) } finally { setSending(false) }
  }
  const bi = (m: string) => (m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m)
  if (!state) return <div className="mx-auto max-w-md p-4"><div className="h-40 animate-pulse rounded-2xl bg-slate-100" /></div>
  if ('error' in state) return (
    <div className="mx-auto max-w-md p-4">
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
        <TriangleAlert className="mx-auto h-8 w-8 text-rose-600" />
        <p className="mt-2 font-semibold text-rose-900">{bi(state.error)}</p>
      </div>
    </div>
  )
  const a = state.ok
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <p className="mt-2 text-lg font-bold text-emerald-900">{a.again ? L('Your arrival is already recorded', 'وصولك متسجّل بالفعل') : L('Arrival recorded', 'الوصول اتسجّل')}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums text-emerald-900">{a.at}</p>
        <p className="mt-2 flex items-center justify-center gap-1 text-sm text-emerald-900"><MapPin className="h-4 w-4" />{a.place}</p>
        <p className="mt-1 text-sm text-emerald-800">{a.group ? `${a.group} · ${a.time}` : L('No session of yours here around this time — recorded for the place.', 'مفيش حصة ليك هنا قريب من الوقت ده — اتسجّل للمكان.')}</p>
      </div>
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-bold text-slate-900">{L('A problem in the place?', 'فيه مشكلة في المكان؟')}</p>
        <p className="text-xs text-slate-500">{L('It goes to the place coordinator and to our office at once.', 'بتوصل لمنسق المكان وللمكتب عندنا على طول.')}</p>
        <div className="flex flex-wrap gap-2">
          {topicsFor('STAFF').map((t) => (
            <button key={t} type="button" onClick={() => setTopic(t)} className={`min-h-10 rounded-full border px-3 text-sm ${topic === t ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300 text-slate-700'}`}>{L(TOPIC_LABELS[t].en, TOPIC_LABELS[t].ar)}</button>
          ))}
        </div>
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={L('Describe it in a line', 'اوصفها في سطر')} className="h-11" />
        <Button className="h-11 w-full" disabled={sending || !topic || text.trim().length < 5} onClick={report}>{L('Send', 'ابعت')}</Button>
        {sent && <p className="text-center text-xs text-emerald-700">{L('Sent. Thank you.', 'اتبعت. شكراً.')}</p>}
      </div>
    </div>
  )
}
