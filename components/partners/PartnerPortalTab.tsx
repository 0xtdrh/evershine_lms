'use client'

/**
 * Partners B1 — OUR side of one partner: how we work together + switches, the check before the start, the partner's
 * programmes (and which group belongs to which), the accounts of its people (one-time password link), sponsored seats,
 * «is the portal asleep?» and a button to look at the portal as the partner sees it. API /api/partners/[id]/portal.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, Copy, Eye, Loader2, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { gradeLabel, ProgrammePlan, type PlanRow } from './ProgrammePlan'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { roleName } from '@/lib/i18n/roles'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { cairoToday } from '@/lib/dates/cairo'
import { notify } from '@/lib/notify'
import { CATEGORIES, CATEGORY_LABELS, COOP_LABELS, COOPS, familyMessagesByShape, PAYER_LABELS, PAYERS, ROLE_LABELS, SHAPE_LABELS, SHAPES, shapesFor, type Payer, type Category, type Coop, type PartnerRole, type PartnerSwitches, type Shape } from '@/lib/partner-portal/rules'

interface Data {
  partner: { id: string; name: string; kind: string; category: Category; coops: Coop[]; switches: PartnerSwitches; setupRequired: boolean; accountManagerId?: string | null; leadCampusId?: string | null }
  lead?: { branches: { id: string; name: string }[]; staff: { id: string; name: string; role: string }[] }
  setup: { rows: { key: string; ar: string; en: string; auto: boolean; done: boolean }[]; done: number; total: number; ready: boolean; required: boolean } | null
  programmes: { id: string; name: string; shape: Shape; coop: Coop; isActive: boolean; payer?: Payer; familyMessages?: boolean | null; plan?: PlanRow[] }[]
  groups: { id: string; name: string; programmeId: string | null; intensive: boolean; grade?: string | null; levelId?: string | null; level?: string | null }[]
  levels?: { id: string; name: string }[]
  people: { id: string; name: string; email: string | null; phone: string | null; role: PartnerRole; isActive: boolean; lastSeenAt: string | null; linkWaiting: boolean; groups?: { id: string; name: string }[]; places?: { id: string; name: string }[] }[]
  places?: { id: string; name: string }[]
  seats: { id: string; studentId: string; name: string; reg: string | null; from: string; to: string | null; isActive: boolean }[]
  sleep: { asleep: boolean; days: number | null; accounts: number; limit: number } | null
}

const Box = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="space-y-2 rounded-xl border border-slate-200 p-3">
    <div><h3 className="text-sm font-bold text-slate-900">{title}</h3>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div>
    {children}
  </section>
)

export function PartnerPortalTab({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const key = ['partner-portal', partnerId]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/partners/${partnerId}/portal`) })
  const [link, setLink] = useState<string | null>(null)
  const [prog, setProg] = useState<{ name: string; shape: Shape; payer: Payer }>({ name: '', shape: 'GROUPS', payer: 'FAMILY' })
  const [editProg, setEditProg] = useState<{ id: string; name: string; shape: Shape } | null>(null)
  const [person, setPerson] = useState<{ name: string; phone: string; email: string; role: PartnerRole }>({ name: '', phone: '', email: '', role: 'MANAGER' })
  const [seat, setSeat] = useState('')
  const [pickFor, setPickFor] = useState<{ id: string; ids: string[] } | null>(null) // schools part ج: a viewer's classes
  const [branchFor, setBranchFor] = useState<{ id: string; ids: string[] } | null>(null) // S2422: a person's branches
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi<{ path?: string } | null>(`/api/partners/${partnerId}/portal`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r) => { if (r?.path) setLink(`${window.location.origin}${r.path}`); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  if (error || !data) return <p className="text-sm text-rose-600">{(error as Error)?.message}</p>
  const { partner: p, setup } = data
  const sw = p.switches
  const saveCoop = (patch: Record<string, unknown>) => act.mutate({ action: 'coop.save', ...patch })
  const toggleCoop = (c: Coop) => { const next = p.coops.includes(c) ? p.coops.filter((x) => x !== c) : [...p.coops, c]; if (next.length) saveCoop({ coops: next }); else notify.error(L('Keep at least one', 'لازم نوع واحد على الأقل')) }
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); notify.success(L('Copied', 'اتنسخ')) } catch { /* the text is on screen */ } }
  const shapes = [...shapesFor(p.coops), ...SHAPES.filter((s) => !shapesFor(p.coops).includes(s))]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {data.sleep?.accounts ? (data.sleep.asleep
            ? <StatusPill tone="bad">{L(`Portal asleep: ${data.sleep.days} days without a visit`, `البوابة نايمة: ${arCount(data.sleep.days, AR_NOUN.day)} من غير دخول`)}</StatusPill>
            : <StatusPill tone="good">{L('The partner uses the portal', 'الشريك بيستخدم البوابة')}</StatusPill>)
            : <StatusPill tone="wait">{L('No portal account yet', 'لسه مفيش حساب بوابة')}</StatusPill>}
          {setup && (setup.ready ? <StatusPill tone="good">{L('Ready to start', 'جاهز للبداية')}</StatusPill> : <StatusPill tone="wait">{L(`Check before the start ${setup.done}/${setup.total}`, `الفحص قبل البداية ${setup.done}/${setup.total}`)}</StatusPill>)}
        </div>
        <a href={`/partner?as=${partnerId}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"><Eye className="h-4 w-4" />{L('See the portal as the partner', 'شوف البوابة زي الشريك')}</a>
      </div>

      {/* S1006 (owner 15/12): the branch + the person who look after this partner (they see its places with no hand-given permission) */}
      <Box title={L('Who looks after this partner', 'المسؤول عن الشريك')} hint={L('The staff of the branch in charge and the person in charge see the partner’s places, groups, requests and queues — no permission to give by hand.', 'فريق الفرع المسؤول والشخص المسؤول بيشوفوا أماكن الشريك وجروباته وطلباته وطوابيره من غير ما تدّيهم صلاحية بالإيد.')}>
        <div className="grid gap-2 sm:grid-cols-2" data-testid="partner-lead">
          <label className="space-y-1 text-sm"><span className="block text-slate-600">{L('Branch in charge', 'الفرع المسؤول')}</span>
            <select className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" disabled={!canEdit || act.isPending} value={p.leadCampusId ?? ''} onChange={(e) => saveCoop({ leadCampusId: e.target.value })} data-testid="lead-branch">
              <option value="">{L('— none —', '— مفيش —')}</option>
              {(data.lead?.branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm"><span className="block text-slate-600">{L('Person in charge', 'الشخص المسؤول')}</span>
            <select className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" disabled={!canEdit || act.isPending} value={p.accountManagerId ?? ''} onChange={(e) => saveCoop({ accountManagerId: e.target.value })} data-testid="lead-person">
              <option value="">{L('— none —', '— مفيش —')}</option>
              {(data.lead?.staff ?? []).map((u) => <option key={u.id} value={u.id}>{u.name} · {roleName(u.role, locale === 'ar' ? 'ar' : 'en')}</option>)}
            </select>
          </label>
        </div>
      </Box>

      <Box title={L('How we work together', 'نوع التعاون')} hint={L('It decides which screens the partner gets. A body may have more than one.', 'هو اللي بيحدد الشاشات اللي الشريك بيشوفها. الجهة ممكن يبقى ليها أكتر من نوع.')}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {COOPS.map((c) => (
            <button key={c} type="button" disabled={!canEdit || act.isPending} onClick={() => toggleCoop(c)} className={`rounded-xl border p-2.5 text-start text-sm ${p.coops.includes(c) ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
              <b className="block">{L(COOP_LABELS[c].en, COOP_LABELS[c].ar)}</b><span className="text-xs text-slate-500">{COOP_LABELS[c].hintAr}</span>
            </button>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm"><span className="text-slate-600">{L('Kind of body', 'فئة الجهة')}</span>
          <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" disabled={!canEdit} value={p.category} onChange={(e) => saveCoop({ category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{L(CATEGORY_LABELS[c].en, CATEGORY_LABELS[c].ar)}</option>)}
          </select>
          <span className="text-xs text-slate-500">{CATEGORY_LABELS[p.category]?.examplesAr}</span>
        </label>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
          {([['showOurBranches', L('Families from its link see TechNova branches too', 'العائلات اللي جاية من لينكه تشوف فروع TechNova كمان')], ['showTrainerName', L('Show the instructor’s first name', 'يشوف الاسم الأول للمدرب')], ['noNames', L('Children without names (numbers only)', 'الأطفال من غير أسماء (أرقام بس)')], ['official', L('Official body', 'جهة رسمية')], ['seasonal', L('Seasonal', 'موسمي')]] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="checkbox" disabled={!canEdit || act.isPending} checked={!!sw[k]} onChange={(e) => saveCoop({ switches: { ...sw, [k]: e.target.checked } })} />{label}</label>
          ))}
          <label className="flex items-center gap-1.5"><input type="checkbox" disabled={!canEdit || act.isPending} checked={p.setupRequired} onChange={(e) => saveCoop({ setupRequired: e.target.checked })} />{L('No group before the check is finished', 'مايتفتحش جروب قبل ما الفحص يخلص')}</label>
        </div>
      </Box>

      {setup && (
        <Box title={L('Check before the start', 'الفحص قبل البداية')} hint={L('Grey ones are filled by the system; tick the rest yourself.', 'اللي عليها «تلقائي» السيستم بيملاها؛ الباقي علّم عليه بنفسك.')}>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {setup.rows.map((r) => (
              <li key={r.key}>
                <button type="button" disabled={!canEdit || r.auto || act.isPending} onClick={() => act.mutate({ action: 'check.tick', key: r.key, done: !r.done })} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm disabled:cursor-default enabled:hover:bg-slate-50">
                  {r.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
                  <span className={r.done ? 'text-slate-700' : 'text-slate-900'}>{L(r.en, r.ar)}</span>
                  {r.auto && <span className="text-[10px] text-slate-400">{L('auto', 'تلقائي')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Box>
      )}

      <Box title={L('The partner’s programmes', 'برامج الجهة')} hint={L('What we give this body. Tie each group to its programme; a camp makes its groups intensive (lessons do not wait).', 'اللي بنقدّمه للجهة دي. اربط كل جروب ببرنامجه؛ المعسكر بيخلّي جروباته مكثّفة (الدروس مابتستناش).')}>
        {data.programmes.length > 0 && (
          <ul className="space-y-1">{data.programmes.map((g) => (
            <li key={g.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-sm ${g.isActive ? '' : 'opacity-60'}`}>
              {/* 16/12 (owner: «اقدر اغيرها؟»): rename / change the shape / switch a programme off */}
              {editProg?.id === g.id ? (
                <span className="flex w-full flex-wrap items-end gap-2">
                  <Input className="h-8 min-w-40 flex-1" value={editProg.name} onChange={(e) => setEditProg({ ...editProg, name: e.target.value })} aria-label={L('Programme name', 'اسم البرنامج')} />
                  <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs" value={editProg.shape} onChange={(e) => setEditProg({ ...editProg, shape: e.target.value as Shape })} aria-label={L('Shape', 'الشكل')}>
                    {shapes.map((x) => <option key={x} value={x}>{L(SHAPE_LABELS[x].en, SHAPE_LABELS[x].ar)}</option>)}
                  </select>
                  <Button size="sm" className="h-8" disabled={act.isPending || editProg.name.trim().length < 2} onClick={() => act.mutate({ action: 'programme.save', id: g.id, name: editProg.name, shape: editProg.shape }, { onSuccess: () => setEditProg(null) })}>{L('Save', 'احفظ')}</Button>
                  <Button size="sm" variant="outline" className="h-8" onClick={() => setEditProg(null)}>{L('Cancel', 'إلغاء')}</Button>
                </span>
              ) : (
              <span><b>{g.name}</b> <span className="text-xs text-slate-500">{g.name === SHAPE_LABELS[g.shape]?.ar ? '' : `${L(SHAPE_LABELS[g.shape]?.en ?? g.shape, SHAPE_LABELS[g.shape]?.ar ?? g.shape)} · `}{L(COOP_LABELS[g.coop]?.en ?? g.coop, COOP_LABELS[g.coop]?.ar ?? g.coop)}</span></span>
              )}
              <span className="flex items-center gap-2 text-xs text-slate-500">
                {!g.isActive && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700">{L('Off', 'مقفول')}</span>}
                {((n: number) => L(`${n} group(s)`, n ? arCount(n, AR_NOUN.group) : 'لسه مفيش جروبات'))(data.groups.filter((x) => x.programmeId === g.id).length)}
                {canEdit && editProg?.id !== g.id && <>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => setEditProg({ id: g.id, name: g.name, shape: g.shape })}><Pencil className="me-1 h-3 w-3" />{L('Edit', 'عدّل')}</Button>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ action: 'programme.save', id: g.id, name: g.name, shape: g.shape, isActive: !g.isActive })}>{g.isActive ? L('Switch off', 'اقفل') : L('Switch on', 'افتح')}</Button>
                </>}
              </span>
              {/* ش1 (owner 16/12): who pays + the automatic family messages of this programme's groups */}
              <span className="flex w-full flex-wrap items-center gap-2 text-xs text-slate-600">
                <label className="flex items-center gap-1">{L('Who pays', 'مين بيدفع')}
                  <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs" disabled={!canEdit || act.isPending} value={g.payer ?? 'FAMILY'} title={L(PAYER_LABELS[g.payer ?? 'FAMILY'].en, PAYER_LABELS[g.payer ?? 'FAMILY'].hintAr)}
                    onChange={(e) => act.mutate({ action: 'programme.save', id: g.id, name: g.name, shape: g.shape, payer: e.target.value })}>
                    {PAYERS.map((x) => <option key={x} value={x}>{L(PAYER_LABELS[x].en, PAYER_LABELS[x].ar)}</option>)}
                  </select></label>
                <label className="flex items-center gap-1">
                  <input type="checkbox" disabled={!canEdit || act.isPending} checked={typeof g.familyMessages === 'boolean' ? g.familyMessages : familyMessagesByShape(g.shape)}
                    onChange={(e) => act.mutate({ action: 'programme.save', id: g.id, name: g.name, shape: g.shape, familyMessages: e.target.checked })} />
                  {L('Automatic family messages (renew? / we miss you / group rules / pickup)', 'رسايل الأهالي التلقائية (تكمّلوا؟ / وحشتنا / قواعد الجروب / الاستلام)')}
                </label>
                {/* schools part هـ (browser test 18/12): the hint follows who the families pay */}
                {(g.payer === 'BODY' || g.payer === 'FREE') && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{L('No family invoices, reminders or «overdue» in these groups', 'مفيش فواتير ولا تذكير ولا «متأخر» للأهالي في الجروبات دي')}</span>}
                {g.payer === 'SCHOOL' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{L('Families pay the body: an invoice for the record only (no reminders, no «overdue», never from the wallet); the body marks it paid from its portal', 'الأهالي بيدفعوا للجهة: فاتورة للتسجيل بس (مفيش تذكير ولا «متأخر» ولا خصم من المحفظة)، والجهة بتعلّم «اتدفع» من البوابة')}</span>}
                {g.payer === 'EITHER' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{L('Families pay us or the body: a normal invoice; the body can note a payment it took from its portal', 'الأهالي بيدفعوا لينا أو للجهة: فاتورة عادية، والجهة تقدر تسجّل دفعة استلمتها من البوابة')}</span>}
              </span>
              <ProgrammePlan key={`${g.id}:${JSON.stringify(g.plan ?? [])}`} prog={g} levels={data.levels ?? []} canEdit={canEdit} busy={act.isPending} groups={data.groups.filter((x) => x.programmeId === g.id).map((x) => ({ id: x.id, name: x.name }))}
                act={(body, o) => act.mutate(body, { onSuccess: (r) => o?.onSuccess?.(r) })} />
            </li>
          ))}</ul>
        )}
        {canEdit && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1 space-y-1 text-xs text-slate-600"><span>{L('Programme name', 'اسم البرنامج')}</span><Input className="h-9" value={prog.name} onChange={(e) => setProg({ ...prog, name: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Shape', 'الشكل')}</span>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={prog.shape} onChange={(e) => setProg({ ...prog, shape: e.target.value as Shape })}>
                {shapes.map((s) => <option key={s} value={s}>{L(SHAPE_LABELS[s].en, SHAPE_LABELS[s].ar)}</option>)}
              </select></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Who pays', 'مين بيدفع')}</span>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={prog.payer} onChange={(e) => setProg({ ...prog, payer: e.target.value as Payer })}>
                {PAYERS.map((x) => <option key={x} value={x}>{L(PAYER_LABELS[x].en, PAYER_LABELS[x].ar)}</option>)}
              </select></label>
            <Button size="sm" className="h-9" disabled={act.isPending || prog.name.trim().length < 2} onClick={() => act.mutate({ action: 'programme.save', ...prog }, { onSuccess: () => setProg({ name: '', shape: prog.shape, payer: prog.payer }) })}><Plus className="me-1 h-4 w-4" />{L('Add', 'ضيف')}</Button>
          </div>
        )}
        {data.groups.length > 0 && data.programmes.length > 0 && (
          <div className="space-y-1 border-t border-slate-100 pt-2">
            <p className="text-xs font-semibold text-slate-600">{L('Groups at this partner', 'جروبات الجهة')}</p>
            {data.groups.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{g.name}{g.intensive && <span className="ms-2 text-xs text-amber-700">{L('intensive', 'مكثّف')}</span>}
                  {/* S1119 (owner 18/12): who the families of this group pay, from its programme */}
                  {(() => { const pr = data.programmes.find((x) => x.id === g.programmeId); if (!pr) return null; const pay = pr.payer ?? 'FAMILY'; const t = pay === 'SCHOOL' ? L('families pay the body', 'الأهالي بيدفعوا للجهة') : pay === 'BODY' ? L('the body pays', 'الجهة بتدفع') : pay === 'FREE' ? L('free', 'مجاناً') : pay === 'EITHER' ? L('families pay us or the body', 'الأهالي بيدفعوا لينا أو للجهة') : L('families pay us', 'الأهالي بيدفعوا لينا'); return <span className="ms-2 text-xs text-slate-500">· {t}</span> })()}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                {g.level && <span className="text-xs text-slate-500">{g.level}</span>}
                <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs" disabled={!canEdit || act.isPending} value={g.programmeId ?? ''} onChange={(e) => act.mutate({ action: 'programme.group', groupId: g.id, programmeId: e.target.value || null }, { onSuccess: () => notify.success(L('Saved — the group follows this programme', 'اتحفظ — الجروب ماشي على البرنامج ده')) })}>
                  <option value="">{L('— no programme —', '— من غير برنامج —')}</option>
                  {data.programmes.filter((x) => x.isActive || x.id === g.programmeId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                {/* S1131: the class's school year in its programme's plan → its level (a class that began keeps its level) */}
                {(() => {
                  const plan = data.programmes.find((x) => x.id === g.programmeId)?.plan ?? []
                  const grades = plan.filter((r) => r.grade !== 'ALL').map((r) => r.grade)
                  if (!grades.length) return null
                  return (
                    <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs" aria-label={L('School year', 'الصف')} disabled={!canEdit || act.isPending} value={g.grade ?? ''}
                      onChange={(e) => act.mutate({ action: 'programme.group', groupId: g.id, programmeId: g.programmeId, grade: e.target.value || null }, {
                        onSuccess: (r) => { const v = r as { levelSet?: boolean; note?: string | null } | null; if (v?.note) notify.success(L(v.note.split(' · ')[0], v.note.split(' · ').pop() ?? v.note)); else notify.success(v?.levelSet ? L('Saved — the class took the level of its school year', 'اتحفظ — الفصل اخد مستوى الصف بتاعه') : L('Saved', 'اتحفظ')) },
                      })}>
                      <option value="">{plan.some((r) => r.grade === 'ALL') ? gradeLabel('ALL') : L('— school year —', '— الصف —')}</option>
                      {grades.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  )
                })()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Box>

      <Box title={L('The partner’s portal accounts', 'حسابات الشريك في البوابة')} hint={L('The person chooses the password from a one-time link (7 days). We never see it.', 'الشخص بيختار الباسورد من لينك لمرة واحدة (7 أيام). إحنا مابنشوفوش.')}>
        {data.people.length > 0 && (
          <ul className="space-y-1.5">{data.people.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-sm">
              <span className="min-w-0"><b>{u.name}</b> <span className="text-xs text-slate-500" dir="ltr">{u.phone ?? u.email}</span>
                <span className="ms-2 text-xs text-slate-500">{L(ROLE_LABELS[u.role]?.en ?? u.role, ROLE_LABELS[u.role]?.ar ?? u.role)}{!u.isActive ? ` · ${L('off', 'مقفول')}` : u.linkWaiting ? ` · ${L('no password yet', 'لسه ماختارش باسورد')}` : ''}{u.lastSeenAt ? ` · ${L('last visit', 'آخر دخول')} ${new Date(u.lastSeenAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })}` : ''}</span></span>
              {canEdit && (
                <span className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ action: 'person.change', personId: u.id, newLink: true })}>{L('New link', 'لينك جديد')}</Button>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ action: 'person.change', personId: u.id, isActive: !u.isActive })}>{u.isActive ? L('Switch off', 'اقفل') : L('Switch on', 'افتح')}</Button>
                  {u.role === 'VIEWER' && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setPickFor(pickFor?.id === u.id ? null : { id: u.id, ids: (u.groups ?? []).map((g) => g.id) })}>{L('Classes', 'الفصول')}</Button>}
                  {(data.places?.length ?? 0) > 1 && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setBranchFor(branchFor?.id === u.id ? null : { id: u.id, ids: (u.places ?? []).map((p) => p.id) })} data-testid="person-branches">{L('Branches', 'الفروع')}</Button>}
                </span>
              )}
              {/* S2422 (owner 24/12): a person of one branch sees only that branch (its classes, requests, statements, reports) */}
              {(data.places?.length ?? 0) > 1 && <span className="w-full text-xs text-slate-600">{L('Branches: ', 'الفروع: ')}<b>{u.places?.length ? u.places.map((p) => p.name).join('، ') : L('all', 'كلها')}</b></span>}
              {canEdit && branchFor?.id === u.id && (
                <span className="flex w-full flex-wrap items-center gap-1">
                  {(data.places ?? []).map((p) => {
                    const on = branchFor.ids.includes(p.id)
                    return <button key={p.id} type="button" aria-pressed={on} onClick={() => setBranchFor({ ...branchFor, ids: on ? branchFor.ids.filter((x) => x !== p.id) : [...branchFor.ids, p.id] })} className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-blue-500 bg-blue-50 font-semibold text-blue-800' : 'border-slate-200 bg-white text-slate-700'}`}>{p.name}</button>
                  })}
                  <span className="text-[11px] text-slate-500">{L('none chosen = every branch', 'من غير اختيار = كل الفروع')}</span>
                  <Button size="sm" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => { act.mutate({ action: 'person.change', personId: u.id, places: branchFor.ids }); setBranchFor(null) }}>{L('Save', 'احفظ')}</Button>
                </span>
              )}
              {u.role === 'VIEWER' && (
                <span className="w-full text-xs text-slate-600">{L('Sees: ', 'بيشوف: ')}<b>{u.groups?.length ? u.groups.map((g) => g.name).join('، ') : L('no class yet', 'ولا فصل لسه')}</b></span>
              )}
              {canEdit && pickFor?.id === u.id && (
                <span className="flex w-full flex-wrap items-center gap-1">
                  {data.groups.length > 1 && (() => { const every = data.groups.every((g) => pickFor.ids.includes(g.id)); return <button type="button" onClick={() => setPickFor({ ...pickFor, ids: every ? [] : data.groups.map((g) => g.id) })} className="rounded-full border border-blue-300 px-2 py-0.5 text-xs font-semibold text-blue-700">{every ? L('Clear all', 'شيل الكل') : L('All', 'الكل')}</button> })()}
                  {data.groups.map((g) => {
                    const on = pickFor.ids.includes(g.id)
                    return <button key={g.id} type="button" aria-pressed={on} onClick={() => setPickFor({ ...pickFor, ids: on ? pickFor.ids.filter((x) => x !== g.id) : [...pickFor.ids, g.id] })} className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-blue-500 bg-blue-50 font-semibold text-blue-800' : 'border-slate-200 bg-white text-slate-700'}`}>{g.name}</button>
                  })}
                  <Button size="sm" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => { act.mutate({ action: 'person.change', personId: u.id, groups: pickFor.ids }); setPickFor(null) }}>{L('Save', 'احفظ')}</Button>
                </span>
              )}
            </li>
          ))}</ul>
        )}
        {canEdit && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-32 flex-1 space-y-1 text-xs text-slate-600"><span>{L('Name', 'الاسم')}</span><Input className="h-9" value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} /></label>
            <label className="min-w-32 flex-1 space-y-1 text-xs text-slate-600"><span>{L('Mobile', 'الموبايل')}</span><Input className="h-9" dir="ltr" inputMode="tel" value={person.phone} onChange={(e) => setPerson({ ...person, phone: e.target.value })} /></label>
            <label className="min-w-32 flex-1 space-y-1 text-xs text-slate-600"><span>{L('E-mail (optional)', 'الإيميل (اختياري)')}</span><Input className="h-9" dir="ltr" value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Role', 'الدور')}</span>
              <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={person.role} onChange={(e) => setPerson({ ...person, role: e.target.value as PartnerRole })}>
                {(['MANAGER', 'COORDINATOR', 'VIEWER'] as const).map((r) => <option key={r} value={r}>{L(ROLE_LABELS[r].en, ROLE_LABELS[r].ar)}</option>)}
              </select></label>
            <Button size="sm" className="h-9" disabled={act.isPending || person.name.trim().length < 2} onClick={() => act.mutate({ action: 'person.add', ...person }, { onSuccess: () => setPerson({ name: '', phone: '', email: '', role: 'COORDINATOR' }) })}><Plus className="me-1 h-4 w-4" />{L('Add account', 'ضيف حساب')}</Button>
          </div>
        )}
        {link && (
          <div className="space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-sm">
            <p className="font-semibold text-emerald-900">{L('Send this link to the person (shown once):', 'ابعت اللينك ده للشخص (بيظهر مرة واحدة):')}</p>
            <p className="break-all text-xs" dir="ltr">{link}</p>
            <Button size="sm" variant="outline" className="h-8" onClick={() => copy(link)}><Copy className="me-1 h-3.5 w-3.5" />{L('Copy', 'انسخ')}</Button>
          </div>
        )}
      </Box>

      {p.coops.includes('SPONSOR') && (
        <Box title={L('Sponsored seats', 'المقاعد المدعومة')} hint={L('Children in our normal groups whose fees this body pays. Type the student’s registration number.', 'أطفال في جروباتنا العادية والجهة دي بتدفع عنهم. اكتب رقم تسجيل الطالب.')}>
          {data.seats.length > 0 && (
            <ul className="space-y-1">{data.seats.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-sm">
                <span><b>{s.name}</b> <span className="text-xs text-slate-500">{s.reg} · {L('from', 'من')} {s.from}</span></span>
                {canEdit && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ action: 'seat.save', studentId: s.studentId, from: s.from, isActive: !s.isActive })}>{s.isActive ? L('End', 'انهي') : L('Reopen', 'افتح تاني')}</Button>}
              </li>
            ))}</ul>
          )}
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-40 flex-1 space-y-1 text-xs text-slate-600"><span>{L('Registration number (TN/2026/0001)', 'رقم التسجيل (TN/2026/0001)')}</span><Input className="h-9" dir="ltr" value={seat} onChange={(e) => setSeat(e.target.value)} /></label>
              <Button size="sm" className="h-9" disabled={act.isPending || seat.trim().length < 5} onClick={() => act.mutate({ action: 'seat.save', studentId: seat.trim() }, { onSuccess: () => setSeat('') })}><Plus className="me-1 h-4 w-4" />{L('Add seat', 'ضيف مقعد')}</Button>
            </div>
          )}
        </Box>
      )}
    </div>
  )
}
