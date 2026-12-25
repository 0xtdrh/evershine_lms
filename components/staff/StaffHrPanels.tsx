'use client'

/**
 * Staff profile extras (owner 4/12): S306 «استلام موظف جديد» (steps + first-week tasks + a follow-up task for the manager)
 * and S310 «ملف الموظف» (hire date, contract, probation, papers kept privately in our database, alerts before the end).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, FileText, Paperclip, Trash2, Upload } from 'lucide-react'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { formatDateL } from '@/lib/i18n/money'
import { ask } from '@/components/ui/confirm-dialog'
import { CONTRACT_AR, CONTRACT_TYPES, DOC_AR, DOC_KINDS, DOC_MAX_BYTES, DOC_TYPES } from '@/lib/staff/hr-rules'

type FileRow = { hireDate: string | null; contractType: string | null; contractStart: string | null; contractEnd: string | null; probationEnd: string | null; jobDescription: string | null; notes: string | null; leaveDays: string | null }
type Doc = { id: string; kind: string; fileName: string; mime: string; size: number; createdAt: string }
type FileData = { file: FileRow | null; documents: Doc[]; alerts: { key: string; kind: string; date: string; days: number }[] }
type Onboard = { started: string | null; doneAt: string | null; steps: { key: string; en: string; ar: string; done: boolean }[]; done: number; total: number; complete: boolean; tasks: { id: string; title: string; status: string; dueDate: string | null }[] }

const EMPTY: FileRow = { hireDate: null, contractType: null, contractStart: null, contractEnd: null, probationEnd: null, jobDescription: null, notes: null, leaveDays: null }
const CONTRACT_EN: Record<string, string> = { PERMANENT: 'Permanent', FIXED: 'Fixed term', PART_TIME: 'Part time', TRAINEE: 'Trainee', FREELANCE: 'Freelance' }
const DOC_EN: Record<string, string> = { ID_CARD: 'ID card photo', CONTRACT: 'Contract', CERTIFICATE: 'Certificate', OTHER: 'Other' }

export function OnboardingPanel({ userId, self }: { userId: string; self: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['staff-onboard', userId], queryFn: () => fetchApi<Onboard>(`/api/staff/${userId}/onboarding`) })
  const start = useMutation({
    mutationFn: () => fetchApi<Onboard>(`/api/staff/${userId}/onboarding`, { method: 'POST' }),
    onSuccess: () => { notify.success(L('Started: first-week tasks + a follow-up task for the manager', 'بدأ: مهام أول أسبوع + مهمة متابعة للمدير')); qc.invalidateQueries({ queryKey: ['staff-onboard', userId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const pct = Math.round((data.done / data.total) * 100)
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid="staff-onboarding">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">{L('Onboarding', 'استلام الموظف')}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${data.complete ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{data.done}/{data.total}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
      <ul className="grid gap-1 sm:grid-cols-2">
        {data.steps.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5 text-xs">
            {s.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
            <span className={s.done ? 'text-slate-700' : 'text-slate-500'}>{L(s.en, s.ar)}</span>
          </li>
        ))}
      </ul>
      {!data.started && !self && (
        <button type="button" disabled={start.isPending} onClick={async () => { if (await ask(L('Start onboarding? First-week tasks go to this person and a follow-up task goes to the direct manager.', 'تبدأ الاستلام؟ هتتعمل مهام أول أسبوع للموظف، ومهمة متابعة لمديره المباشر.'))) start.mutate() }} className="min-h-11 w-full rounded-xl bg-indigo-600 px-4 font-semibold text-white disabled:opacity-50" data-testid="onboard-start">
          {L('Start onboarding', 'ابدأ الاستلام')}
        </button>
      )}
      {data.tasks.length > 0 && (
        <div className="space-y-1 border-t border-slate-100 pt-2">
          <p className="text-xs font-semibold text-slate-600">{L('First-week tasks', 'مهام أول أسبوع')}</p>
          {data.tasks.map((t) => <p key={t.id} className="flex justify-between gap-2 text-xs"><span className={t.status === 'DONE' ? 'text-slate-400 line-through' : 'text-slate-700'}>{t.title}</span><span className="shrink-0 text-slate-400">{t.dueDate ? formatDateL(`${t.dueDate}T12:00:00Z`) : ''}</span></p>)}
          <Link href="/dashboard/work" className="text-xs text-indigo-700">{L('Open Tasks & Projects', 'افتح المهام والمشاريع')}</Link>
        </div>
      )}
    </section>
  )
}

export function StaffFilePanel({ userId }: { userId: string }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['staff-file', userId], queryFn: () => fetchApi<FileData>(`/api/staff/${userId}/file`) })
  const [f, setF] = useState<FileRow>(EMPTY)
  const [kind, setKind] = useState<string>('ID_CARD')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (data) setF({ ...EMPTY, ...(data.file ?? {}) }) }, [data])
  const refresh = () => qc.invalidateQueries({ queryKey: ['staff-file', userId] })
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/staff/${userId}/file`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v]))) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() }, onError: (e: Error) => notify.error(e.message),
  })
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!DOC_TYPES.includes(file.type)) throw new Error(L('Only a photo or a PDF', 'صورة أو PDF بس'))
      if (file.size > DOC_MAX_BYTES) throw new Error(L('The file must be under 3 MB', 'الملف لازم يكون أقل من 3 ميجا'))
      const r = await fetchDirect(`/api/staff/${userId}/documents`, { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'x-file-name': encodeURIComponent(file.name), 'x-kind': kind } })
      const j = await r.json().catch(() => null)
      if (!r.ok) throw new Error(j?.error?.message || j?.message || L('Upload failed', 'الرفع فشل'))
    },
    onSuccess: () => { notify.success(L('Uploaded', 'اترفع')); refresh() }, onError: (e: Error) => notify.error(e.message),
  })
  const remove = useMutation({ mutationFn: (docId: string) => fetchApi(`/api/staff/${userId}/documents/${docId}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const date = (k: keyof FileRow, en: string, arL: string) => (
    <label className="space-y-1 text-xs text-slate-600">{L(en, arL)}
      <input type="date" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value || null })} data-testid={`file-${k}`} />
    </label>
  )
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid="staff-file">
      <p className="font-semibold text-slate-800">{L('Staff file', 'ملف الموظف')}</p>
      {data.alerts.map((a) => (
        <p key={a.key} className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {a.kind === 'PROBATION_ENDING' ? L(`Probation ends on ${formatDateL(`${a.date}T12:00:00Z`)} (${a.days} days): confirm or end.`, `فترة الاختبار بتخلص ${formatDateL(`${a.date}T12:00:00Z`)} (فاضل ${arCount(a.days, AR_NOUN.day)}): ثبّت أو أنهي.`)
            : a.kind === 'CONTRACT_ENDED' ? L(`The contract ended on ${formatDateL(`${a.date}T12:00:00Z`)}.`, `العقد خلص ${formatDateL(`${a.date}T12:00:00Z`)}.`)
              : L(`The contract ends on ${formatDateL(`${a.date}T12:00:00Z`)} (${a.days} days): renew or end.`, `العقد بيخلص ${formatDateL(`${a.date}T12:00:00Z`)} (فاضل ${arCount(a.days, AR_NOUN.day)}): جدّد أو أنهي.`)}
        </p>
      ))}
      <div className="grid gap-2 sm:grid-cols-2">
        {date('hireDate', 'Hire date', 'تاريخ التعيين')}
        <label className="space-y-1 text-xs text-slate-600">{L('Contract type', 'نوع العقد')}
          <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={f.contractType ?? ''} onChange={(e) => setF({ ...f, contractType: e.target.value || null })} data-testid="file-contractType">
            <option value="">—</option>
            {CONTRACT_TYPES.map((c) => <option key={c} value={c}>{ar ? CONTRACT_AR[c] : CONTRACT_EN[c]}</option>)}
          </select>
        </label>
        {date('contractStart', 'Contract start', 'بداية العقد')}
        {date('contractEnd', 'Contract end', 'نهاية العقد')}
        {date('probationEnd', 'Probation ends', 'نهاية فترة الاختبار')}
        <label className="space-y-1 text-xs text-slate-600">{L('Leave days a year (empty = the company’s number)', 'أيام إجازته في السنة (فاضي = رقم الشركة)')}
          <input inputMode="numeric" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={f.leaveDays ?? ''} onChange={(e) => setF({ ...f, leaveDays: e.target.value.replace(/\D/g, '').slice(0, 2) || null })} data-testid="file-leaveDays" />
        </label>
      </div>
      <textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3" maxLength={2000} placeholder={L('Job description (optional)', 'الوصف الوظيفي (اختياري)')} value={f.jobDescription ?? ''} onChange={(e) => setF({ ...f, jobDescription: e.target.value })} />
      <textarea className="min-h-16 w-full rounded-xl border border-slate-200 p-3" maxLength={2000} placeholder={L('Notes (only managers see them)', 'ملاحظات (المديرين بس يشوفوها)')} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="min-h-11 rounded-xl bg-slate-900 px-4 font-semibold text-white disabled:opacity-50" data-testid="file-save">{L('Save the file', 'احفظ الملف')}</button>

      <div className="space-y-2 border-t border-slate-100 pt-3">
        <p className="flex items-center gap-1 font-semibold text-slate-800"><Paperclip className="h-4 w-4" />{L('Papers', 'الأوراق')}</p>
        <p className="text-xs text-slate-500">{L('Kept privately in our own database; every opening is logged. Photo or PDF, under 3 MB.', 'محفوظة عندنا في قاعدة البيانات بشكل خاص، وكل فتح ليها بيتسجّل. صورة أو PDF أقل من 3 ميجا.')}</p>
        <div className="flex flex-wrap gap-2">
          <select className="h-11 rounded-xl border border-slate-200 px-3" value={kind} onChange={(e) => setKind(e.target.value)}>
            {DOC_KINDS.map((k) => <option key={k} value={k}>{ar ? DOC_AR[k] : DOC_EN[k]}</option>)}
          </select>
          <button type="button" disabled={upload.isPending} onClick={() => input.current?.click()} className="flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 disabled:opacity-50"><Upload className="h-4 w-4" />{upload.isPending ? L('Uploading…', 'بيرفع…') : L('Upload', 'ارفع')}</button>
          <input ref={input} type="file" accept={DOC_TYPES.join(',')} className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); e.target.value = '' }} />
        </div>
        {data.documents.length === 0 && <p className="text-xs text-slate-400">{L('No papers yet.', 'مفيش أوراق لسه.')}</p>}
        {data.documents.map((d) => (
          <div key={d.id} className="flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2">
            <FileText className="h-4 w-4 shrink-0 text-slate-400" />
            <a href={`/api/staff/${userId}/documents/${d.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-indigo-700">{ar ? DOC_AR[d.kind as keyof typeof DOC_AR] : DOC_EN[d.kind]} · {d.fileName}</a>
            <span className="shrink-0 text-xs text-slate-400">{Math.ceil(d.size / 1024)} KB</span>
            <button disabled={remove.isPending} type="button" aria-label={L('Remove', 'امسح')} onClick={async () => { if (await ask(L('Remove this paper?', 'تمسح الورقة دي؟'))) remove.mutate(d.id) }} className="p-2 text-rose-600"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </section>
  )
}
