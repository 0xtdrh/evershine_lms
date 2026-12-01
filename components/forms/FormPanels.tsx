'use client'

/** 6-1 forms: the «share» panel (link, short link, QR, a link per source, WhatsApp), the answers and the numbers of a form. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy, Download, MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import type { Answers, FormField } from '@/lib/forms/rules'
import { FilterBar } from '@/components/ui/filter-bar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'

const origin = () => (typeof window === 'undefined' ? '' : window.location.origin)

export function FormShare({ formId, slug, published }: { formId: string; slug: string; published: boolean }) {
  const [src, setSrc] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const { data, refetch, isFetching } = useQuery({
    queryKey: ['form-link', formId, src],
    queryFn: () => fetchApi<{ path: string; short: string; clicks: number }>(`/api/forms/${formId}/link${src ? `?src=${encodeURIComponent(src)}` : ''}`, { method: 'POST' }),
    enabled: published,
  })
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1500) } catch { notify.error(L('Could not copy', 'ماتنسخش')) } }
  if (!published) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{L('Publish the form first; then its link and QR show here.', 'انشر الفورم الأول، وبعدها اللينك والـ QR يظهروا هنا.')}</p>
  const long = `${origin()}/f/${slug}${src ? `?src=${src}` : ''}`
  const short = data ? `${origin()}${data.short}` : ''
  return (
    <div className="space-y-4">
      <label className="block text-sm text-slate-700">{L('Where will you share it? (optional, e.g. facebook, school-x, flyer)', 'هتنشره فين؟ (اختياري، مثلًا facebook أو school-x أو flyer)')}
        <input dir="ltr" className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3" value={src} onChange={(e) => setSrc(e.target.value.replace(/[^\w-]/g, '').slice(0, 40))} onBlur={() => refetch()} />
      </label>
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start">
        <div className="rounded-xl bg-white p-2 keep-light" id="form-qr">{short ? <QRCodeSVG value={short} size={168} level="M" includeMargin={false} /> : <div className="h-[168px] w-[168px] animate-pulse rounded bg-slate-100" />}</div>
        <div className="min-w-0 flex-1 space-y-2">
          {[short, long].filter(Boolean).map((u) => (
            <button key={u} type="button" onClick={() => copy(u)} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 px-3 text-start text-sm active:scale-[0.99]">
              <span dir="ltr" className="min-w-0 flex-1 truncate text-slate-700">{u}</span>{copied === u ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-400" />}
            </button>
          ))}
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(short || long)}`} target="_blank" rel="noopener" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>
            <a href={`/f/${slug}${src ? `?src=${src}` : ''}`} target="_blank" rel="noopener" className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-sm">{L('Open it', 'افتحه')}</a>
            <button type="button" onClick={() => { const svg = document.querySelector('#form-qr svg'); if (!svg) return; const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `qr-${slug}.svg`; a.click() }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm"><Download className="h-4 w-4" />QR</button>
          </div>
          {data && <p className="text-xs text-slate-500">{isFetching ? '…' : L(`Opened by the short link ${data.clicks} time(s)`, `اتفتح من اللينك القصير ${data.clicks} مرة`)}</p>}
        </div>
      </div>
    </div>
  )
}

type Resp = { guardianId: string | null; id: string; createdAt: string; status: string; name: string | null; phone: string | null; source: string | null; note: string | null; assignedTo: string | null; answers: Answers; tags: string[] | null }
const RSTATUS: Record<string, [string, string, string]> = {
  NEW: ['New', 'جديد', 'bg-indigo-100 text-indigo-800'], PENDING: ['Waits for approval', 'مستني موافقة', 'bg-amber-100 text-amber-800'], REVIEWED: ['Seen', 'اتشاف', 'bg-slate-100 text-slate-700'],
  ACCEPTED: ['Accepted', 'اتقبل', 'bg-emerald-100 text-emerald-800'], REJECTED: ['Refused', 'اترفض', 'bg-rose-100 text-rose-700'],
}

export function showAnswer(f: FormField, v: unknown, names: Record<string, string> = {}): string {
  if (v == null || v === '') return '—'
  if (f.type === 'REF') return names[String(v)] ?? String(v)
  if (f.type === 'CONTACT') { const c = v as Record<string, string>; return [`${c.firstName ?? ''} ${c.lastName ?? ''}`.trim(), c.phone, c.email].filter(Boolean).join(' · ') }
  if (f.type === 'CHILDREN') return (v as { firstName?: string; dob?: string; gender?: string }[]).map((c) => `${c.firstName ?? ''}${c.dob ? ` (${c.dob})` : ''}`).join('، ') || '—'
  const label = (id: string) => { const o = f.options?.find((x) => x.id === id); return o ? L(o.labelEn || o.labelAr, o.labelAr || o.labelEn) : id }
  if (Array.isArray(v)) return v.map((x) => label(String(x))).join('، ')
  if (f.type === 'SINGLE' || f.type === 'IMAGE_CHOICE') return label(String(v))
  if (typeof v === 'boolean') return v ? L('Yes', 'أيوه') : L('No', 'لأ')
  if (f.type === 'RATING') return '⭐'.repeat(Number(v) || 0)
  return String(v)
}

export function FormAnswers({ formId, fields, canApprove, canExport }: { formId: string; fields: FormField[]; canApprove: boolean; canExport: boolean }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ q: '', status: '', mine: '' })
  const [open, setOpen] = useState<Resp | null>(null)
  const qs = new URLSearchParams({ ...(f.q ? { q: f.q } : {}), ...(f.status ? { status: f.status } : {}), ...(f.mine ? { mine: '1' } : {}) }).toString()
  const { data, isLoading } = useQuery({ queryKey: ['form-answers', formId, qs], queryFn: () => fetchApi<{ total: number; rows: Resp[]; refNames: Record<string, string> }>(`/api/forms/${formId}/responses?${qs}`) })
  const save = useMutation({
    mutationFn: (p: { id: string; status?: string; note?: string }) => fetchApi(`/api/forms/${formId}/responses/${p.id}`, { method: 'PATCH', body: JSON.stringify({ status: p.status, note: p.note }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['form-answers', formId] }); qc.invalidateQueries({ queryKey: ['forms'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const shown = fields.filter((x) => x.type !== 'TEXT_BLOCK')
  return (
    <div className="space-y-3">
      <FilterBar
        search={{ value: f.q, onChange: (q) => setF({ ...f, q }), placeholder: L('Name, mobile or e-mail…', 'الاسم أو الموبايل أو الإيميل…') }}
        quick={[
          ...(['NEW', 'PENDING', 'ACCEPTED'] as const).map((s) => ({ key: s, active: f.status === s, onClick: () => setF({ ...f, status: f.status === s ? '' : s }), label: L(RSTATUS[s][0], RSTATUS[s][1]) })),
          { key: 'mine', active: !!f.mine, onClick: () => setF({ ...f, mine: f.mine ? '' : '1' }), label: L('Given to me', 'متوزّع عليّا') },
        ]}
        active={[f.status, f.mine].filter(Boolean).length}
        onReset={() => setF({ q: '', status: '', mine: '' })}
      >
        {canExport && <a href={`/api/forms/${formId}/responses?format=xlsx&lang=${L('en', 'ar')}`} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm"><Download className="h-4 w-4" />Excel</a>}
      </FilterBar>
      {isLoading ? <PageSkeleton variant="list" rows={4} title={false} /> : !data?.rows.length ? (
        <p className="py-10 text-center text-sm text-slate-400">{L('No answers yet.', 'لسه مفيش ردود.')}</p>
      ) : (
        <div className="tn-stagger space-y-2">
          <p className="text-xs text-slate-500">{data.total} {L('answer(s)', 'رد')}</p>
          {data.rows.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpen(r)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-start active:scale-[0.99]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-slate-900">{r.name || r.phone || L('Answer', 'رد')}</span>
                <span className="block text-xs text-slate-500" dir="auto">{new Date(r.createdAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}{r.source ? ` · ${r.source}` : ''}{r.assignedTo ? ` · ${r.assignedTo}` : ''}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${RSTATUS[r.status]?.[2] ?? ''}`}>{L(RSTATUS[r.status]?.[0] ?? r.status, RSTATUS[r.status]?.[1] ?? r.status)}</span>
            </button>
          ))}
        </div>
      )}
      <BottomSheet open={!!open} onClose={() => setOpen(null)} title={open?.name || L('Answer', 'رد')}>
        {open && (
          <div className="space-y-3">
            <dl className="space-y-2">
              {shown.map((x) => (
                <div key={x.id} className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-xs text-slate-500">{L(x.labelEn || x.labelAr, x.labelAr || x.labelEn)}</dt>
                  <dd className="mt-0.5 whitespace-pre-line text-sm font-medium text-slate-900" dir="auto">{showAnswer(x, open.answers[x.id], data?.refNames)}</dd>
                </div>
              ))}
            </dl>
            {open.phone && <a href={`https://wa.me/${open.phone.replace(/\D/g, '').replace(/^0/, '20')}`} target="_blank" rel="noopener" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
            <AnswerMessages formId={formId} rid={open.id} />
            {open.guardianId && <SetupLinkButton formId={formId} rid={open.id} />}
            <NoteBox key={open.id} initial={open.note ?? ''} onSave={(note) => save.mutate({ id: open.id, note })} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={save.isPending} onClick={() => { save.mutate({ id: open.id, status: 'REVIEWED' }); setOpen(null) }} className="min-h-11 rounded-xl border border-slate-200 text-sm font-semibold">{L('Mark as seen', 'اتشاف')}</button>
              {canApprove && <button type="button" disabled={save.isPending} onClick={() => { save.mutate({ id: open.id, status: 'ACCEPTED' }); setOpen(null) }} className="min-h-11 rounded-xl bg-emerald-600 text-sm font-semibold text-white">{L('Accept', 'اقبل')}</button>}
              {canApprove && <button type="button" disabled={save.isPending} onClick={() => { save.mutate({ id: open.id, status: 'REJECTED' }); setOpen(null) }} className="col-span-2 min-h-11 rounded-xl border border-rose-200 text-sm font-semibold text-rose-700">{L('Refuse', 'ارفض')}</button>}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  )
}

type Msg = { id: string; channel: string; status: string; reason: string | null; subject: string | null; toEmail: string | null; toPhone: string | null; createdAt: string; link: string | null }
const MSG_STATUS: Record<string, [string, string, string]> = { SENT: ['Sent', 'اتبعتت', 'text-emerald-700'], MANUAL: ['Waits for your click', 'مستنية ضغطتك', 'text-amber-700'], SKIPPED: ['Not sent', 'ماتبعتتش', 'text-slate-500'], FAILED: ['Failed', 'فشلت', 'text-rose-700'] }
const MSG_REASON: Record<string, [string, string]> = { NO_EMAIL: ['no e-mail', 'مفيش إيميل'], NO_PHONE: ['no mobile', 'مفيش موبايل'], NO_ACCOUNT: ['no account', 'مفيش حساب'], NO_CONSENT: ['did not agree to offers', 'ماوافقش على العروض'], NO_EMAIL_SERVICE: ['the e-mail service is not set up yet', 'خدمة الإيميل لسه مش متظبطة'], SEND_FAILED: ['send failed', 'الإرسال فشل'], BAD_PHONE: ['wrong mobile', 'موبايل غلط'] }

/** 6-2: what was sent about this answer; a WhatsApp waiting for staff opens with one click. */
function AnswerMessages({ formId, rid }: { formId: string; rid: string }) {
  const { data } = useQuery({ queryKey: ['answer-messages', rid], queryFn: () => fetchApi<Msg[]>(`/api/forms/${formId}/responses/${rid}/messages`) })
  if (!data?.length) return null
  const ch = (c: string) => (c === 'EMAIL' ? '✉️' : c === 'WHATSAPP' ? '💬' : '🔔')
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 p-2.5">
      <p className="text-xs font-semibold text-slate-600">{L('Messages', 'الرسايل')}</p>
      {data.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{ch(m.channel)}</span>
          <span className={`font-medium ${MSG_STATUS[m.status]?.[2] ?? ''}`}>{L(MSG_STATUS[m.status]?.[0] ?? m.status, MSG_STATUS[m.status]?.[1] ?? m.status)}</span>
          {m.reason && MSG_REASON[m.reason] && <span className="text-xs text-slate-500">({L(MSG_REASON[m.reason][0], MSG_REASON[m.reason][1])})</span>}
          {m.link && <a href={m.link} target="_blank" rel="noopener" className="ms-auto inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white"><MessageCircle className="h-3.5 w-3.5" />{L('Send on WhatsApp', 'ابعتها واتساب')}</a>}
        </div>
      ))}
    </div>
  )
}

