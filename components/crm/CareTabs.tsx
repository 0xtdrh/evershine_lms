'use client'

/** 6-5 tabs of «Customer follow-up»: deals board, families at risk, win back, ambassadors. Phone-first lists. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Phone } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import type { BodyStage } from '@/lib/crm/bodies'
import { KIND_TEXT } from './labels'

const money = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`)
const wa = (p: string) => `https://wa.me/${p.replace(/^0/, '20').replace(/\D/g, '')}`
const Empty = ({ en, ar }: { en: string; ar: string }) => <p className="py-10 text-center text-sm text-slate-400">{L(en, ar)}</p>
function CallRow({ phone }: { phone: string }) {
  return (
    <div className="flex gap-2">
      <a href={`tel:${phone}`} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"><Phone className="h-4 w-4" />{L('Call', 'اتصال')}</a>
      <a href={wa(phone)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800"><MessageCircle className="h-4 w-4" />{L('WhatsApp', 'واتساب')}</a>
    </div>
  )
}

export function DealsBoard({ mine }: { mine: boolean }) {
  const { data, isLoading } = useQuery({ queryKey: ['crm-deals', mine], queryFn: () => fetchApi<{ stages: BodyStage[]; rows: { id: string; title: string; value: number | null; stage: string | null; chance: number; expectedAt: string | null; contact: { id: string; name: string; orgName: string | null; kind: string } }[]; forecast: { count: number; total: number; expected: number }; counts?: { all: number; byStage: Record<string, number> } }>(`/api/crm/deals${mine ? '?owner=me' : ''}`) })
  const [stage, setStage] = useState<string | null>(null)
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const shown = data.rows.filter((r) => !stage || r.stage === stage)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[[L('Open deals', 'صفقات مفتوحة'), String(data.forecast.count)], [L('Total value', 'القيمة كلها'), money(data.forecast.total)], [L('Expected (× chance)', 'المتوقع (× الفرصة)'), money(data.forecast.expected)]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="font-bold text-slate-900">{v}</p></div>
        ))}
      </div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        <button type="button" onClick={() => setStage(null)} className={`min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold ${!stage ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{L('All', 'الكل')} ({data.counts?.all ?? data.rows.length})</button>
        {data.stages.map((s) => <button key={s.key} type="button" onClick={() => setStage(s.key)} className={`min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold ${stage === s.key ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{L(s.en, s.ar)} ({data.counts?.byStage[s.key] ?? data.rows.filter((r) => r.stage === s.key).length})</button>)}
      </div>
      {!shown.length ? <Empty en="No open deal here. Open a school / company file → «New deal»." ar="مفيش صفقات هنا. افتح ملف مدرسة أو شركة ← «صفقة جديدة»." /> : (
        <div className="tn-stagger grid gap-2 sm:grid-cols-2">
          {shown.map((r) => {
            const s = data.stages.find((x) => x.key === r.stage)
            return (
              <Link key={r.id} href={`/dashboard/crm/${r.contact.id}`} className="block space-y-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <p className="flex items-start justify-between gap-2"><span className="font-bold text-slate-900">{r.title}</span><span className="shrink-0 font-bold">{money(r.value)}</span></p>
                <p className="text-sm text-slate-600">{KIND_TEXT[r.contact.kind]?.[2]} {r.contact.orgName || r.contact.name}</p>
                <p className="text-xs text-slate-500">{s ? L(s.en, s.ar) : r.stage} · {r.chance}%{r.expectedAt ? ` · ${new Date(r.expectedAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })}` : ''}</p>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function AtRisk() {
  const [level, setLevel] = useState<'RISK' | 'WATCH' | 'ALL'>('RISK')
  const { data, isLoading } = useQuery({ queryKey: ['crm-health'], queryFn: () => fetchApi<{ rows: { guardianId: string; name: string; phone: string; children: string[]; score: number; level: 'OK' | 'WATCH' | 'RISK'; reasons: { en: string; ar: string }[] }[]; counts: Record<string, number> }>('/api/crm/health') })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const rows = data.rows.filter((r) => level === 'ALL' || r.level === level)
  const tone = { RISK: 'bg-rose-100 text-rose-700', WATCH: 'bg-amber-100 text-amber-800', OK: 'bg-emerald-100 text-emerald-700' }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{L('Families learning now: attendance (4 weeks), late money, open complaints, low ratings, «won\'t continue».', 'العائلات اللي بتتعلم دلوقتي: الحضور (4 أسابيع)، الفلوس المتأخرة، الشكاوى المفتوحة، التقييم الضعيف، «مش هنكمّل».')}</p>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {([['RISK', L('At risk', 'في خطر')], ['WATCH', L('Watch', 'محتاجة متابعة')], ['ALL', L('All', 'الكل')]] as const).map(([k, t]) => <button key={k} type="button" onClick={() => setLevel(k)} className={`min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold ${level === k ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{t} ({k === 'ALL' ? data.rows.length : data.counts[k] ?? 0})</button>)}
      </div>
      {!rows.length ? <Empty en="Nobody here — good news." ar="مفيش حد هنا — خبر حلو." /> : (
        <div className="tn-stagger grid gap-2 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.guardianId} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-bold text-slate-900">{r.name}</span><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone[r.level]}`}>{r.score}</span></p>
              <p className="text-xs text-slate-500">👧 {r.children.join('، ')}</p>
              <ul className="flex flex-wrap gap-1">{r.reasons.map((x, i) => <li key={i} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{L(x.en, x.ar)}</li>)}</ul>
              <CallRow phone={r.phone} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function WinBack({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['crm-winback'], queryFn: () => fetchApi<{ guardianId: string; name: string; phone: string; children: string[]; stoppedAt: string; contactId: string | null; following: boolean }[]>('/api/crm/winback') })
  const start = useMutation({
    mutationFn: (guardianId: string) => fetchApi<{ contactId: string }>('/api/crm/winback', { method: 'POST', body: JSON.stringify({ guardianId }) }),
    onSuccess: (x) => { qc.invalidateQueries({ queryKey: ['crm-winback'] }); notify.success(L('Added to follow-up with a task', 'اتضاف للمتابعة ومعاه مهمة')); window.location.href = `/dashboard/crm/${x.contactId}` },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{L('Families who learned with us and stopped 30–365 days ago (no group now). A new level or an offer may bring them back.', 'عائلات اتعلمت معانا ووقفت من 30 لـ 365 يوم (مالهاش جروب دلوقتي). مستوى جديد أو عرض ممكن يرجّعهم.')}</p>
      {!data.length ? <Empty en="Nobody to bring back now." ar="مفيش حد نرجّعه دلوقتي." /> : (
        <div className="tn-stagger grid gap-2 sm:grid-cols-2">
          {data.map((r) => (
            <div key={r.guardianId} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-bold text-slate-900">{r.name}</span>{r.following && <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{L('Following', 'في المتابعة')}</span>}</p>
              <p className="text-xs text-slate-500">👧 {r.children.join('، ')} · {L('last session', 'آخر حصة')} {new Date(`${r.stoppedAt}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
              {r.following && r.contactId ? <Link href={`/dashboard/crm/${r.contactId}`} className="inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-indigo-50 text-sm font-semibold text-indigo-700">{L('Open the file', 'افتح الملف')}</Link>
                : canEdit && <button type="button" disabled={start.isPending} onClick={() => start.mutate(r.guardianId)} className="min-h-10 w-full rounded-xl bg-indigo-600 text-sm font-semibold text-white">↩️ {L('Bring them back to follow-up', 'رجّعهم للمتابعة')}</button>}
              <CallRow phone={r.phone} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function Ambassadors() {
  const { data, isLoading } = useQuery({ queryKey: ['crm-ambassadors'], queryFn: () => fetchApi<{ totals: { referrals: number; rewarded: number }; top: { id: string; name: string; phone: string; count: number; rewarded: number; ambassador: boolean }[] }>('/api/crm/ambassadors') })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{L(`Families who brought friends (${data.totals.referrals} friends, ${data.totals.rewarded} joined and paid). Thank them — they are your best marketing.`, `العائلات اللي جابت صحابها (${data.totals.referrals} صاحب، ${data.totals.rewarded} انضموا ودفعوا). اشكرهم — دول أحسن تسويق.`)}</p>
      {!data.top.length ? <Empty en="No referrals yet." ar="لسه مفيش ترشيحات." /> : (
        <ol className="space-y-2">
          {data.top.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-100 font-bold text-amber-800">{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span>
              <span className="min-w-0 flex-1"><b className="text-slate-900">{r.name}</b>{r.ambassador && <span className="ms-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">⭐ {L('Ambassador', 'سفير')}</span>}<br /><span className="text-xs text-slate-500">{L(`${r.count} friends · ${r.rewarded} joined`, `${r.count} صاحب · ${r.rewarded} انضموا`)}</span></span>
              <a href={wa(r.phone)} target="_blank" rel="noreferrer" aria-label={L('WhatsApp', 'واتساب')} className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><MessageCircle className="h-5 w-5" /></a>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
