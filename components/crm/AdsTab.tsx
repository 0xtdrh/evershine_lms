'use client'

/**
 * S2775 (owner 25/12) «Ads»: one link per ad — copy it into Facebook, and see what THAT ad brought: clicks → customers → booked →
 * children who paid (and what one paying child cost, for who may see money). An ad is stopped, never deleted.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { askText } from '@/components/ui/confirm-dialog'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { CHANNELS, CHANNEL_TEXT, TARGETS, TARGET_TEXT, type Target } from '@/lib/ads/rules'

type Ad = { id: string; code: string; name: string; channel: keyof typeof CHANNEL_TEXT; target: Target; targetRef: string | null; message: string | null; active: boolean; clicks: number; customers: number; joined: number; paying: number; income: number | null; cost: number | null; costPerPaying: number | null }
type Ref = { slug: string; titleAr: string | null; titleEn: string | null }
type Data = { ads: Ad[]; money: boolean; canEdit: boolean; whatsapp: boolean; forms: Ref[]; courses: Ref[] }
type Edit = { id?: string; name: string; channel: string; target: Target; targetRef: string; message: string; cost: string; active: boolean }
const NEW: Edit = { name: '', channel: 'FACEBOOK', target: 'REGISTER', targetRef: '', message: '', cost: '', active: true }
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'

export function AdsTab() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['crm-ads'], queryFn: () => fetchApi<Data>('/api/crm/ads') })
  const [e, setE] = useState<Edit | null>(null)
  const save = useMutation({
    mutationFn: (v: Edit) => fetchApi(v.id ? `/api/crm/ads/${v.id}` : '/api/crm/ads', { method: v.id ? 'PUT' : 'POST', body: JSON.stringify({ name: v.name, channel: v.channel, target: v.target, targetRef: v.targetRef || null, message: v.message || null, cost: v.cost === '' ? null : Number(v.cost), active: v.active }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setE(null); void qc.invalidateQueries({ queryKey: ['crm-ads'] }) },
    onError: (x: Error) => notify.error(x.message),
  })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const link = (a: Ad) => `${typeof window === 'undefined' ? '' : window.location.origin}/a/${a.code}`
  const copy = async (a: Ad) => { try { await navigator.clipboard.writeText(link(a)); notify.success(L('The link is copied', 'الرابط اتنسخ')) } catch { void askText(L('Copy the link', 'انسخ الرابط'), { value: link(a) }) } }
  const refs = e?.target === 'FORM' ? data.forms : data.courses
  return (
    <div className="space-y-3" data-testid="ads-tab">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-slate-600">{L('Make a link for every ad and put it in the ad: you will know which ad brings paying children.', 'اعمل رابط لكل إعلان وحطه في الإعلان: هتعرف أنهي إعلان بيجيب طلاب بيدفعوا.')}</p>
        {data.canEdit && <button type="button" onClick={() => setE(NEW)} className="flex min-h-11 items-center gap-1 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white" data-testid="ad-new"><Plus className="h-4 w-4" />{L('New ad link', 'رابط إعلان جديد')}</button>}
      </div>
      {!data.ads.length && <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">{L('No ad links yet.', 'لسه مفيش روابط إعلانات.')}</p>}
      <div className="grid gap-3 md:grid-cols-2">{data.ads.map((a) => (
        <div key={a.id} className={`space-y-2 rounded-2xl border bg-white p-3 ${a.active ? '' : 'opacity-60'}`} data-testid="ad-row">
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="truncate font-bold">📣 {a.name}</p><p className="text-xs text-slate-500">{L(...CHANNEL_TEXT[a.channel])} ← {L(...TARGET_TEXT[a.target])}{a.targetRef ? ` (${a.targetRef})` : ''}{a.active ? '' : ` · ${L('stopped', 'واقف')}`}</p></div>
            <button type="button" onClick={() => copy(a)} className="flex min-h-10 items-center gap-1 rounded-xl border px-3 text-xs font-semibold" data-testid="ad-copy"><Copy className="h-4 w-4" />{L('Copy link', 'انسخ الرابط')}</button></div>
          <div className="grid grid-cols-4 gap-1 text-center">{([[a.clicks, L('Clicks', 'داسوا')], [a.customers, L('Customers', 'عملاء')], [a.joined, L('Booked', 'حجزوا')], [a.paying, L('Paid', 'دفعوا')]] as const).map(([n, t], i) => <div key={t} className={`rounded-xl p-2 ${i === 3 ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50'}`}><p className="text-lg font-bold" dir="ltr">{n}</p><p className="text-[11px]">{t}</p></div>)}</div>
          {data.money && <p className="text-xs text-slate-600">{L('Cost', 'اتكلّف')}: {a.cost == null ? '—' : egp(a.cost)} · {L('they paid', 'دفعوا')}: {a.income == null ? '—' : egp(a.income)}{a.costPerPaying ? ` · ${L('one paying child cost', 'الطالب اللي دفع كلّفنا')} ${egp(a.costPerPaying)}` : ''}</p>}
          {data.canEdit && <button type="button" onClick={() => setE({ id: a.id, name: a.name, channel: a.channel, target: a.target, targetRef: a.targetRef ?? '', message: a.message ?? '', cost: a.cost == null ? '' : String(a.cost), active: a.active })} className="min-h-10 text-sm font-semibold text-indigo-700">{L('Edit', 'تعديل')}</button>}
        </div>))}</div>
      <BottomSheet open={!!e} onClose={() => setE(null)} title={e?.id ? L('Edit the ad', 'تعديل الإعلان') : L('New ad link', 'رابط إعلان جديد')}>
        {e && <div className="space-y-3 text-sm">
          <label className="block">{L('Name of the ad (only you see it)', 'اسم الإعلان (انت بس اللي بتشوفه)')}<input className={inp} value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} placeholder={L('Summer camp — video 2', 'كامب الصيف — فيديو 2')} data-testid="ad-name" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label>{L('Where is it?', 'الإعلان فين؟')}<select className={inp} value={e.channel} onChange={(x) => setE({ ...e, channel: x.target.value })}>{CHANNELS.map((c) => <option key={c} value={c}>{L(...CHANNEL_TEXT[c])}</option>)}</select></label>
            <label>{L('It opens', 'بيفتح')}<select className={inp} value={e.target} onChange={(x) => setE({ ...e, target: x.target.value as Target, targetRef: '' })} data-testid="ad-target">{TARGETS.map((t) => <option key={t} value={t}>{L(...TARGET_TEXT[t])}</option>)}</select></label>
          </div>
          {['FORM', 'COURSE'].includes(e.target) && <label className="block">{e.target === 'FORM' ? L('Which form?', 'أنهي فورم؟') : L('Which course?', 'أنهي كورس؟')}<select className={inp} value={e.targetRef} onChange={(x) => setE({ ...e, targetRef: x.target.value })}><option value="">—</option>{refs.map((r) => <option key={r.slug} value={r.slug}>{L(r.titleEn || r.titleAr || r.slug, r.titleAr || r.slug)}</option>)}</select></label>}
          {e.target === 'WHATSAPP' && <><label className="block">{L('The message ready in his WhatsApp', 'الرسالة الجاهزة في الواتساب بتاعه')}<textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3" value={e.message} onChange={(x) => setE({ ...e, message: x.target.value })} placeholder={L('Hello, I want to know about the courses', 'أهلاً، عايز أعرف تفاصيل الكورسات')} /></label>
            <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-900">{data.whatsapp ? L('The ad’s name comes inside the message. When you add the customer, choose the ad in «New contact».', 'اسم الإعلان بيوصل جوه الرسالة. لما تضيف العميل، اختار الإعلان في «عميل جديد».') : L('Write the company WhatsApp number in the website content first; until then the link opens the registration page.', 'اكتب رقم واتساب الشركة في محتوى الموقع الأول؛ لحد وقتها الرابط بيفتح صفحة التسجيل.')}</p></>}
          {data.money && <label className="block">{L('What it cost so far (EGP)', 'اتكلّف كام لحد دلوقتي (جنيه)')}<input className={inp} inputMode="decimal" dir="ltr" value={e.cost} onChange={(x) => setE({ ...e, cost: x.target.value.replace(/[^\d.]/g, '') })} /></label>}
          {e.id && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} />{L('The ad is running', 'الإعلان شغّال')}</label>}
          <button type="button" disabled={save.isPending || e.name.trim().length < 2} onClick={() => save.mutate(e)} className="min-h-12 w-full rounded-xl bg-indigo-600 font-bold text-white disabled:opacity-50" data-testid="ad-save">{L('Save', 'احفظ')}</button>
        </div>}
      </BottomSheet>
    </div>
  )
}
