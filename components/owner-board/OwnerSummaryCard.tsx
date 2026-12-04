'use client'

/** Owner 5/12 — «ملخص الصبح على الواتساب»: switch, up to 3 mobiles, today's text, send now / WhatsApp links. Super Admin only. */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Data = { settings: { enabled: boolean; phones: string[] }; text: string; automatic: boolean; links: { phone: string; url: string }[]; lastSent: string }

export function OwnerSummaryCard() {
  useI18n()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['owner-summary'], queryFn: () => fetchApi<Data>('/api/owner-board/summary'), enabled: open, staleTime: 60_000 })
  const [phones, setPhones] = useState('')
  useEffect(() => { if (data) setPhones(data.settings.phones.join('\n')) }, [data])
  const save = useMutation({
    mutationFn: (b: object) => fetchApi('/api/owner-board/summary', { method: 'PUT', body: JSON.stringify(b) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['owner-summary'] }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const send = useMutation({
    mutationFn: () => fetchApi<{ sent: number; automatic: boolean }>('/api/owner-board/summary', { method: 'POST' }),
    onSuccess: (r) => notify.success(r.automatic ? L(`Sent to ${r.sent} mobile(s)`, `اتبعت لـ ${r.sent} موبايل`) : L('Automatic WhatsApp is not set up yet — use the links', 'الواتساب الأوتوماتيك لسه متظبطش — استخدم اللينكات')),
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3" data-testid="owner-summary-card">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-start">
        <MessageCircle className="h-5 w-5 text-emerald-600" />
        <span className="flex-1 text-sm font-bold text-slate-900">{L('Morning summary on WhatsApp', 'ملخص الصبح على الواتساب')}</span>
        <span className="text-xs text-slate-500">{open ? L('Close', 'اقفل') : L('Open', 'افتح')}</span>
      </button>
      {open && data && (
        <div className="mt-3 space-y-3 text-sm">
          <label className="flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={data.settings.enabled} disabled={save.isPending} onChange={(e) => save.mutate({ enabled: e.target.checked })} />
            {L('Send it every morning (about 9:00)', 'ابعته كل يوم الصبح (حوالي 9)')}
          </label>
          <div>
            <p className="mb-1 text-xs text-slate-500">{L('Mobiles (up to 3, one per line)', 'الموبايلات (لحد 3، كل رقم في سطر)')}</p>
            <textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-2 font-mono text-sm" dir="ltr" value={phones} onChange={(e) => setPhones(e.target.value)} />
            <button type="button" disabled={save.isPending} onClick={() => save.mutate({ phones: phones.split(/\s+/).map((x) => x.trim()).filter(Boolean) })} className="mt-1 min-h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white">{L('Save mobiles', 'احفظ الأرقام')}</button>
          </div>
          {!data.automatic && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-900">{L('Automatic WhatsApp starts when the WhatsApp account is connected (phase 4). Until then tap a mobile below: WhatsApp opens with the text ready.', 'الإرسال الأوتوماتيك هيشتغل لما نربط حساب الواتساب (المرحلة 4). لحد كده دوس على الرقم تحت: الواتساب هيفتح والرسالة جاهزة.')}</p>}
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-800" dir="rtl" data-testid="owner-summary-text">{data.text}</pre>
          <div className="flex flex-wrap gap-2">
            {data.automatic && <button type="button" disabled={send.isPending || !data.settings.phones.length} onClick={() => send.mutate()} className="min-h-10 rounded-xl bg-emerald-600 px-4 font-semibold text-white">{L('Send now', 'ابعت دلوقتي')}</button>}
            {data.links.map((l) => <a key={l.phone} href={l.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 font-semibold text-emerald-800" dir="ltr">WhatsApp {l.phone}</a>)}
            <button type="button" onClick={() => { navigator.clipboard?.writeText(data.text); notify.success(L('Copied', 'اتنسخ')) }} className="min-h-10 rounded-xl border border-slate-200 px-3 font-semibold text-slate-700">{L('Copy', 'انسخ')}</button>
          </div>
          {data.lastSent && <p className="text-xs text-slate-400">{L(`Last sent: ${data.lastSent}`, `آخر مرة اتبعت: ${data.lastSent}`)}</p>}
        </div>
      )}
    </section>
  )
}
