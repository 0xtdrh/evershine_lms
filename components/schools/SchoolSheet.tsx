'use client'

/** S1743: a school's page on the board (a sheet): the next step with its button, people, workshops, children, code, and what the team sets. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { shortDay } from '@/lib/dates/session-day'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { DateInput } from '@/components/ui/date-input'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Check, Copy, Phone, Trash2 } from 'lucide-react'
import { egp, Funnel, StageLine, StagePill } from './SchoolCard'
import type { BadTime, SchoolFile } from './board-types'

interface Choices { schools: { id: string; name: string; city: string | null }[]; batches: string[]; events: { id: string; titleEn: string; titleAr: string; date: string }[] }
interface Options { people: { id: string; name: string }[]; campuses: { id: string; name: string }[] }
const LOG: Record<string, [string, string]> = {
  CALL: ['Call', 'مكالمة'], WHATSAPP: ['WhatsApp', 'واتساب'], MEETING: ['Meeting', 'اجتماع'], VISIT: ['Visit', 'زيارة'], EMAIL: ['E-mail', 'إيميل'], NOTE: ['Note', 'ملاحظة'], STATUS: ['Status', 'الحالة'], CREATED: ['Added', 'اتضافت'],
}
const box = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100'

function Part({ title, children, open = false, count }: { title: string; children: React.ReactNode; open?: boolean; count?: number }) {
  return (
    <details open={open} className="group rounded-2xl border border-slate-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-sm font-semibold text-slate-800">
        <span>{title}{count != null && <span className="ms-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{count}</span>}</span>
        <span className="text-slate-400 transition group-open:rotate-180" aria-hidden>⌄</span>
      </summary>
      <div className="space-y-2 px-3.5 pb-3.5">{children}</div>
    </details>
  )
}

export function SchoolSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['schools-board', id], queryFn: () => fetchApi<SchoolFile>(`/api/schools-board/${id}`), enabled: !!id })
  return (
    <BottomSheet open={!!id} onClose={onClose} title={q.data?.row.name ?? L('School', 'المدرسة')} wide>
      {q.isLoading ? <PageSkeleton variant="list" title={false} /> : q.isError || !q.data ? <ListEmpty failed title={L('The school did not load', 'المدرسة ماحمّلتش')} onRetry={() => q.refetch()} /> : <Body f={q.data} id={id!} />}
    </BottomSheet>
  )
}

function Body({ f, id }: { f: SchoolFile; id: string }) {
  const { row: r, desk } = f
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const edit = can('crm', 'update'), partnerPage = can('partners', 'read')
  // S2759: the lists to choose from too: codes unlinked now can be linked again at once
  const fresh = () => { void qc.invalidateQueries({ queryKey: ['schools-board-choices'] }); return qc.invalidateQueries({ queryKey: ['schools-board'] }) }
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/schools-board/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void fresh() }, onError: (e: Error) => notify.error(e.message),
  })
  const day = (d: string) => shortDay(d, ar)
  const crm = r.contactId ? `/dashboard/crm/${r.contactId}` : null, partner = r.partnerId && partnerPage ? `/dashboard/partners/${r.partnerId}` : null
  const act: { label: string; href: string } | null = {
    CALL: crm && { label: L('Open the file', 'افتح الملف'), href: crm }, FOLLOW: crm && { label: L('Open the file', 'افتح الملف'), href: crm },
    PLAN_WORKSHOP: can('events', 'create') ? { label: L('New workshop', 'ورشة جديدة'), href: '/dashboard/events' } : null, WORKSHOP_SOON: null, MAKE_CODE: null,
    SEND_OFFER: crm && { label: L('Make the offer', 'اعمل العرض'), href: crm }, CHASE_OFFER: crm && { label: L('Open the offer', 'افتح العرض'), href: crm }, OFFER_ENDED: crm && { label: L('Make the offer', 'اعمل العرض'), href: crm }, OFFER_REFUSED: crm && { label: L('Open the file', 'افتح الملف'), href: crm },
    MAKE_PARTNER: crm && { label: L('Make it a partner', 'خلّيها شريك'), href: crm }, SIGN: partner && { label: L('Open the partner', 'افتح الشريك'), href: partner }, OPEN_GROUP: partner && { label: L('Open the partner', 'افتح الشريك'), href: partner }, RENEW: partner && { label: L('Open the partner', 'افتح الشريك'), href: partner }, NONE: null,
  }[r.step.key] || null
  return (
    <div className="space-y-3" data-testid="school-sheet">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2"><StagePill r={r} />{r.campus && <StatusPill tone="neutral">{r.campus}</StatusPill>}{r.worth?.level === 'YES' && <StatusPill tone="good">{L('Worth a contract', 'تستاهل عقد')}</StatusPill>}</div>
        <StageLine stage={r.stage} />
      </div>

      {r.step.key !== 'NONE' || r.step.ar.startsWith('مستنيين') ? (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5 ${r.step.urgent ? 'bg-amber-50 text-amber-900' : 'bg-indigo-50 text-indigo-900'}`}>
          <p className="text-sm font-semibold">{L(r.step.en, r.step.ar)}</p>
          {act && <Link href={act.href} className="tn-press inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">{act.label}</Link>}
        </div>
      ) : null}

      <Funnel r={r} />
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {r.worth && r.worth.level !== 'YES' && <Fact t={L('Missing for a contract', 'الناقص عشان عقد')} v={L(`${r.worth.need} paying children`, `${arCount(r.worth.need, AR_NOUN.child)} يدفعوا`)} />}
        {r.target != null && <Fact t={L('Target', 'المستهدف')} v={`${r.booked} / ${r.target}`} />}
        {r.ours > 0 && <Fact t={L('Our students from it', 'طلابنا منها')} v={String(r.ours)} />}
        {r.waiting > 0 && <Fact t={L('Waiting for a group', 'مستنيين جروب')} v={String(r.waiting)} />}
        {r.partner && <Fact t={L('Learning at the school', 'بيتعلموا في المدرسة')} v={L(`${r.partner.children} in ${r.partner.groups} group(s)`, `${arCount(r.partner.children, AR_NOUN.child)} في ${arCount(r.partner.groups, AR_NOUN.group)}`)} />}
        {r.partner?.happyPct != null && <Fact t={L('Happy children (30 days)', 'أطفال مبسوطين (30 يوم)')} v={`😀 ${r.partner.happyPct}%`} />}
        {r.money && <>
          <Fact t={L('Money in', 'الفلوس اللي جت')} v={egp(r.money.income)} /><Fact t={L('Workshops cost', 'تكلفة الورش')} v={egp(r.money.cost)} />
          <Fact t={L('Net', 'الصافي')} v={egp(r.money.net)} bad={r.money.net < 0} />{r.money.perPaying != null && <Fact t={L('Cost of one paying child', 'تكلفة الطفل اللي دفع')} v={egp(r.money.perPaying)} />}
        </>}
      </div>

      <Part title={L('People', 'المسؤولين')} count={f.people.length} open>
        {f.people.map((p) => (
          <div key={p.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
            <span className="min-w-0">{p.href ? <Link href={p.href} className="inline-flex min-h-11 items-center font-medium text-indigo-700 underline-offset-2 hover:underline">{p.name}</Link> : <span className="font-medium">{p.name}</span>}{p.role && <span className="ms-1.5 text-xs text-slate-500">{p.role}</span>}</span>
            {p.phone && <a href={`tel:${p.phone}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs" dir="ltr"><Phone className="h-4 w-4 text-emerald-600" />{p.phone}</a>}
          </div>
        ))}
        {!f.people.length && <p className="text-sm text-slate-500">{L('Nobody written yet.', 'لسه محدش مكتوب.')}</p>}
      </Part>

      <Part title={L('Workshops', 'الورش')} count={f.workshops.length} open={f.workshops.length > 0}>
        {f.workshops.map((w) => (
          <div key={w.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm last:border-0">
            <Link href={`/dashboard/events?id=${w.id}`} className="min-w-0 font-medium text-indigo-700 hover:underline">{ar ? w.title.ar : w.title.en}<span className="block text-xs font-normal text-slate-500">{day(w.date)}{w.cost != null ? ` · ${L('cost', 'التكلفة')} ${egp(w.cost)}` : ''}</span></Link>
            <span className="flex shrink-0 items-center gap-1.5"><StatusPill tone={w.done ? 'good' : 'new'}>{w.done ? L(`${w.came} came`, `حضر ${w.came}`) : L(`${w.booked} booked`, `حجز ${w.booked}`)}</StatusPill>
              {edit && desk.eventIds.includes(w.id) && <button type="button" aria-label={L('Unlink', 'شيل الربط')} onClick={() => save.mutate({ removeEventId: w.id })} className="rounded-full p-2.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>}</span>
          </div>
        ))}
        {!f.workshops.length && <p className="text-sm text-slate-500">{L('No workshop yet.', 'لسه مفيش ورش.')}</p>}
        {edit && <LinkWorkshop onPick={(addEventId) => save.mutate({ addEventId })} busy={save.isPending} />}
      </Part>

      <CodePart f={f} id={id} edit={edit} canMake={edit && can('discounts', 'create')} onSaved={fresh} />

      {f.children.length > 0 && (
        <Part title={L('Children it brought', 'أطفال جم منها')} count={f.children.length}>
          <ul className="flex flex-wrap gap-1.5">{f.children.map((c, i) => <li key={i}><StatusPill tone={c.active ? 'good' : c.paid ? 'neutral' : 'wait'}>{c.name || L('Booked, not a student yet', 'حجز ولسه ماسجّلش')} · {c.active ? L('learning', 'بيتعلم') : c.paid ? L('paid', 'دفع') : L('not paid yet', 'لسه مادفعش')}</StatusPill></li>)}</ul>
        </Part>
      )}

      {edit && <Settings f={f} busy={save.isPending} onSave={(b) => save.mutate(b)} />}

      {f.log.length > 0 && (
        <Part title={L('Last contacts', 'آخر تواصل')} count={f.log.length}>
          {f.log.map((l) => <div key={l.id} className="border-b border-slate-100 py-1.5 text-sm last:border-0"><span className="text-xs text-slate-500">{day(l.at.slice(0, 10))} · {LOG[l.kind] ? L(...LOG[l.kind]) : L('Update', 'تحديث')}</span>{l.text && <p className="whitespace-pre-wrap text-slate-700" dir="auto">{l.text}</p>}</div>)}
        </Part>
      )}
    </div>
  )
}

function Fact({ t, v, bad }: { t: string; v: string; bad?: boolean }) {
  return <div className="rounded-xl border border-slate-200 p-2.5"><span className="block text-xs text-slate-500">{t}</span><span className={`block font-semibold tabular-nums ${bad ? 'text-rose-700' : 'text-slate-900'}`}>{v}</span></div>
}

const useChoices = (on: boolean) => useQuery({ queryKey: ['schools-board-choices'], queryFn: () => fetchApi<Choices>('/api/schools-board/choices'), enabled: on, staleTime: 60_000 })

function LinkWorkshop({ onPick, busy }: { onPick: (id: string) => void; busy: boolean }) {
  const ar = useI18n().locale === 'ar'
  const [on, setOn] = useState(false)
  const { data } = useChoices(on)
  if (!on) return <button type="button" onClick={() => setOn(true)} className="min-h-11 text-sm font-medium text-indigo-700">{L('+ Link a workshop that exists', '+ اربط ورشة موجودة')}</button>
  return (
    <select aria-label={L('Workshop', 'الورشة')} className={box} disabled={busy || !data} value="" onChange={(e) => { if (e.target.value) { onPick(e.target.value); setOn(false) } }}>
      <option value="">{!data ? L('Loading…', 'بيحمّل…') : data.events.length ? L('Choose the workshop', 'اختار الورشة') : L('No workshop in the last 6 months', 'مفيش ورش في آخر 6 شهور')}</option>
      {data?.events.map((e) => <option key={e.id} value={e.id}>{ar ? e.titleAr : e.titleEn} — {shortDay(e.date, ar)}</option>)}
    </select>
  )
}

function CodePart({ f, id, edit, canMake, onSaved }: { f: SchoolFile; id: string; edit: boolean; canMake: boolean; onSaved: () => void }) {
  const ar = useI18n().locale === 'ar'
  const [form, setForm] = useState<{ batch: string; kind: 'PERCENT' | 'AMOUNT'; value: string; maxUses: string; expiresAt: string } | null>(null)
  const [copied, setCopied] = useState('')
  const make = useMutation({
    mutationFn: () => fetchApi<{ code: string }>(`/api/schools-board/${id}/code`, { method: 'POST', body: JSON.stringify({ batch: form!.batch, kind: form!.kind, value: Number(form!.value), maxUses: Number(form!.maxUses) || 200, expiresAt: form!.expiresAt || null }) }),
    onSuccess: (r) => { notify.success(L(`The code is ${r.code}`, `الكود ${r.code}`)); setForm(null); onSaved() }, onError: (e: Error) => notify.error(e.message),
  })
  const copy = async (c: string) => { try { await navigator.clipboard.writeText(c); setCopied(c); setTimeout(() => setCopied(''), 1500) } catch { notify.error(L('Copy it by hand', 'انسخه بإيدك')) } }
  return (
    <Part title={L('The school’s code', 'كود المدرسة')} count={f.codes.length} open={f.row.step.key === 'MAKE_CODE'}>
      {f.codes.slice(0, 10).map((c) => (
        <div key={c.code} className="flex min-h-11 items-center justify-between gap-2 text-sm">
          <button type="button" onClick={() => copy(c.code)} dir="ltr" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 font-mono font-semibold">{copied === c.code ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-400" />}{c.code}</button>
          <span className="text-xs text-slate-500">{L(`used ${c.uses}`, `اتستخدم ${c.uses}`)}{c.maxUses ? ` / ${c.maxUses}` : ''}{c.expiresAt ? ` · ${L('until', 'لحد')} ${shortDay(c.expiresAt, ar)}` : ''}{!c.isActive ? ` · ${L('stopped', 'متوقف')}` : ''}</span>
        </div>
      ))}
      {!f.codes.length && <p className="text-sm text-slate-500">{L('One code for its families: whoever books with it counts for the school.', 'كود واحد لعيلات المدرسة: أي حد يحجز بيه بيتحسب للمدرسة.')}</p>}
      {f.desk.otherCodes.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('Its file had other codes before it became a partner, and they do not count here:', 'ملفها كان عليه أكواد تانية قبل ما تبقى شريك، ومش بتتحسب هنا:')} <span dir="ltr" className="font-mono">{f.desk.otherCodes.join(', ')}</span>. {L('Unlink the codes above to count these instead.', 'فك ربط الأكواد اللي فوق عشان دي تتحسب بدالها.')}</p>}
      {f.desk.codesHidden && <p className="text-sm text-slate-500">{L('It has free codes: the management looks after them.', 'ليها أكواد مجانية: الإدارة هي اللي ماسكاها.')}</p>}
      {edit && f.desk.codeBatch && !f.desk.codesHidden && <UnlinkCode id={id} batch={f.desk.codeBatch} own={f.desk.codesOwn} onSaved={onSaved} />}
      {canMake && !f.desk.codeBatch && !form && <Button variant="outline" className="h-11 w-full" onClick={() => setForm({ batch: '', kind: 'PERCENT', value: '10', maxUses: '200', expiresAt: '' })}>{L('Make a code', 'اعمل كود')}</Button>}
      {form && (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
          <label className="col-span-2 flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Name in English letters', 'الاسم بحروف إنجليزي')}</span><Input dir="ltr" className="h-11" placeholder="NILE-SCHOOL" value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} /></label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Discount', 'الخصم')}</span><Input className="h-11" inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Kind', 'النوع')}</span><select className={box} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'PERCENT' })}><option value="PERCENT">{L('Percent', 'نسبة %')}</option><option value="AMOUNT">{L('Pounds', 'جنيه')}</option></select></label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('How many families', 'لكام عيلة')}</span><Input className="h-11" inputMode="numeric" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} /></label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Until (optional)', 'لحد (اختياري)')}</span><DateInput className="h-11" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <Button className="col-span-2 h-11" disabled={form.batch.length < 2 || !(Number(form.value) > 0) || make.isPending} onClick={() => make.mutate()}>{L('Make the code', 'اعمل الكود')}</Button>
          <button type="button" className="col-span-2 min-h-10 text-sm text-slate-500" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</button>
        </div>
      )}
      {edit && !f.desk.codeBatch && !form && <LinkCode id={id} onSaved={onSaved} />}
    </Part>
  )
}

/** The codes stay on the codes page and keep working; their families stop counting for this school until the group is linked again. */
function UnlinkCode({ id, batch, own, onSaved }: { id: string; batch: string; /** made for this partner: they count for it, linked or not */ own: boolean; onSaved: () => void }) {
  const [ask, setAsk] = useState(false)
  const off = useMutation({ mutationFn: () => fetchApi(`/api/schools-board/${id}`, { method: 'PATCH', body: JSON.stringify({ codeBatch: null }) }), onSuccess: () => { notify.success(L('Unlinked', 'اتفك الربط')); setAsk(false); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  if (!ask) return <button type="button" onClick={() => setAsk(true)} className="min-h-11 text-sm font-medium text-slate-600">{L('Unlink these codes', 'فك ربط الأكواد دي')} <span dir="ltr">({batch})</span></button>
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
      <p>{own ? L('These codes were made for this partner: they keep working and keep counting for it. Unlinking only makes room to link other codes too.', 'الأكواد دي معمولة للشريك ده: هتفضل شغالة وتتحسب له. فك الربط بيفتح مكان تربط أكواد تانية كمان.') : L('The codes keep working, but whoever used them stops counting for this school until you link them again.', 'الأكواد هتفضل شغالة، بس اللي استخدمها مش هيتحسب للمدرسة دي لحد ما تربطها تاني.')}</p>
      <div className="flex gap-2"><Button className="h-11 flex-1" disabled={off.isPending} onClick={() => off.mutate()}>{L('Unlink', 'فك الربط')}</Button><Button variant="outline" className="h-11 flex-1" onClick={() => setAsk(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}

function LinkCode({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [on, setOn] = useState(false)
  const { data } = useChoices(on)
  const pick = useMutation({ mutationFn: (codeBatch: string) => fetchApi(`/api/schools-board/${id}`, { method: 'PATCH', body: JSON.stringify({ codeBatch }) }), onSuccess: () => { notify.success(L('Linked', 'اتربط')); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  if (!on) return <button type="button" onClick={() => setOn(true)} className="min-h-11 text-sm font-medium text-indigo-700">{L('+ Link codes made before', '+ اربط أكواد معمولة قبل كده')}</button>
  return <select aria-label={L('Codes', 'الأكواد')} className={box} disabled={!data || pick.isPending} value="" onChange={(e) => e.target.value && pick.mutate(e.target.value)}><option value="">{data ? L('Choose the codes', 'اختار الأكواد') : L('Loading…', 'بيحمّل…')}</option>{data?.batches.map((b) => <option key={b} value={b}>{b}</option>)}</select>
}

function Settings({ f, busy, onSave }: { f: SchoolFile; busy: boolean; onSave: (b: Record<string, unknown>) => void }) {
  const { desk, row } = f
  const ar = useI18n().locale === 'ar'
  const { can } = useMyPermissions()
  const manager = can('crm', 'approve')
  const [target, setTarget] = useState(desk.target ? String(desk.target) : '')
  const [bad, setBad] = useState<BadTime>({ from: '', to: '', label: '' })
  const { data: opt } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<Options>('/api/crm/options'), enabled: manager, staleTime: 300_000 })
  const { data: choices } = useChoices(true)
  return (
    <Part title={L('About the school', 'بيانات المدرسة')}>
      <div className="grid gap-2 sm:grid-cols-2">
        {manager && <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Branch in charge', 'الفرع المسؤول')}</span><select className={box} disabled={busy} value={row.campusId ?? ''} onChange={(e) => onSave({ campusId: e.target.value || null })}><option value="">{L('None', 'من غير')}</option>{opt?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {manager && <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Person in charge', 'الشخص المسؤول')}</span><select className={box} disabled={busy} value={opt?.people.find((p) => p.name === row.owner)?.id ?? ''} onChange={(e) => onSave({ ownerId: e.target.value || null })}><option value="">{L('Nobody', 'محدش')}</option>{opt?.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('The same school in the students’ list', 'نفس المدرسة في قايمة الطلاب')}</span><select className={box} disabled={busy || !choices} value={desk.schoolId ?? ''} onChange={(e) => onSave({ schoolId: e.target.value || null })}><option value="">{L('Not linked', 'مش متربطة')}</option>{choices?.schools.map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? ` — ${s.city}` : ''}</option>)}</select></label>
        <div className="space-y-1 text-xs font-medium text-slate-600"><span className="block">{L('Target: children who book', 'المستهدف: كام طفل يحجز')}</span><div className="flex gap-2"><Input aria-label={L('Target', 'المستهدف')} className="h-11" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ''))} /><Button variant="outline" className="h-11" disabled={busy || target === String(desk.target ?? '')} onClick={() => onSave({ target: target ? Number(target) : null })}>{L('Save', 'احفظ')}</Button></div></div>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('No workshop reminder until', 'ماتفكرنيش بورشة لحد')}</span><DateInput className="h-11" value={desk.quietUntil ?? ''} onChange={(e) => { if (e.target.value !== (desk.quietUntil ?? '')) onSave({ quietUntil: e.target.value || null }) }} /></label>
      </div>
      <div className="space-y-2 rounded-xl bg-slate-50 p-3">
        <p className="text-xs font-medium text-slate-600">{L('Days that do not suit it (exams, holidays)', 'أيام ماتناسبهمش (امتحانات، إجازات)')}</p>
        {desk.badTimes.map((b, i) => <div key={i} className="flex min-h-10 items-center justify-between gap-2 text-sm"><span>{shortDay(b.from, ar)} — {shortDay(b.to, ar)}{b.label ? ` · ${b.label}` : ''}</span><button type="button" aria-label={L('Remove', 'شيل')} disabled={busy} onClick={() => onSave({ badTimes: desk.badTimes.filter((_, x) => x !== i) })} className="rounded-full p-2.5 text-slate-400 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button></div>)}
        <div className="grid grid-cols-2 gap-2">
          <DateInput aria-label={L('From', 'من')} className="h-11" value={bad.from} onChange={(e) => setBad({ ...bad, from: e.target.value })} /><DateInput aria-label={L('To', 'لحد')} className="h-11" value={bad.to} onChange={(e) => setBad({ ...bad, to: e.target.value })} />
          <Input aria-label={L('What', 'إيه')} className="h-11" placeholder={L('Exams', 'امتحانات')} value={bad.label} onChange={(e) => setBad({ ...bad, label: e.target.value })} />
          <Button variant="outline" className="h-11" disabled={busy || !bad.from || !bad.to} onClick={() => { onSave({ badTimes: [...desk.badTimes, bad] }); setBad({ from: '', to: '', label: '' }) }}>{L('Add', 'ضيف')}</Button>
        </div>
      </div>
    </Part>
  )
}
