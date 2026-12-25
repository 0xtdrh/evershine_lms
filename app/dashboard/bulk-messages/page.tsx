'use client'

/**
 * Batch B (owner 5/12): «Bulk WhatsApp» — one message to a list of families. Pick the list, write the message
 * ({parent} / {child}), see the names first, untick anyone, then send: in the app (+ WhatsApp once the API is connected),
 * a WhatsApp link per family for sending by hand now, and a contact-log line for each.
 */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { MessageCircle, Send, Users } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'

type Kind = 'GROUP' | 'BRANCH' | 'LATE_INVOICES' | 'ABSENT_TODAY' | 'WAITING_LIST' | 'CHOSEN'
type Row = { studentId: string; guardianId: string | null; child: string; parent: string | null; phone: string | null; group: string | null; amount: string | null; message: string; link: string | null }
const KINDS: [Kind, string, string][] = [
  ['GROUP', 'A group', 'جروب'], ['BRANCH', 'A branch', 'فرع'], ['LATE_INVOICES', 'Late invoices', 'فواتير متأخرة'],
  ['ABSENT_TODAY', 'Absent today', 'غايبين النهارده'], ['WAITING_LIST', 'Waiting list', 'قايمة الانتظار'],
]
const asList = <T,>(x: T[] | { data: T[] } | undefined): T[] => (Array.isArray(x) ? x : x?.data ?? [])

