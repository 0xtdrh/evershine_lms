'use client'

/**
 * Fix batch part د (22/12, S1716–S1742): the WhatsApp API screen — month counter + cost, outbox with statuses, family replies,
 * «send by hand» (limit reached / failed), stop list, settings (limit, cost, speed, Meta templates). Off until the keys exist:
 * the screen then explains what is waiting. Design: docs/design-whatsapp-api-22-12.md.
 */
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'

type Msg = { id: string; phone: string; text: string; kind: string; status: string; error: string | null; createdAt: string; tries: number }
type Reply = { id: string; phone: string; text: string; handledAt: string | null; createdAt: string; guardianId: string | null }
type Tpl = { name: string; lang: 'ar' | 'en'; purpose: string; body: string; status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' }
type Settings = { monthLimit: number; costPerMessage: number; alertPct: number; perMinute: number; templates: Tpl[] }
type Data = {
  on: boolean; webhook: boolean; canEdit: boolean; settings: Settings
  month: { used: number; limit: number; cost: number; byStatus: Record<string, number> }
  manual: Msg[]; inbox: Reply[]; optOuts: { phone: string; createdAt: string }[]; recent: Msg[]
}

const STATUS: Record<string, [string, string, string]> = {
  QUEUED: ['Waiting', 'مستنية', 'bg-slate-100 text-slate-700'], HELD: ['Morning', 'الصبح', 'bg-indigo-100 text-indigo-700'],
  SENT: ['Sent', 'اتبعتت', 'bg-sky-100 text-sky-800'], DELIVERED: ['Delivered', 'وصلت', 'bg-emerald-100 text-emerald-800'],
  READ: ['Read', 'اتقرت', 'bg-emerald-600 text-white'], FAILED: ['Failed', 'فشلت', 'bg-red-100 text-red-700'],
  MANUAL: ['By hand', 'بإيدك', 'bg-amber-100 text-amber-800'], SKIPPED: ['Stopped', 'موقوفة', 'bg-slate-200 text-slate-600'],
}
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`

export default function WhatsAppPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [urlTab, setTab] = useUrlTab()
  const tab = urlTab ?? 'outbox'
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['wa-overview'], queryFn: () => fetchApi<Data>('/api/whatsapp'), enabled: ready && can('bulk_messages', 'read') })
  const done = useMutation({
    mutationFn: (v: { kind: 'message' | 'reply'; id: string }) => fetchApi('/api/whatsapp', { method: 'POST', body: JSON.stringify({ act: 'handled', ...v }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wa-overview'] }),
  })
  if (ready && !can('bulk_messages', 'read')) return <AccessDenied title={L('WhatsApp', 'الواتساب')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const d = data
  const openReplies = d?.inbox.filter((r) => !r.handledAt).length ?? 0
  const TABS: [string, string, string, number?][] = [
    ['outbox', 'Messages', 'الرسايل'], ['inbox', 'Replies', 'الردود', openReplies], ['manual', 'Send by hand', 'ابعتها بإيدك', d?.manual.length],
    ['stopped', 'Stopped marketing', 'وقفوا التسويق', d?.optOuts.length], ['settings', 'Settings', 'الإعدادات'],
  ]
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><MessageCircle className="h-5 w-5 text-emerald-600" /> {L('WhatsApp Inbox', 'صندوق الواتساب')}</h1>
        <p className="text-sm text-slate-500">{L('Messages the system sends through the WhatsApp API, their status, and the families’ replies.', 'الرسايل اللي السيستم بيبعتها من الواتساب API، حالتها، وردود الأهالي.')}</p>
      </div>
      {d && !d.on && (
        <div data-testid="wa-off" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">{L('The WhatsApp API is not connected yet', 'الواتساب API لسه مش متوصّل')}</p>
          <p className="mt-1">{L('Every button still opens WhatsApp with the message ready (wa.me). Once the Meta keys are added on the host, messages go by themselves and their status shows here.', 'كل الأزرار لسه بتفتح الواتساب بالرسالة جاهزة (wa.me). أول ما مفاتيح ميتا تتحط على السيرفر، الرسايل هتتبعت لوحدها وحالتها هتبان هنا.')}</p>
        </div>
      )}
      {d && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="wa-month">
          <Num label={L('This month', 'الشهر ده')} value={d.month.limit ? `${d.month.used} / ${d.month.limit}` : String(d.month.used)} tone={d.month.limit && d.month.used >= d.month.limit * d.settings.alertPct / 100 ? 'amber' : undefined} />
          <Num label={L('Cost (EGP)', 'التكلفة (ج)')} value={String(d.month.cost)} />
          <Num label={L('Read', 'اتقرت')} value={String(d.month.byStatus.READ ?? 0)} />
          <Num label={L('Failed', 'فشلت')} value={String((d.month.byStatus.FAILED ?? 0))} tone={(d.month.byStatus.FAILED ?? 0) > 0 ? 'red' : undefined} />
        </div>
      )}
      <div className="flex gap-2 overflow-x-auto" role="tablist">
        {TABS.map(([k, en, ar, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`wa-tab-${k}`} onClick={() => setTab(k)}
            className={`min-h-10 shrink-0 rounded-full border px-3 text-sm ${tab === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>
            {L(en, ar)}{n ? <span className="ms-1 rounded-full bg-red-600 px-1.5 text-[11px] text-white">{n}</span> : null}
          </button>
        ))}
      </div>
      {isLoading && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {d && tab === 'outbox' && <List empty={L('No messages yet', 'لسه مفيش رسايل')} rows={d.recent.map((m) => (
        <li key={m.id} className="flex items-start gap-2 p-3 text-sm">
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[m.status]?.[2] ?? ''}`}>{STATUS[m.status] ? L(STATUS[m.status][0], STATUS[m.status][1]) : m.status}</span>
          <div className="min-w-0 flex-1"><p className="line-clamp-2 text-slate-800">{m.text}</p><p className="text-xs text-slate-400" dir="ltr">{m.phone} · {when(m.createdAt)}{m.kind === 'MARKETING' ? ' · 📣' : ''}</p></div>
        </li>))} />}
      {d && tab === 'inbox' && <List empty={L('No replies', 'مفيش ردود')} rows={d.inbox.map((r) => (
        <li key={r.id} className={`flex items-start gap-2 p-3 text-sm ${r.handledAt ? 'opacity-60' : ''}`}>
          <div className="min-w-0 flex-1"><p className="text-slate-800">{r.text}</p><p className="text-xs text-slate-400" dir="ltr">{r.phone} · {when(r.createdAt)}</p></div>
          <a href={wa(r.phone, '')} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white">{L('Reply', 'رد')}</a>
          {!r.handledAt && <button type="button" data-testid="wa-reply-done" onClick={() => done.mutate({ kind: 'reply', id: r.id })} className="rounded-lg border px-2 py-1 text-xs">{L('Done', 'خلصت')}</button>}
        </li>))} />}
      {d && tab === 'manual' && <List empty={L('Nothing to send by hand 👌', 'مفيش حاجة تتبعت بإيدك 👌')} rows={d.manual.map((m) => (
        <li key={m.id} className="flex items-start gap-2 p-3 text-sm">
          <div className="min-w-0 flex-1"><p className="line-clamp-3 text-slate-800">{m.text}</p><p className="text-xs text-slate-400"><span dir="ltr">{m.phone}</span> · {m.status === 'MANUAL' ? L('month limit reached', 'الحد الشهري خلص') : `${L('failed', 'فشلت')}: ${m.error ?? ''}`}</p></div>
          <a href={wa(m.phone, m.text)} target="_blank" rel="noopener noreferrer" onClick={() => done.mutate({ kind: 'message', id: m.id })} data-testid="wa-manual-send" className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">{L('Send', 'ابعت')}</a>
        </li>))} />}
      {d && tab === 'stopped' && <List empty={L('Nobody stopped the marketing messages', 'محدش وقّف رسايل التسويق')} rows={d.optOuts.map((o) => (
        <li key={o.phone} className="flex items-center gap-2 p-3 text-sm"><span className="flex-1" dir="ltr">…{o.phone}</span><span className="text-xs text-slate-400">{when(o.createdAt)}</span></li>))}
        note={L('Families who wrote «STOP». Money, absence and session times still reach them; offers and greetings do not. «START» brings them back.', 'العيلات اللي كتبت «إيقاف». الفلوس والغياب والمواعيد بتوصلهم عادي؛ العروض والتهاني لأ. «تشغيل» بترجّعهم.')} />}
      {d && tab === 'settings' && <SettingsTab s={d.settings} canEdit={d.canEdit} webhook={d.webhook} />}
    </div>
  )
}

function Num({ label, value, tone }: { label: string; value: string; tone?: 'amber' | 'red' }) {
  return <div className={`rounded-xl border p-3 ${tone === 'amber' ? 'border-amber-300 bg-amber-50' : tone === 'red' ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}><p className="text-xs text-slate-500">{label}</p><p className="text-lg font-bold text-slate-900" dir="ltr">{value}</p></div>
}
function List({ rows, empty, note }: { rows: React.ReactNode[]; empty: string; note?: string }) {
  return <section className="rounded-2xl border border-slate-200 bg-white">{note && <p className="border-b p-3 text-xs text-slate-500">{note}</p>}{rows.length ? <ul className="divide-y">{rows}</ul> : <p className="p-6 text-center text-sm text-slate-500">{empty}</p>}</section>
}

function SettingsTab({ s, canEdit, webhook }: { s: Settings; canEdit: boolean; webhook: boolean }) {
  const [v, setV] = useState<Settings>(s)
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: () => fetchApi('/api/whatsapp', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['wa-overview'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const num = (k: keyof Settings, en: string, ar: string, hint?: string) => (
    <label className="block text-sm"><span className="font-medium text-slate-700">{L(en, ar)}</span>
      <input type="number" min={0} disabled={!canEdit} value={v[k] as number} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3" data-testid={`wa-set-${k}`} />
      {hint && <span className="text-xs text-slate-400">{hint}</span>}</label>
  )
  const setTpl = (i: number, t: Partial<Tpl>) => setV({ ...v, templates: v.templates.map((x, j) => (j === i ? { ...x, ...t } : x)) })
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {num('monthLimit', 'Messages a month (0 = no limit)', 'رسايل في الشهر (0 = من غير حد)', L('After it, messages go to «send by hand».', 'بعده الرسايل بتروح «ابعتها بإيدك».'))}
        {num('costPerMessage', 'Cost of one message (EGP)', 'تكلفة الرسالة (جنيه)', L('Only for the counter.', 'للعدّاد بس.'))}
        {num('alertPct', 'Alert at (%)', 'نبّهني عند (%)')}
        {num('perMinute', 'Queue speed (messages a minute)', 'سرعة الطابور (رسالة في الدقيقة)', L('Group messages go out at this pace.', 'الرسايل الجماعية بتطلع بالسرعة دي.'))}
      </div>
      <div>
        <p className="text-sm font-bold text-slate-800">{L('Meta message templates', 'قوالب رسايل ميتا')}</p>
        <p className="text-xs text-slate-500">{L('A message sent more than 24 h after the family’s last reply needs a template Meta approved. List ours here, submit them in Meta, then mark the status.', 'الرسالة اللي بتتبعت بعد 24 ساعة من آخر رد للعيلة لازم قالب ميتا وافقت عليه. اكتب قوالبنا هنا، قدّمها في ميتا، وبعدين علّم الحالة.')}</p>
        <ul className="mt-2 space-y-2">
          {v.templates.map((t, i) => (
            <li key={i} className="grid gap-2 rounded-xl border p-2 sm:grid-cols-[1fr_5rem_8rem_auto]">
              <input disabled={!canEdit} value={t.name} onChange={(e) => setTpl(i, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="payment_receipt" dir="ltr" className="h-9 rounded-lg border px-2 text-sm" />
              <select disabled={!canEdit} value={t.lang} onChange={(e) => setTpl(i, { lang: e.target.value as 'ar' | 'en' })} className="h-9 rounded-lg border px-1 text-sm"><option value="ar">عربي</option><option value="en">English</option></select>
              <select disabled={!canEdit} value={t.status} onChange={(e) => setTpl(i, { status: e.target.value as Tpl['status'] })} className="h-9 rounded-lg border px-1 text-sm">
                <option value="DRAFT">{L('Draft', 'مسودة')}</option><option value="SUBMITTED">{L('Submitted', 'اتقدّم')}</option><option value="APPROVED">{L('Approved', 'اتوافق')}</option><option value="REJECTED">{L('Rejected', 'اترفض')}</option>
              </select>
              {canEdit && <button type="button" onClick={() => setV({ ...v, templates: v.templates.filter((_, j) => j !== i) })} className="text-xs text-red-600">{L('Remove', 'شيل')}</button>}
              <textarea disabled={!canEdit} value={t.body} onChange={(e) => setTpl(i, { body: e.target.value })} rows={2} placeholder={L('Text with {{1}} {{2}}', 'النص بـ {{1}} {{2}}')} className="rounded-lg border p-2 text-sm sm:col-span-4" />
            </li>
          ))}
        </ul>
        {canEdit && <button type="button" onClick={() => setV({ ...v, templates: [...v.templates, { name: '', lang: 'ar', purpose: '', body: '', status: 'DRAFT' }] })} className="mt-2 text-sm text-indigo-700 underline">{L('+ Add a template', '+ ضيف قالب')}</button>}
      </div>
      <p className="text-xs text-slate-500">{webhook ? L('Meta’s webhook is set: statuses and replies arrive.', 'الـ webhook بتاع ميتا متظبط: الحالات والردود بتوصل.') : L('Meta’s webhook is not set yet (WHATSAPP_APP_SECRET + WHATSAPP_VERIFY_TOKEN on the host, address /api/webhooks/whatsapp).', 'الـ webhook بتاع ميتا لسه مش متظبط (WHATSAPP_APP_SECRET + WHATSAPP_VERIFY_TOKEN على السيرفر، العنوان /api/webhooks/whatsapp).')}</p>
      {canEdit && <button type="button" disabled={save.isPending} onClick={() => save.mutate()} data-testid="wa-save" className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>}
      {!canEdit && <p className="text-xs text-slate-400">{L('Only who can change settings edits these.', 'التعديل لصاحب صلاحية الإعدادات بس.')}</p>}
    </section>
  )
}