/** owner 1/12: the family account made by the form gets its password link from staff (after a call), by WhatsApp. */
function SetupLinkButton({ formId, rid }: { formId: string; rid: string }) {
  const send = useMutation({
    mutationFn: () => fetchApi<{ whatsapp: string | null }>(`/api/forms/${formId}/responses/${rid}/setup-link`, { method: 'POST' }),
    onSuccess: (r) => { if (r.whatsapp) window.open(r.whatsapp, '_blank', 'noopener'); else notify.error(L('No valid mobile', 'مفيش موبايل صحيح')) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-1 rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5">
      <p className="text-xs text-indigo-900">{L('Call the family first to make sure the mobile is theirs, then send them the link to choose their password.', 'كلّم العيلة الأول واتأكد إن الموبايل بتاعهم، وبعدين ابعتلهم لينك يختاروا منه كلمة السر.')}</p>
      <button type="button" disabled={send.isPending} onClick={() => send.mutate()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white disabled:opacity-60">
        <MessageCircle className="h-4 w-4" />{L('Send the account link on WhatsApp', 'ابعت لينك الحساب على واتساب')}
      </button>
    </div>
  )
}

function NoteBox({ initial, onSave }: { initial: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(initial)
  return (
    <div className="space-y-1.5">
      <textarea dir="auto" className="h-20 w-full rounded-xl border border-slate-200 p-2 text-sm" placeholder={L('A note for the team…', 'ملاحظة للفريق…')} value={v} onChange={(e) => setV(e.target.value)} />
      {v !== initial && <button type="button" onClick={() => onSave(v)} className="text-sm font-semibold text-indigo-600">{L('Save the note', 'احفظ الملاحظة')}</button>}
    </div>
  )
}

type Stats = { views: number; visitors: number; sent: number; rate: number | null; steps: { step: number; reached: number }[]; sources: { source: string; count: number }[]; statuses: Record<string, number>; fields: { id: string; labelEn: string; labelAr: string; type: string; options: { id: string; labelEn: string; labelAr: string }[] }[]; choices: Record<string, Record<string, number>> }

export function FormNumbers({ formId }: { formId: string }) {
  const { data, isLoading } = useQuery({ queryKey: ['form-stats', formId], queryFn: () => fetchApi<Stats>(`/api/forms/${formId}/stats`) })
  if (isLoading || !data) return <PageSkeleton variant="cards" rows={3} title={false} />
  const tile = (n: number | string, en: string, ar: string) => <div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-2xl font-bold text-slate-900">{n}</p><p className="text-xs text-slate-500">{L(en, ar)}</p></div>
  const maxStep = Math.max(1, data.visitors, ...data.steps.map((s) => s.reached))
  return (
    <div className="space-y-4">
      <div className="tn-stagger grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tile(data.views, 'Opened', 'اتفتح')}{tile(data.visitors, 'Visitors', 'زوار')}{tile(data.sent, 'Sent', 'اتبعت')}{tile(data.rate != null ? `${data.rate}%` : '—', 'Of visitors sent it', 'من الزوار بعتوه')}
      </div>
      {data.steps.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-800">{L('Where people stop', 'الناس بتقف فين')}</p>
          {[{ step: 1, reached: data.visitors }, ...data.steps.filter((s) => s.step > 1)].map((s) => (
            <div key={s.step} className="flex items-center gap-2 text-xs"><span className="w-16 shrink-0 text-slate-500">{L(`Step ${s.step}`, `خطوة ${s.step}`)}</span><div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${(s.reached / maxStep) * 100}%` }} /></div><span className="w-8 text-end">{s.reached}</span></div>
          ))}
          <div className="flex items-center gap-2 text-xs"><span className="w-16 shrink-0 text-slate-500">{L('Sent', 'اتبعت')}</span><div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${(data.sent / maxStep) * 100}%` }} /></div><span className="w-8 text-end">{data.sent}</span></div>
        </div>
      )}
      {data.sources.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-sm font-semibold text-slate-800">{L('Where answers came from', 'الردود جت منين')}</p>
          {data.sources.map((s) => <div key={s.source} className="flex justify-between border-t border-slate-100 py-1.5 text-sm first:border-0"><span>{s.source === 'direct' ? L('Direct link', 'لينك مباشر') : s.source}</span><b>{s.count}</b></div>)}
        </div>
      )}
      {data.fields.map((fl) => {
        const c = data.choices[fl.id] ?? {}
        const total = Object.values(c).reduce((a, b) => a + b, 0)
        if (!total) return null
        const opts = fl.type === 'YES_NO' ? [{ id: 'true', labelEn: 'Yes', labelAr: 'أيوه' }, { id: 'false', labelEn: 'No', labelAr: 'لأ' }] : fl.type === 'RATING' ? [1, 2, 3, 4, 5].map((n) => ({ id: String(n), labelEn: '⭐'.repeat(n), labelAr: '⭐'.repeat(n) })) : fl.options
        return (
          <div key={fl.id} className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-sm font-semibold text-slate-800">{L(fl.labelEn || fl.labelAr, fl.labelAr || fl.labelEn)}</p>
            {opts.map((o) => (
              <div key={o.id} className="flex items-center gap-2 text-xs"><span className="w-28 shrink-0 truncate">{L(o.labelEn || o.labelAr, o.labelAr || o.labelEn)}</span><div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-500" style={{ width: `${((c[o.id] ?? 0) / total) * 100}%` }} /></div><span className="w-8 text-end">{c[o.id] ?? 0}</span></div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
