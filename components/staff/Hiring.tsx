'use client'

/** S2686: candidates of a job, step by step, in one file: call → trial session → training → works here. */
import Link from 'next/link'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Phone, Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay, cairoToday } from '@/lib/dates/cairo'
import { useSession } from 'next-auth/react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { roleName } from '@/lib/admin/permission-labels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { Field, selectClass, send } from '@/components/payroll/shared'
import { HIRE_ROLES, needsNote, STAGE_LABEL, STAGES, type Stage } from '@/lib/hiring/rules'
import type { board } from '@/lib/hiring/engine'

type Row = Awaited<ReturnType<typeof board>>[number]
const box = 'rounded-2xl border border-slate-200 bg-white p-3 text-sm'

export function Hiring() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient(), { can } = useMyPermissions(), may = can('staff_applications', 'approve')
  const { data, isError, refetch } = useQuery({ queryKey: ['hiring'], queryFn: () => fetchApi<Row[]>('/api/hiring') })
  const [stage, setStage] = useState<Stage | 'OPEN'>('OPEN'), [adding, setAdding] = useState(false), [open, setOpen] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['hiring'] })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  const today = cairoToday(), shown = data.filter((r) => (stage === 'OPEN' ? !['HIRED', 'REFUSED'].includes(r.stage) : r.stage === stage)).sort((a, b) => (a.nextDate ?? '9').localeCompare(b.nextDate ?? '9'))
  const chip = (k: Stage | 'OPEN', t: string, n: number) => <button key={k} type="button" aria-pressed={stage === k} onClick={() => setStage(k)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${stage === k ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700'}`}>{t} <span className="font-normal">{n}</span></button>
  return (
    <div className="space-y-3" data-testid="hiring">
      <div className="flex flex-wrap gap-2">{chip('OPEN', L('All open', 'المفتوح كله'), data.filter((r) => !['HIRED', 'REFUSED'].includes(r.stage)).length)}{STAGES.map((s) => chip(s, L(STAGE_LABEL[s].en, STAGE_LABEL[s].ar), data.filter((r) => r.stage === s).length))}
        {may && !adding && <Button className="h-11 gap-1" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />{L('Add a candidate', 'ضيف متقدم')}</Button>}</div>
      {adding && <AddForm done={(ok) => { setAdding(false); if (ok) void refresh() }} />}
      {!shown.length && <ListEmpty title={L('Nobody at this step', 'مفيش حد في المرحلة دي')} hint={L('The job form on the website lands here too.', 'استمارة الشغل اللي على الموقع بتنزل هنا برضه.')} />}
      <ul className="grid gap-3 lg:grid-cols-2">{shown.map((r) => (
        <li key={r.id} className={box} data-testid="candidate">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold text-slate-900">{r.name}</p><p className="text-xs text-slate-600">{roleName(r.role, ar)}{r.specialization ? ` · ${r.specialization}` : ''}{r.years ? ` · ${L(`${r.years} years`, `خبرة ${r.years} سنين`)}` : ''}{r.source ? ` · ${r.source}` : ''}</p></div>
            <StatusPill tone={r.stage === 'HIRED' ? 'good' : r.stage === 'REFUSED' ? 'bad' : r.nextDate && r.nextDate <= today ? 'wait' : 'new'}>{L(STAGE_LABEL[r.stage].en, STAGE_LABEL[r.stage].ar)}</StatusPill></div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-slate-700"><a href={`tel:${r.phone}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-sky-700" dir="ltr"><Phone className="h-4 w-4" aria-hidden />{r.phone}</a>{r.hasCv && may && <a href={`/api/staff-applications/${r.id}/cv`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sky-700">{L('CV', 'السيرة الذاتية')}</a>}{r.nextDate && <span className={r.nextDate < today ? 'font-semibold text-rose-700' : ''}>{L('Next', 'الميعاد الجاي')}: {ar ? arDay(r.nextDate) : r.nextDate}</span>}</p>
          {r.refusedBefore && <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">{L('Applied before and was refused', 'اتقدم قبل كده واترفض')}{r.refusedBefore.why ? `: ${r.refusedBefore.why}` : ''}</p>}
          {r.workedHere && <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">{L('Worked here before.', 'كان شغال معانا قبل كده.')} <Link href={`/dashboard/staff/${r.workedHere.userId}`} className="font-semibold underline">{L('Open his account', 'افتح حسابه')}</Link></p>}
          {r.history.length > 0 && <ol className="mt-2 space-y-1 border-s-2 border-slate-200 ps-3 text-xs text-slate-600">{r.history.map((h, i) => <li key={i}><b className="text-slate-800">{L(STAGE_LABEL[h.stage].en, STAGE_LABEL[h.stage].ar)}</b> · {ar ? arDay(h.at) : h.at.slice(0, 10)} · {h.by}{h.score ? ` · ${h.score}/5` : ''}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>}
          {r.userId && <Link href={`/dashboard/staff/${r.userId}`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-sky-700">{L('Open his page', 'افتح صفحته')}</Link>}
          {may && r.stage !== 'HIRED' && (open === r.id ? <Step r={r} done={(ok) => { setOpen(null); if (ok) void refresh() }} /> : <Button variant="outline" className="mt-2 h-11 bg-white" onClick={() => setOpen(r.id)}>{r.stage === 'REFUSED' ? L('Open it again', 'افتحه تاني') : L(STAGE_LABEL[r.stage].next.en, STAGE_LABEL[r.stage].next.ar)}</Button>)}
        </li>))}</ul>
    </div>
  )
}

function AddForm({ done }: { done: (ok: boolean) => void }) {
  const ar = useI18n().locale === 'ar'
  const [v, setV] = useState({ fullName: '', phone: '', wantedRole: 'TEACHER', specialization: '', experienceYears: '', source: '', note: '' })
  const t = (k: keyof typeof v, label: string, extra: object = {}) => <Field label={label}><Input className="h-11" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} /></Field>
  return (
    <div className={`${box} space-y-3`}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{t('fullName', L('Name', 'الاسم'))}{t('phone', L('Mobile', 'الموبايل'), { inputMode: 'tel', dir: 'ltr' })}
        <Field label={L('For which job', 'لأنهي شغل')}><select className={selectClass} value={v.wantedRole} onChange={(e) => setV({ ...v, wantedRole: e.target.value })}>{HIRE_ROLES.map((r) => <option key={r} value={r}>{roleName(r, ar)}</option>)}</select></Field>
        {t('specialization', L('What he can teach or do', 'يقدر يعمل إيه'))}{t('experienceYears', L('Years of experience', 'سنين الخبرة'), { inputMode: 'numeric' })}{t('source', L('How he heard of us', 'عرفنا منين'))}</div>
      {t('note', L('Note', 'ملاحظة'))}
      <div className="flex gap-2"><Button className="h-11" disabled={v.fullName.trim().length < 3 || v.phone.length < 11} onClick={async () => { if (await send('/api/hiring', 'POST', { ...v, experienceYears: v.experienceYears || 0 })) done(true) }}>{L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => done(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}

function Step({ r, done }: { r: Row; done: (ok: boolean) => void }) {
  const ar = useI18n().locale === 'ar'
  const sa = useSession().data?.user?.role === 'SUPER_ADMIN'
  const next: Record<Stage, Stage> = { NEW: 'CALL', CALL: 'TRIAL', TRIAL: 'TRAINING', TRAINING: 'HIRED', HIRED: 'HIRED', REFUSED: 'NEW' }
  const [to, setTo] = useState<Stage>(next[r.stage]), [v, setV] = useState({ note: '', score: '', nextDate: '' }), [h, setH] = useState({ role: r.role, campusId: '', email: r.email, nationalId: '' }), [made, setMade] = useState<{ password: string } | null>(null)
  const { data: places } = useQuery({ queryKey: ['campuses-lite'], queryFn: () => fetchApi<{ id: string; name: string }[]>('/api/campuses'), enabled: to === 'HIRED' })
  if (made) return <div className="mt-2 space-y-2 rounded-xl bg-emerald-50 p-3 text-emerald-900"><p className="font-semibold">{L('His account is open. Give him this password once; he changes it at the first sign-in:', 'حسابه اتفتح. ادّيله الباسورد ده مرة واحدة، وهيغيّره أول ما يدخل:')}</p><p className="font-mono text-lg" dir="ltr">{made.password}</p><Button className="h-11" onClick={() => done(true)}>{L('Done', 'تمام')}</Button></div>
  const options = STAGES.filter((s) => s !== r.stage && (s !== 'HIRED' || (sa && r.stage !== 'REFUSED')) && (r.stage !== 'REFUSED' || s === 'NEW'))
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
      <Field label={L('Move him to', 'انقله لـ')}><select className={selectClass} value={options.includes(to) ? to : options[0]} onChange={(e) => setTo(e.target.value as Stage)}>{options.map((s) => <option key={s} value={s}>{L(STAGE_LABEL[s].en, STAGE_LABEL[s].ar)}</option>)}</select></Field>
      {to === 'HIRED' && options.includes('HIRED') ? <div className="grid gap-3 sm:grid-cols-2">
        <Field label={L('Job', 'الشغل')}><select className={selectClass} value={h.role} onChange={(e) => setH({ ...h, role: e.target.value })}>{HIRE_ROLES.map((x) => <option key={x} value={x}>{roleName(x, ar)}</option>)}</select></Field>
        <Field label={L('Branch', 'الفرع')}><select className={selectClass} value={h.campusId} onChange={(e) => setH({ ...h, campusId: e.target.value })}><option value="">{L('Choose', 'اختار')}</option>{(places ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label={L('E-mail (he signs in with it)', 'الإيميل (بيدخل بيه)')}><Input className="h-11 bg-white" type="email" dir="ltr" value={h.email} onChange={(e) => setH({ ...h, email: e.target.value })} /></Field>
        {!r.hasId && ['TEACHER', 'ACCOUNTANT'].includes(h.role) && <Field label={L('National ID', 'الرقم القومي')}><Input className="h-11 bg-white" inputMode="numeric" dir="ltr" maxLength={14} value={h.nationalId} onChange={(e) => setH({ ...h, nationalId: e.target.value.replace(/\D/g, '') })} /></Field>}
      </div> : <>
        <Field label={to === 'REFUSED' ? L('Why? (we read it if he applies again)', 'ليه؟ (هنقراه لو اتقدم تاني)') : needsNote(to) ? L('What did you see?', 'شفت إيه؟') : L('Note', 'ملاحظة')}><Textarea className="bg-white" rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        {to !== 'REFUSED' && <div className="grid grid-cols-2 gap-2"><Field label={L('Next day', 'الميعاد الجاي')}><DateInput value={v.nextDate} min={cairoToday()} onChange={(e) => setV({ ...v, nextDate: e.target.value })} /></Field><Field label={L('Mark (1–5)', 'درجة (1–5)')}><select className={selectClass} value={v.score} onChange={(e) => setV({ ...v, score: e.target.value })}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field></div>}
      </>}
      <div className="flex gap-2"><Button className="h-11" disabled={to === 'HIRED' ? !h.campusId || !h.email : needsNote(to) && !v.note.trim()} onClick={async () => {
        if (to === 'HIRED') { try { setMade(await fetchApi<{ password: string }>(`/api/hiring/${r.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'HIRE', ...h }) })) } catch (e) { notify.error((e as Error).message) } } else if (await send(`/api/hiring/${r.id}`, 'PATCH', { action: 'MOVE', stage: to, note: v.note, score: v.score || null, nextDate: v.nextDate || null })) done(true)
      }}>{to === 'HIRED' ? L('Open his account', 'افتح حسابه') : L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => done(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}
