'use client'

/**
 * 6-2 (S122 / S123, owner 1/12): the message templates centre — e-mail / WhatsApp / bell templates in Arabic and English
 * with variables, a preview of how each one looks, «send a test to me», and which services are set up. RBAC message_templates.
 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, MessageCircle, Bell, Plus, Send, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import { checkTemplate, emailHtml, fill, pick, type Channel } from '@/lib/messages/render'

type Tpl = { id: string; key: string | null; nameEn: string; nameAr: string; purpose: 'SERVICE' | 'MARKETING'; channels: Channel[]; subjectEn: string | null; subjectAr: string | null; bodyEn: string; bodyAr: string; isActive: boolean }
type Data = { templates: Tpl[]; variables: Record<string, { en: string; ar: string; example: string }>; services: { email: boolean; whatsapp: boolean } }
const CH: Record<Channel, [string, string, typeof Mail]> = { EMAIL: ['E-mail', 'إيميل', Mail], WHATSAPP: ['WhatsApp', 'واتساب', MessageCircle], NOTIFY: ['Bell', 'إشعار', Bell] }
const EMPTY: Tpl = { id: '', key: null, nameEn: '', nameAr: '', purpose: 'SERVICE', channels: ['NOTIFY'], subjectEn: '', subjectAr: '', bodyEn: '', bodyAr: '', isActive: true }
const inp = 'w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'

export default function MessageTemplatesPage() {
  useI18n()
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const { data, isLoading } = useQuery({ queryKey: ['message-templates'], queryFn: () => fetchApi<Data>('/api/message-templates'), enabled: ready && can('message_templates', 'read') })
  const [edit, setEdit] = useState<Tpl | null>(null)
  if (ready && !can('message_templates', 'read')) return <AccessDenied title={L('Message templates', 'قوالب الرسايل')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{L('Message templates', 'قوالب الرسايل')}</h1>
          <p className="text-sm text-slate-500">{L('Write a message once (Arabic + English, with variables) and send it by e-mail, WhatsApp or the bell — from forms and, later, everywhere.', 'اكتب الرسالة مرة واحدة (عربي وإنجليزي بمتغيرات) وابعتها إيميل أو واتساب أو إشعار — من الفورمات، وبعدين من كل حتة.')}</p>
        </div>
        {can('message_templates', 'create') && <button type="button" onClick={() => setEdit({ ...EMPTY })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-semibold text-white max-sm:w-full max-sm:justify-center"><Plus className="h-4 w-4" />{L('New template', 'قالب جديد')}</button>}
      </div>
      {data && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className={`rounded-full px-3 py-1 font-semibold ${data.services.email ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>✉️ {data.services.email ? L('E-mail service on', 'خدمة الإيميل شغالة') : L('E-mail service not set up yet (messages are logged, not sent)', 'خدمة الإيميل لسه مش متظبطة (الرسايل بتتسجل ومابتتبعتش)')}</span>
          <span className={`rounded-full px-3 py-1 font-semibold ${data.services.whatsapp ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>💬 {data.services.whatsapp ? L('WhatsApp sends by itself', 'الواتساب بيتبعت لوحده') : L('WhatsApp: staff send with one click until the API is set up', 'الواتساب: الموظف بيبعته بضغطة لحد ما الـ API يتظبط')}</span>
        </div>
      )}
      {isLoading || !data ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <div className="tn-stagger grid gap-3 sm:grid-cols-2">
          {data.templates.map((t) => (
            <button key={t.id} type="button" onClick={() => setEdit(t)} className={`space-y-2 rounded-2xl border bg-white p-4 text-start transition hover:border-indigo-200 active:scale-[0.99] ${t.isActive ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900">{L(t.nameEn || t.nameAr, t.nameAr || t.nameEn)}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.purpose === 'MARKETING' ? 'bg-pink-100 text-pink-800' : 'bg-slate-100 text-slate-600'}`}>{t.purpose === 'MARKETING' ? L('Offers', 'عروض') : L('Service', 'خدمة')}</span>
              </div>
              <p className="line-clamp-2 text-sm text-slate-500" dir="auto">{pick(t.bodyEn, t.bodyAr, L('en', 'ar') as 'en' | 'ar')}</p>
              <div className="flex gap-1.5">{t.channels.map((c) => { const I = CH[c][2]; return <span key={c} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700"><I className="h-3 w-3" />{L(CH[c][0], CH[c][1])}</span> })}{t.key && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{L('built-in', 'أساسي')}</span>}</div>
            </button>
          ))}
        </div>
      )}
      {edit && data && <Editor key={edit.id || 'new'} t={edit} vars={data.variables} canSave={can('message_templates', edit.id ? 'update' : 'create')} canDelete={can('message_templates', 'delete') && !!edit.id && !edit.key} onClose={() => setEdit(null)} onSaved={() => { qc.invalidateQueries({ queryKey: ['message-templates'] }); setEdit(null) }} />}
    </div>
  )
}

function Editor({ t, vars, canSave, canDelete, onClose, onSaved }: { t: Tpl; vars: Data['variables']; canSave: boolean; canDelete: boolean; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Tpl>(t)
  const [lang, setLang] = useState<'ar' | 'en'>('ar')
  const [focus, setFocus] = useState<'subject' | 'body'>('body')
  const set = (p: Partial<Tpl>) => setV((x) => ({ ...x, ...p }))
  const problems = checkTemplate({ bodyEn: v.bodyEn, bodyAr: v.bodyAr, subjectEn: v.subjectEn, subjectAr: v.subjectAr, channels: v.channels })
  const example = useMemo(() => Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, x.example])), [vars])
  const save = useMutation({
    mutationFn: () => fetchApi(v.id ? `/api/message-templates/${v.id}` : '/api/message-templates', { method: v.id ? 'PATCH' : 'POST', body: JSON.stringify({ nameEn: v.nameEn, nameAr: v.nameAr, purpose: v.purpose, channels: v.channels, subjectEn: v.subjectEn || null, subjectAr: v.subjectAr || null, bodyEn: v.bodyEn, bodyAr: v.bodyAr, isActive: v.isActive }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const test = useMutation({
    mutationFn: () => fetchApi<{ channel: string; status: string; reason?: string; link?: string | null }[]>(`/api/message-templates/${v.id}/test`, { method: 'POST', body: JSON.stringify({ lang }) }),
    onSuccess: (r) => { const wa = r.find((x) => x.link); if (wa?.link) window.open(wa.link, '_blank', 'noopener'); notify.success(r.map((x) => `${x.channel}: ${x.status}${x.reason ? ` (${x.reason})` : ''}`).join(' · ') || L('Nothing to send', 'مفيش حاجة تتبعت')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const del = useMutation({ mutationFn: () => fetchApi(`/api/message-templates/${v.id}`, { method: 'DELETE' }), onSuccess: onSaved, onError: (e: Error) => notify.error(e.message) })
  const insert = (k: string) => {
    const field = focus === 'subject' ? (lang === 'ar' ? 'subjectAr' : 'subjectEn') : (lang === 'ar' ? 'bodyAr' : 'bodyEn')
    set({ [field]: `${(v[field] as string) ?? ''}{${k}}` } as Partial<Tpl>)
  }
  const body = fill(lang === 'ar' ? v.bodyAr || v.bodyEn : v.bodyEn || v.bodyAr, example)
  return (
    <BottomSheet open onClose={onClose} title={v.id ? L('Edit template', 'تعديل القالب') : L('New template', 'قالب جديد')} wide>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{L('Name (Arabic)', 'الاسم (عربي)')}<input dir="rtl" className={`${inp} h-11`} value={v.nameAr} onChange={(e) => set({ nameAr: e.target.value })} /></label>
          <label className="text-xs text-slate-600">{L('Name (English)', 'الاسم (إنجليزي)')}<input dir="ltr" className={`${inp} h-11`} value={v.nameEn} onChange={(e) => set({ nameEn: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['EMAIL', 'WHATSAPP', 'NOTIFY'] as Channel[]).map((c) => { const on = v.channels.includes(c); const I = CH[c][2]; return <button key={c} type="button" aria-pressed={on} onClick={() => set({ channels: on ? v.channels.filter((x) => x !== c) : [...v.channels, c] })} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}><I className="h-4 w-4" />{L(CH[c][0], CH[c][1])}</button> })}
          <select className={`${inp} h-10 w-auto`} value={v.purpose} onChange={(e) => set({ purpose: e.target.value as Tpl['purpose'] })}>
            <option value="SERVICE">{L('Service (always sent)', 'خدمة (بتتبعت دايمًا)')}</option>
            <option value="MARKETING">{L('Offers (only to who agreed, with «stop»)', 'عروض (للي وافق بس، وفيها «وقّف»)')}</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={v.isActive} onChange={(e) => set({ isActive: e.target.checked })} />{L('On', 'شغال')}</label>
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">{(['ar', 'en'] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={`h-9 flex-1 rounded-lg font-semibold ${lang === l ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{l === 'ar' ? 'عربي' : 'English'}</button>)}</div>
        {v.channels.includes('EMAIL') && <label className="block text-xs text-slate-600">{L('E-mail subject', 'عنوان الإيميل')}<input dir={lang === 'ar' ? 'rtl' : 'ltr'} onFocus={() => setFocus('subject')} className={`${inp} h-11`} value={(lang === 'ar' ? v.subjectAr : v.subjectEn) ?? ''} onChange={(e) => set(lang === 'ar' ? { subjectAr: e.target.value } : { subjectEn: e.target.value })} /></label>}
        <label className="block text-xs text-slate-600">{L('The message', 'الرسالة')}<textarea dir={lang === 'ar' ? 'rtl' : 'ltr'} onFocus={() => setFocus('body')} className={`${inp} h-40 py-2`} value={lang === 'ar' ? v.bodyAr : v.bodyEn} onChange={(e) => set(lang === 'ar' ? { bodyAr: e.target.value } : { bodyEn: e.target.value })} /></label>
        <div className="space-y-1">
          <p className="text-xs text-slate-500">{L('Tap to add a variable:', 'دوس علشان تضيف متغيّر:')}</p>
          <div className="flex flex-wrap gap-1.5">{Object.entries(vars).map(([k, x]) => <button key={k} type="button" onClick={() => insert(k)} className="min-h-8 rounded-full border border-violet-200 bg-violet-50 px-2.5 text-xs text-violet-800">{L(x.en, x.ar)} <span dir="ltr" className="opacity-60">{`{${k}}`}</span></button>)}</div>
        </div>
        {problems.length > 0 && <ul className="space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{problems.map((p) => <li key={p}>• {L(p.split(' · ')[0], p.split(' · ')[1] ?? p)}</li>)}</ul>}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-800">{L('How it looks (with example values)', 'شكلها (بقيم مثال)')}</p>
          {v.channels.includes('WHATSAPP') && <div className="max-w-sm whitespace-pre-line rounded-2xl rounded-tl-sm bg-[#dcf8c6] p-3 text-sm text-slate-900 shadow-sm" dir="auto">{body || '—'}</div>}
          {v.channels.includes('EMAIL') && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <p className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800" dir="auto">✉️ {fill((lang === 'ar' ? v.subjectAr || v.subjectEn : v.subjectEn || v.subjectAr) || '', example) || '—'}</p>
              <iframe title="email" className="h-72 w-full bg-white" sandbox="" srcDoc={emailHtml({ body: body || '—', lang, unsubscribeUrl: v.purpose === 'MARKETING' ? '#' : null, logoUrl: '/brand/bglogo.png' })} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {canSave && <button type="button" disabled={save.isPending || problems.length > 0 || !v.nameAr.trim()} onClick={() => save.mutate()} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>}
          {v.id && <button type="button" disabled={test.isPending} onClick={() => test.mutate()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm"><Send className="h-4 w-4" />{L('Send a test to me', 'ابعت تجربة ليّا')}</button>}
          {canDelete && <button disabled={del.isPending} type="button" onClick={async () => { if (await ask(L('Delete this template?', 'تمسح القالب ده؟'))) del.mutate() }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-sm text-rose-700"><Trash2 className="h-4 w-4" />{L('Delete', 'امسح')}</button>}
        </div>
      </div>
    </BottomSheet>
  )
}