export default function BulkMessagesPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  // S347 (fix batch 22/12): «message the ticked students» from the students list opens here with ?kind=CHOSEN&ids=…
  const [chosen] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('ids') ?? ''))
  const [kind, setKind] = useState<Kind>(chosen ? 'CHOSEN' : 'GROUP')
  const [groupId, setGroupId] = useState('')
  const [campusId, setCampusId] = useState('')
  const [text, setText] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [result, setResult] = useState<{ families: number; delivered: number; already?: number } | null>(null)
  const { data: groups } = useQuery({ queryKey: ['bulk-groups'], queryFn: () => fetchApi<{ id: string; label: string }[] | { data: { id: string; label: string }[] }>('/api/groups?status=ACTIVE&kind=ALL&limit=300'), enabled: ready && can('bulk_messages', 'read') })
  const { data: campuses } = useQuery({ queryKey: ['bulk-campuses'], queryFn: () => fetchApi<{ id: string; name: string }[] | { data: { id: string; name: string }[] }>('/api/campuses'), enabled: ready && can('bulk_messages', 'read') })
  type Tpl = { id: string; nameAr: string; nameEn: string; bodyAr: string; bodyEn: string; channels: string[]; isActive: boolean }
  const { data: templates } = useQuery({ queryKey: ['bulk-templates'], queryFn: () => fetchApi<Tpl[] | { data: Tpl[] }>('/api/message-templates').catch(() => [] as Tpl[]), enabled: ready && can('bulk_messages', 'read'), retry: false })
  const tpls = asList(templates).filter((t) => t.isActive && (t.channels ?? []).includes('WHATSAPP'))
  const params = () => new URLSearchParams({ kind, ...(kind === 'GROUP' ? { groupId } : {}), ...(kind === 'BRANCH' ? { campusId } : {}), ...(kind === 'CHOSEN' ? { ids: chosen } : {}), ...(text ? { text } : {}) }).toString()
  const preview = useMutation({
    mutationFn: () => fetchApi<Row[]>(`/api/bulk-messages?${params()}`),
    onSuccess: (r) => { setRows(r); setOff(new Set()); setResult(null) },
    onError: (e: Error) => notify.error(e.message),
  })
  const send = useMutation({
    mutationFn: (studentIds: string[]) => fetchApi<{ families: number; delivered: number; already?: number }>('/api/bulk-messages', { method: 'POST', body: JSON.stringify({ kind, groupId: groupId || undefined, campusId: campusId || undefined, ...(kind === 'CHOSEN' ? { ids: chosen } : {}), text, studentIds }) }),
    onSuccess: (r) => { setResult(r); notify.success(L(`Sent to ${r.families - (r.already ?? 0)} families`, `اتبعتت لـ ${r.families - (r.already ?? 0)} عيلة`)) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('bulk_messages', 'read')) return <AccessDenied title={L('Bulk WhatsApp', 'رسائل واتساب جماعية')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const picked = (rows ?? []).filter((r) => !off.has(r.studentId))
  const needsPick = (kind === 'GROUP' && !groupId) || (kind === 'BRANCH' && !campusId)
  // a message sent by hand from its row is written in the contact log too (after «Send» every row already has its line)
  const logOne = (r: Row) => { void fetchApi('/api/contact-logs', { method: 'POST', body: JSON.stringify({ studentId: r.studentId, guardianId: r.guardianId ?? null, channel: 'WHATSAPP', reason: kind === 'LATE_INVOICES' ? 'PAYMENT' : kind === 'ABSENT_TODAY' ? 'ABSENCE' : 'OTHER', summary: (r.message ?? '').slice(0, 300), auto: true }) }).catch(() => undefined) }
  const doSend = async () => {
    if (!picked.length) return
    if (picked.length > 300) return notify.error(L('At most 300 families at a time', '300 عيلة بالكتير في المرة'))
    if (await ask(L(`Send this message to ${picked.length} families?`, `تبعت الرسالة دي لـ ${picked.length} عيلة؟`), { yes: L('Send', 'ابعت') })) send.mutate(picked.map((r) => r.studentId))
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><MessageCircle className="h-5 w-5 text-emerald-600" /> {L('Bulk WhatsApp', 'رسائل واتساب جماعية')}</h1>
        <p className="text-sm text-slate-500">{L('One message to a list of families. You see the names before anything is sent.', 'رسالة واحدة لقايمة عائلات. بتشوف الأسامي قبل ما أي حاجة تتبعت.')}</p>
      </div>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-2" role="tablist">
          {[...KINDS, ...(chosen ? [['CHOSEN', `Ticked students (${chosen.split(',').length})`, `الطلاب المختارين (${chosen.split(',').length})`] as [Kind, string, string]] : [])].map(([k, en, ar]) => (
            <button key={k} type="button" data-testid={`bulk-kind-${k}`} onClick={() => { setKind(k); setRows(null) }} className={`min-h-10 rounded-full border px-3 text-sm ${kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700'}`}>{L(en, ar)}</button>
          ))}
        </div>
        {kind === 'GROUP' && (
          <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={groupId} onChange={(e) => { setGroupId(e.target.value); setRows(null) }}>
            <option value="">{L('Pick a group…', 'اختار الجروب…')}</option>
            {asList(groups).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        )}
        {kind === 'BRANCH' && (
          <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={campusId} onChange={(e) => { setCampusId(e.target.value); setRows(null) }}>
            <option value="">{L('Pick a branch…', 'اختار الفرع…')}</option>
            {asList(campuses).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        {tpls.length > 0 && (
          <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value="" onChange={(e) => { const t = tpls.find((x) => x.id === e.target.value); if (t) { setText(L(t.bodyEn, t.bodyAr)); setRows(null) } }}>
            <option value="">{L('Start from a message template…', 'ابدأ من قالب رسالة…')}</option>
            {tpls.map((t) => <option key={t.id} value={t.id}>{L(t.nameEn, t.nameAr)}</option>)}
          </select>
        )}
        <div>
          <textarea data-testid="bulk-text" rows={4} maxLength={1000} className="w-full rounded-xl border border-slate-200 p-3 text-sm" placeholder={L('Hello {parent}, …', 'أهلاً {parent}، …')} value={text} onChange={(e) => { setText(e.target.value); setRows(null) }} />
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {L('Add:', 'ضيف:')}
            {[['{parent}', L("parent's name", 'اسم وليّ الأمر')], ['{child}', L("child's name", 'اسم الطفل')], ['{group}', L('group', 'الجروب')], ['{amount}', L('amount due', 'المبلغ المطلوب')], ['{staff}', L('your name', 'اسمك')], ['{عنده}', L('has (follows boy / girl)', 'عنده / عندها حسب الطفل')]].map(([p, label]) => (
              <button key={p} type="button" onClick={() => setText(`${text}${text && !text.endsWith(' ') ? ' ' : ''}${p}`)} className="rounded-full border border-slate-200 px-2 py-1">{label}</button>
            ))}
            <span className="ms-auto">{text.length}/1000</span>
          </div>
        </div>
        <button type="button" data-testid="bulk-preview" disabled={needsPick || text.trim().length < 5 || preview.isPending} onClick={() => preview.mutate()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50"><Users className="h-4 w-4" /> {L('Show the families', 'اعرض العائلات')}</button>
      </section>
      {rows && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4" data-testid="bulk-list">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{L(`${picked.length} of ${rows.length} families`, `${picked.length} من ${rows.length} عيلة`)}</p>
            <button type="button" className="text-xs text-indigo-700" onClick={() => setOff(off.size ? new Set() : new Set(rows.map((r) => r.studentId)))}>{off.size ? L('Tick all', 'علّم الكل') : L('Untick all', 'شيل الكل')}</button>
            {can('bulk_messages', 'create') && <button type="button" data-testid="bulk-send" disabled={!picked.length || send.isPending || !!result} onClick={doSend} className="ms-auto inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4" /> {L('Send', 'ابعت')}</button>}
          </div>
          {result && <p className="rounded-xl bg-emerald-50 p-2 text-sm text-emerald-900" data-testid="bulk-result">{L(`Sent in the app to ${result.delivered} of ${result.families}. To send on WhatsApp now, tap the green button on each row.`, `اتبعتت في التطبيق لـ ${result.delivered} من ${result.families}. عشان تبعتها واتساب دلوقتي دوس الزرار الأخضر في كل سطر.`)}{!!result.already && <span className="block font-semibold">{L(`${result.already} already got this same message in the last hour — not sent again.`, `${result.already} وصلتهم نفس الرسالة في آخر ساعة، فمااتبعتتش تاني.`)}</span>}</p>}
          {rows.length > 300 && <p className="text-xs text-rose-600">{L('More than 300 — untick some (at most 300 at a time).', 'أكتر من 300 — شيل شوية (300 بالكتير في المرة).')}</p>}
          {!rows.length ? <p className="py-4 text-center text-sm text-slate-500">{L('Nobody in this list.', 'مفيش حد في القايمة دي.')}</p> : rows.map((r) => (
            <div key={r.studentId} className="flex items-start gap-2 rounded-xl border border-slate-100 p-2 text-sm">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={!off.has(r.studentId)} onChange={() => { const n = new Set(off); if (n.has(r.studentId)) n.delete(r.studentId); else n.add(r.studentId); setOff(n) }} aria-label={r.child} />
              <div className="min-w-0 flex-1">
                <p><b>{r.child}</b> <span className="text-xs text-slate-500">{[r.parent, r.group, r.amount && `${r.amount} ${L('EGP', 'ج.م')}`].filter(Boolean).join(' · ')}</span></p>
                <p className="truncate text-xs text-slate-500">{r.message}</p>
              </div>
              {r.link ? <a href={r.link} onClick={() => { if (!result) logOne(r) }} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">WhatsApp</a> : <span className="text-xs text-slate-400">{L('no mobile', 'مفيش موبايل')}</span>}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
