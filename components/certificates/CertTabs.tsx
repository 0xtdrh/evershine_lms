'use client'

/**
 * 9-ب batch 2 (10/12) — the certificates screen tabs:
 *  - ApprovalTab: certificates waiting for a manager (rule «after approval»), approve one / the chosen / all.
 *  - GroupTab: «who gets what» in one group (S677) + issue for everyone ready / reveal the group at the ceremony (S699).
 *  - RulesTab: when certificates come out / show, per company / branch / track / course / level (S694) + unpaid invoice (S691).
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, CheckCheck, Sparkles, Plus, Trash2, Award } from 'lucide-react'
import { LANG_LABELS, LANGS, type Lang } from '@/lib/certificates/design'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { StatusPill } from '@/components/ui/status-pill'
import { LABELS } from '@/lib/certificates/policy'

const btn = 'tn-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-50'

// ── waiting for approval ─────────────────────────────────────────────────────────────────────────────────────

interface Row { id: string; certificateNumber: string; title: string; studentName: string; course: string | null; campus: string | null; issuedDate: string }

export function ApprovalTab({ canApprove }: { canApprove: boolean }) {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['certificates', 'approve'], queryFn: () => fetchApi<{ rows: Row[]; total: number }>('/api/certificates?held=APPROVAL') })
  const [picked, setPicked] = useState<string[]>([])
  const approve = useMutation({
    mutationFn: (ids: string[]) => fetchApi<{ done: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify({ action: 'approve', ids }) }),
    onSuccess: (r) => { notify.success(L(`${r.done} approved`, `اتوافق على ${r.done}`)); setPicked([]); qc.invalidateQueries({ queryKey: ['certificates'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const rows = list.data?.rows ?? []
  if (list.isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  if (!rows.length) return <p className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">{L('Nothing is waiting for approval.', 'مفيش شهادات مستنية موافقة.')}</p>
  return (
    <div className="space-y-3" data-testid="cert-approve">
      {canApprove ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`} disabled={approve.isPending} onClick={() => approve.mutate(rows.map((r) => r.id))}>
            <CheckCheck className="h-4 w-4" />{L(`Approve all (${rows.length})`, `وافق على الكل (${rows.length})`)}
          </button>
          {picked.length ? (
            <button type="button" className={`${btn} border border-indigo-200 text-indigo-700 hover:bg-indigo-50`} disabled={approve.isPending} onClick={() => approve.mutate(picked)}>
              {L(`Approve the chosen (${picked.length})`, `وافق على المختارين (${picked.length})`)}
            </button>
          ) : null}
        </div>
      ) : <p className="text-sm text-slate-500">{L('Only a manager with the approve permission can approve.', 'الموافقة لمدير معاه صلاحية «موافقة» بس.')}</p>}
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 p-3">
            {canApprove ? <input type="checkbox" className="h-5 w-5" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id))} aria-label={r.studentName} /> : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{r.studentName}</span>
              <span className="block truncate text-xs text-slate-500">{r.course ?? r.title}{r.campus ? ` · ${r.campus}` : ''}</span>
            </span>
            <span className="font-mono text-xs text-slate-500" dir="ltr">{r.certificateNumber}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── who gets what (one group) ────────────────────────────────────────────────────────────────────────────────

interface Cand { studentId: string; name: string; finalScore: number | null; unpaid: boolean; state: string; certificate: { id: string; number: string; isRevealed: boolean } | null }
interface CandData { group: { id: string; name: string; level: string | null; course: string | null }; policy: { issue: string; reveal: string; invoice: string } | null; rows: Cand[] }

const STATE: Record<string, { tone: 'good' | 'wait' | 'bad' | 'off' | 'new' | 'neutral'; en: string; ar: string }> = {
  HAS: { tone: 'good', en: 'Has the certificate', ar: 'معاه الشهادة' },
  WAITING_APPROVAL: { tone: 'wait', en: 'Waiting for approval', ar: 'مستنية موافقة' },
  HIDDEN_UNPAID: { tone: 'wait', en: 'Issued, shown after payment', ar: 'طلعت، تظهر بعد الدفع' },
  READY: { tone: 'new', en: 'Passed — ready to issue', ar: 'نجح — جاهز للإصدار' },
  UNPAID_HOLD: { tone: 'bad', en: 'Passed — invoice not paid', ar: 'نجح — الفاتورة مش مدفوعة' },
  NOT_PASSED: { tone: 'off', en: 'Did not pass', ar: 'مانجحش' },
  NO_RESULT: { tone: 'neutral', en: 'No final result yet', ar: 'لسه مفيش نتيجة نهائية' },
  REVOKED: { tone: 'bad', en: 'Revoked', ar: 'ملغية' },
}

export function GroupTab({ canIssue, canUpdate }: { canIssue: boolean; canUpdate: boolean }) {
  const qc = useQueryClient()
  const groups = useQuery({ queryKey: ['groups-for-certs'], queryFn: () => fetchApi<{ id: string; name: string }[] | { groups: { id: string; name: string }[] }>('/api/groups?status=ALL&limit=500') })
  const groupList = useMemo(() => {
    const d = groups.data as unknown
    const arr = Array.isArray(d) ? d : (d as { groups?: unknown[]; items?: unknown[] })?.groups ?? (d as { items?: unknown[] })?.items ?? []
    return (arr as { id: string; name: string }[]).map((g) => ({ id: g.id, name: g.name }))
  }, [groups.data])
  const [groupId, setGroupId] = useState('')
  const cand = useQuery({ queryKey: ['cert-candidates', groupId], enabled: !!groupId, queryFn: () => fetchApi<CandData>(`/api/certificates/candidates?groupId=${groupId}`) })
  const bulk = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi<{ issued?: number; skipped?: number; done?: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r) => {
      if (r.issued != null) notify.success(L(`${r.issued} issued`, `طلع ${arCount(r.issued, AR_NOUN.certificate)}`))
      else notify.success(L(`${r.done} done`, `اتعمل ${r.done}`))
      qc.invalidateQueries({ queryKey: ['cert-candidates', groupId] }); qc.invalidateQueries({ queryKey: ['certificates'] })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const rows = cand.data?.rows ?? []
  const ready = rows.filter((r) => r.state === 'READY')
  const hidden = rows.filter((r) => r.state === 'HAS' && r.certificate && !r.certificate.isRevealed)
  const p = cand.data?.policy
  return (
    <div className="space-y-3" data-testid="cert-group">
      <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="min-h-11 w-full max-w-md rounded-xl border border-slate-200 bg-white px-3 text-sm" aria-label={L('Group', 'الجروب')}>
        <option value="">{L('Pick a group…', 'اختار جروب…')}</option>
        {groupList.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      {!groupId ? <p className="text-sm text-slate-500">{L('See who passed, who has the certificate, who is waiting — then issue or reveal for the whole group.', 'شوف مين نجح، ومين معاه الشهادة، ومين مستني — وبعدين طلّع أو اكشف للجروب كله.')}</p> : null}
      {cand.isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : null}
      {cand.data ? (
        <>
          {p ? (
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              {L('Rule for this group: ', 'قاعدة الجروب ده: ')}
              {L(LABELS.issue[p.issue as 'AUTO'][0], LABELS.issue[p.issue as 'AUTO'][1])} · {L(LABELS.reveal[p.reveal as 'CEREMONY'][0], LABELS.reveal[p.reveal as 'CEREMONY'][1])} · {L(LABELS.invoice[p.invoice as 'HIDE'][0], LABELS.invoice[p.invoice as 'HIDE'][1])}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {canIssue ? (
              <button type="button" disabled={!ready.length || bulk.isPending} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`} onClick={() => bulk.mutate({ action: 'issue', groupId })}>
                <Award className="h-4 w-4" />{L(`Issue for everyone ready (${ready.length})`, `طلّع لكل الجاهزين (${ready.length})`)}
              </button>
            ) : null}
            {canUpdate ? (
              <button type="button" disabled={!hidden.length || bulk.isPending} className={`${btn} border border-amber-300 text-amber-800 hover:bg-amber-50`} onClick={() => bulk.mutate({ action: 'reveal', ids: hidden.map((h) => h.certificate!.id) })}>
                <Sparkles className="h-4 w-4" />{L(`Reveal the group (${hidden.length})`, `اكشف شهادات الجروب (${hidden.length})`)}
              </button>
            ) : null}
          </div>
          {!rows.length ? <p className="text-sm text-slate-500">{L('No students in this group.', 'مفيش طلاب في الجروب ده.')}</p> : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {rows.map((r) => (
                <li key={r.studentId} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{r.name}</span>
                  {r.finalScore != null ? <span className="text-xs text-slate-500">{Math.round(r.finalScore)}%</span> : null}
                  {r.certificate ? <span className="font-mono text-xs text-slate-500" dir="ltr">{r.certificate.number}</span> : null}
                  <StatusPill tone={STATE[r.state]?.tone ?? 'neutral'}>{STATE[r.state] ? L(STATE[r.state].en, STATE[r.state].ar) : r.state}</StatusPill>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  )
}

// ── rules ────────────────────────────────────────────────────────────────────────────────────────────────────

interface Rule { scope: string; scopeId?: string | null; issue?: string | null; reveal?: string | null; invoice?: string | null; print?: string | null }
type StaffKind = 'QUALIFICATION' | 'TRAINING' | 'EXCELLENCE' | 'SERVICE' | 'ONBOARDING'
interface CertSettingsData { parentPrintMax: number; approvalRemindDays: number; staffValidityMonths: Record<StaffKind, number>; staffRemindDays: number; language: Lang }
interface RulesData { rules: Rule[]; settings: CertSettingsData; defaults: { issue: string; reveal: string; invoice: string; print: string }; canEdit: boolean; scopes: Record<string, { id: string; name: string }[]> }
export const STAFF_KIND_LABEL: Record<StaffKind, [string, string]> = {
  QUALIFICATION: ['Qualification', 'تأهيل'], TRAINING: ['Training / workshop', 'تدريب / ورشة'], EXCELLENCE: ['Excellence', 'تميّز'],
  SERVICE: ['Years of service', 'سنين خدمة'], ONBOARDING: ['Onboarding done', 'إتمام فترة التعيين'],
}

const SCOPES: Record<string, [string, string]> = { COMPANY: ['Whole company', 'الشركة كلها'], CAMPUS: ['Branch / place', 'فرع / مكان'], TRACK: ['Track', 'مسار'], COURSE: ['Course', 'كورس'], LEVEL: ['Level', 'ليفل'] }

export function RulesTab() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cert-rules'], queryFn: () => fetchApi<RulesData>('/api/certificates/rules') })
  const [draft, setDraft] = useState<Rule[] | null>(null)
  const [setDraftS, setSetDraftS] = useState<CertSettingsData | null>(null)
  const rules = draft ?? q.data?.rules ?? []
  const st = setDraftS ?? q.data?.settings ?? null
  const save = useMutation({
    mutationFn: (r: Rule[]) => fetchApi<{ rules: Rule[] }>('/api/certificates/rules', { method: 'PUT', body: JSON.stringify({ rules: r, ...(setDraftS ? { settings: setDraftS } : {}) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setDraft(null); setSetDraftS(null); qc.invalidateQueries({ queryKey: ['cert-rules'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading || !q.data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  const d = q.data
  const edit = (i: number, patch: Partial<Rule>) => setDraft(rules.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const sel = 'min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm disabled:bg-slate-50'
  const choice = (i: number, key: 'issue' | 'reveal' | 'invoice' | 'print', val: string | null | undefined) => (
    <select disabled={!d.canEdit} value={val ?? ''} onChange={(e) => edit(i, { [key]: e.target.value || null })} className={sel} aria-label={key}>
      <option value="">{L('— as the wider rule —', '— زي القاعدة الأعم —')}</option>
      {Object.entries(LABELS[key]).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}
    </select>
  )
  return (
    <div className="space-y-3" data-testid="cert-rules">
      <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900">
        {L('Without a rule: ', 'من غير قاعدة: ')}
        <b>{L(LABELS.issue[d.defaults.issue as 'AUTO'][0], LABELS.issue[d.defaults.issue as 'AUTO'][1])}</b> · <b>{L(LABELS.reveal[d.defaults.reveal as 'CEREMONY'][0], LABELS.reveal[d.defaults.reveal as 'CEREMONY'][1])}</b> · <b>{L(LABELS.invoice[d.defaults.invoice as 'HIDE'][0], LABELS.invoice[d.defaults.invoice as 'HIDE'][1])}</b>.
        {' '}{L('The most specific rule wins: level > course > track > branch > company.', 'الأدق هي اللي بتكسب: الليفل ← الكورس ← المسار ← الفرع ← الشركة.')}
      </p>
      {rules.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-6">
          <select disabled={!d.canEdit} value={r.scope} onChange={(e) => edit(i, { scope: e.target.value, scopeId: null })} className={sel} aria-label={L('Scope', 'النطاق')}>
            {Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}
          </select>
          {r.scope === 'COMPANY' ? <span className="self-center text-sm text-slate-500">{L('Everything', 'كل حاجة')}</span> : (
            <select disabled={!d.canEdit} value={r.scopeId ?? ''} onChange={(e) => edit(i, { scopeId: e.target.value })} className={sel} aria-label={L('Which', 'أنهي')}>
              <option value="">{L('Pick…', 'اختار…')}</option>
              {(d.scopes[r.scope] ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          {choice(i, 'issue', r.issue)}
          {choice(i, 'reveal', r.reveal)}
          {choice(i, 'invoice', r.invoice)}
          <div className="flex gap-2">
            {choice(i, 'print', r.print)}
            {d.canEdit ? <button type="button" onClick={() => setDraft(rules.filter((_, k) => k !== i))} className="min-h-11 rounded-xl px-2 text-red-600 hover:bg-red-50" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button> : null}
          </div>
        </div>
      ))}
      {st ? (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm" data-testid="cert-settings">
          <p className="font-semibold text-slate-800">{L('Settings', 'إعدادات')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2">{L('Prints a family may make of one certificate', 'عدد مرات طباعة ولي الأمر للشهادة الواحدة')}
              <input type="number" min={0} max={20} disabled={!d.canEdit} value={st.parentPrintMax} onChange={(e) => setSetDraftS({ ...st, parentPrintMax: Number(e.target.value) })} className={`${sel} w-20`} /></label>
            <label className="flex items-center justify-between gap-2">{L('Remind about approval after (days)', 'فكّر المدير بالموافقة بعد (أيام)')}
              <input type="number" min={1} max={30} disabled={!d.canEdit} value={st.approvalRemindDays} onChange={(e) => setSetDraftS({ ...st, approvalRemindDays: Number(e.target.value) })} className={`${sel} w-20`} /></label>
            <label className="flex items-center justify-between gap-2">{L('Remind before an instructor certificate ends (days)', 'فكّر قبل ما شهادة المدرب تخلص بـ (أيام)')}
              <input type="number" min={1} max={180} disabled={!d.canEdit} value={st.staffRemindDays} onChange={(e) => setSetDraftS({ ...st, staffRemindDays: Number(e.target.value) })} className={`${sel} w-20`} /></label>
          </div>
          <label className="flex flex-wrap items-center justify-between gap-2">{L('Language of a certificate with no design of its own', 'لغة الشهادة اللي مالهاش تصميم خاص')}
            <select disabled={!d.canEdit} value={st.language} onChange={(e) => setSetDraftS({ ...st, language: e.target.value as Lang })} className={sel}>
              {LANGS.map((l) => <option key={l} value={l}>{L(LANG_LABELS[l][0], LANG_LABELS[l][1])}</option>)}
            </select></label>
          <p className="text-xs text-slate-500">{L('A design has its own language (Certificate designs). At print time you can choose another one.', 'كل تصميم ليه لغته (من «تصميم الشهادات»). ووقت الطباعة تقدر تختار لغة تانية.')}</p>
          <p className="pt-1 font-medium text-slate-700">{L('Instructor certificates last (months, 0 = forever)', 'مدة شهادات المدربين (شهور، 0 = على طول)')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(STAFF_KIND_LABEL) as StaffKind[]).map((k) => (
              <label key={k} className="flex items-center justify-between gap-2">{L(STAFF_KIND_LABEL[k][0], STAFF_KIND_LABEL[k][1])}
                <input type="number" min={0} max={120} disabled={!d.canEdit} value={st.staffValidityMonths[k]} onChange={(e) => setSetDraftS({ ...st, staffValidityMonths: { ...st.staffValidityMonths, [k]: Number(e.target.value) } })} className={`${sel} w-20`} /></label>
            ))}
          </div>
        </div>
      ) : null}
      {d.canEdit ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} border border-slate-200 hover:bg-slate-50`} onClick={() => setDraft([...rules, { scope: rules.some((r) => r.scope === 'COMPANY') ? 'LEVEL' : 'COMPANY', scopeId: null }])}>
            <Plus className="h-4 w-4" />{L('Add a rule', 'ضيف قاعدة')}
          </button>
          {draft || setDraftS ? <button type="button" disabled={save.isPending} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`} onClick={() => save.mutate(rules)}>{L('Save', 'احفظ')}</button> : null}
        </div>
      ) : <p className="text-sm text-slate-500">{L('Only a manager with the approve permission changes the rules.', 'القواعد بيغيّرها مدير معاه صلاحية «موافقة» بس.')}</p>}
    </div>
  )
}

/**
 * 9-ب batch 5 (10/12): certificates for a workshop / competition / event. Pick a group (or several, one after the other),
 * tick the students who took part, write the event name + date + type → one certificate each, revealed at once
 * (the same event twice never gives a second one).
 */
export function EventTab({ canIssue }: { canIssue: boolean }) {
  const qc = useQueryClient()
  const groups = useQuery({ queryKey: ['groups-for-certs'], queryFn: () => fetchApi<unknown>('/api/groups?status=ALL&limit=500') })
  const groupList = useMemo(() => {
    const d = groups.data as unknown
    const arr = Array.isArray(d) ? d : (d as { groups?: unknown[] })?.groups ?? (d as { items?: unknown[] })?.items ?? []
    return (arr as { id: string; name: string }[]).map((g) => ({ id: g.id, name: g.name }))
  }, [groups.data])
  const [groupId, setGroupId] = useState('')
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [date, setDate] = useState(() => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10))
  const [type, setType] = useState<'ACHIEVEMENT' | 'COMPLETION' | 'PERFORMANCE'>('ACHIEVEMENT')
  // owner 11/12: shown at once, or kept for the ceremony day
  const [when, setWhen] = useState<'NOW' | 'CEREMONY'>('NOW')
  const [ceremonyDate, setCeremonyDate] = useState('')
  const cand = useQuery({ queryKey: ['cert-candidates', groupId], enabled: !!groupId, queryFn: () => fetchApi<CandData>(`/api/certificates/candidates?groupId=${groupId}`) })
  const go = useMutation({
    mutationFn: () => fetchApi<{ issued: number; had: number; refused: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify({ action: 'event', name, date, type, ceremonyDate: when === 'CEREMONY' ? ceremonyDate : null, studentIds: Object.keys(picked) }) }),
    onSuccess: (r) => {
      notify.success(L(`${r.issued} issued${r.had ? ` · ${r.had} already had one` : ''}`, `طلع ${arCount(r.issued, AR_NOUN.certificate)}${r.had ? ` · ${r.had} كان معاهم` : ''}`))
      setPicked({}); qc.invalidateQueries({ queryKey: ['certificates'] })
    },
    onError: (e: Error) => notify.error(String(e.message).split(' | ').reverse()[0]),
  })
  if (!canIssue) return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{L('You cannot issue certificates.', 'مش من صلاحياتك تطلّع شهادات.')}</p>
  const n = Object.keys(picked).length
  return (
    <div className="space-y-3" data-testid="event-tab">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block space-y-1 sm:col-span-3"><span className="text-xs text-slate-500">{L('Event / workshop / competition name (printed as the title)', 'اسم الفعالية / الورشة / المسابقة (بيتطبع كعنوان)')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('e.g. Robotics Day — 1st place', 'مثلاً يوم الروبوتات — المركز الأول')} /></label>
        <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Date', 'التاريخ')}</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Type', 'النوع')}</span>
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm">
            <option value="ACHIEVEMENT">{L('Achievement / prize', 'تفوّق / جايزة')}</option><option value="COMPLETION">{L('Took part', 'مشاركة')}</option><option value="PERFORMANCE">{L('Performance', 'أداء')}</option>
          </select></label>
        <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Pick students from a group', 'اختار طلاب من جروب')}</span>
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm">
            <option value="">{L('Pick a group…', 'اختار جروب…')}</option>{groupList.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select></label>
        <div className="flex flex-wrap items-end gap-3 sm:col-span-3" role="radiogroup" aria-label={L('When does the family see it?', 'تظهر لولي الأمر إمتى؟')}>
          <span className="w-full text-xs text-slate-500">{L('When does the family see it?', 'تظهر لولي الأمر إمتى؟')}</span>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="ev-when" checked={when === 'NOW'} onChange={() => setWhen('NOW')} />{L('At once', 'على طول')}</label>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="ev-when" checked={when === 'CEREMONY'} onChange={() => setWhen('CEREMONY')} />{L('On the ceremony day', 'يوم الحفلة')}</label>
          {when === 'CEREMONY' ? <input type="date" value={ceremonyDate} onChange={(e) => setCeremonyDate(e.target.value)} aria-label={L('Ceremony date', 'ميعاد الحفلة')} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm" /> : null}
        </div>
      </div>
      {cand.data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-2">
          <button type="button" className="mb-1 text-sm text-indigo-700 underline" onClick={() => setPicked((p) => ({ ...p, ...Object.fromEntries(cand.data!.rows.map((r) => [r.studentId, r.name])) }))}>{L('Tick the whole group', 'علّم الجروب كله')}</button>
          <ul className="max-h-72 divide-y overflow-auto">
            {cand.data.rows.map((r) => (
              <li key={r.studentId}><label className="flex min-h-11 items-center gap-2 px-1 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={!!picked[r.studentId]} onChange={(e) => setPicked((p) => { const x = { ...p }; if (e.target.checked) x[r.studentId] = r.name; else delete x[r.studentId]; return x })} />{r.name}
              </label></li>
            ))}
          </ul>
        </div>
      ) : cand.isLoading && groupId ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : null}
      {n ? <p className="text-sm text-slate-600">{L(`${n} students picked (from every group you opened)`, `اتختار ${arCount(n, AR_NOUN.student)} (من كل الجروبات اللي فتحتها)`)}: {Object.values(picked).slice(0, 8).join('، ')}{n > 8 ? '…' : ''}</p> : null}
      <button type="button" disabled={!n || name.trim().length < 3 || (when === 'CEREMONY' && !ceremonyDate) || go.isPending} onClick={() => go.mutate()} className={`${btn} bg-indigo-600 text-white`}>
        {go.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}{L(`Issue ${n} certificates`, `طلّع ${arCount(n, AR_NOUN.certificate)}`)}
      </button>
    </div>
  )
}

/**
 * Owner 11/12 (item 18): instructor certificates — issue one (qualification / training / excellence / service /
 * onboarding), see them all, end one. The automatic ones (instructor of the month, years of service, onboarding done)
 * come from the daily job. Validity per kind = the settings card in «Rules».
 */
interface StaffRow { id: string; certificateNumber: string; kind: string; title: string; issuedOn: string; validUntil: string | null; status: string; name: string }
export function StaffTab() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['staff-certificates'], queryFn: () => fetchApi<{ rows: StaffRow[]; can: { create: boolean; update: boolean } }>('/api/staff-certificates') })
  const teachers = useQuery({ queryKey: ['teachers-for-certs'], enabled: !!list.data?.can.create, queryFn: () => fetchApi<{ teachers: { id: string; firstName: string; lastName: string }[] }>('/api/teachers/for-selection') })
  const scopes = useQuery({ queryKey: ['cert-rules'], enabled: !!list.data?.can.create, queryFn: () => fetchApi<RulesData>('/api/certificates/rules') })
  const [f, setF] = useState<{ teacherId: string; kind: StaffKind; scopeType: 'TRACK' | 'COURSE' | 'LEVEL'; scopeId: string; title: string }>({ teacherId: '', kind: 'QUALIFICATION', scopeType: 'LEVEL', scopeId: '', title: '' })
  const [endId, setEndId] = useState<string | null>(null)
  const [endWhy, setEndWhy] = useState('')
  const issue = useMutation({
    mutationFn: () => fetchApi('/api/staff-certificates', { method: 'POST', body: JSON.stringify({ teacherId: f.teacherId, kind: f.kind, title: f.title || null, ...(f.kind === 'QUALIFICATION' ? { scopeType: f.scopeType, scopeId: f.scopeId } : {}) }) }),
    onSuccess: () => { notify.success(L('Certificate issued', 'الشهادة طلعت')); setF({ ...f, title: '', scopeId: '' }); qc.invalidateQueries({ queryKey: ['staff-certificates'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const revoke = useMutation({
    mutationFn: (v: { id: string; reason: string }) => fetchApi(`/api/staff-certificates/${v.id}`, { method: 'POST', body: JSON.stringify({ action: 'revoke', reason: v.reason }) }),
    onSuccess: () => { notify.success(L('Ended', 'اتلغت')); qc.invalidateQueries({ queryKey: ['staff-certificates'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (list.isLoading || !list.data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  const sel = 'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm'
  const fmtD = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
  return (
    <div className="space-y-3" data-testid="staff-certs">
      {list.data.can.create ? (
        <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
          <select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })} className={sel} aria-label={L('Instructor', 'المدرب')}>
            <option value="">{L('Pick the instructor…', 'اختار المدرب…')}</option>
            {(teachers.data?.teachers ?? []).map((t) => <option key={t.id} value={t.id}>{t.firstName} {t.lastName}</option>)}
          </select>
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as StaffKind })} className={sel} aria-label={L('Kind', 'النوع')}>
            {(Object.keys(STAFF_KIND_LABEL) as StaffKind[]).map((k) => <option key={k} value={k}>{L(STAFF_KIND_LABEL[k][0], STAFF_KIND_LABEL[k][1])}</option>)}
          </select>
          {f.kind === 'QUALIFICATION' ? (
            <div className="flex gap-2 sm:col-span-2">
              <select value={f.scopeType} onChange={(e) => setF({ ...f, scopeType: e.target.value as typeof f.scopeType, scopeId: '' })} className={sel} aria-label={L('For', 'على')}>
                <option value="TRACK">{L('Track', 'مسار')}</option><option value="COURSE">{L('Course', 'كورس')}</option><option value="LEVEL">{L('Level', 'مستوى')}</option>
              </select>
              <select value={f.scopeId} onChange={(e) => setF({ ...f, scopeId: e.target.value })} className={sel} aria-label={L('Which', 'أنهي')}>
                <option value="">{L('Pick…', 'اختار…')}</option>
                {(scopes.data?.scopes[f.scopeType === 'COURSE' ? 'COURSE' : f.scopeType] ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
          ) : (
            <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} className={`${sel} sm:col-span-2`} placeholder={L('Title (empty = the usual one)', 'العنوان (فاضي = العادي)')} />
          )}
          <button type="button" disabled={!f.teacherId || (f.kind === 'QUALIFICATION' && !f.scopeId) || issue.isPending} onClick={() => issue.mutate()} className={`${btn} bg-indigo-600 text-white lg:col-span-4`}>
            <Award className="h-4 w-4" />{L('Issue the certificate', 'اطلع الشهادة')}
          </button>
          <p className="text-xs text-slate-500 lg:col-span-4">{L('Automatic: instructor of the month, each year of service, onboarding done. A qualification also adds him to the qualified list (substitutes).', 'بتطلع لوحدها: مدرب الشهر، كل سنة خدمة، إتمام فترة التعيين. شهادة التأهيل كمان بتضيفه لقايمة المؤهلين (البدلاء).')}</p>
        </div>
      ) : null}
      {!list.data.rows.length ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">{L('No instructor certificates yet.', 'لسه مفيش شهادات مدربين.')}</p> : (
        <div className="divide-y rounded-xl border border-slate-200 bg-white">
          {list.data.rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{r.name} · {r.title}</p>
                <p className="text-xs text-slate-500">{L(STAFF_KIND_LABEL[r.kind as StaffKind]?.[0] ?? r.kind, STAFF_KIND_LABEL[r.kind as StaffKind]?.[1] ?? r.kind)} · {fmtD(r.issuedOn)}{r.validUntil ? ` → ${fmtD(r.validUntil)}` : ''} · <span className="font-mono" dir="ltr">{r.certificateNumber}</span></p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs ${r.status === 'VALID' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{r.status === 'VALID' ? L('Valid', 'سارية') : r.status === 'EXPIRED' ? L('Ended', 'خلصت') : L('Revoked', 'اتلغت')}</span>
                {r.status === 'VALID' ? <a href={`/reports/staff-certificate/${r.id}`} target="_blank" rel="noopener" className="rounded-lg border px-2 py-1 text-xs">{L('Print', 'اطبع')}</a> : null}
                {r.status === 'VALID' && list.data!.can.update ? (
                  endId === r.id ? (
                    <span className="flex items-center gap-1">
                      <input autoFocus value={endWhy} onChange={(e) => setEndWhy(e.target.value)} maxLength={300} placeholder={L('Why?', 'السبب؟')} className="min-h-9 w-36 rounded-lg border px-2 text-xs" />
                      <button type="button" disabled={endWhy.trim().length < 3 || revoke.isPending} className="rounded-lg bg-red-600 px-2 py-1 text-xs text-white disabled:opacity-50" onClick={() => revoke.mutate({ id: r.id, reason: endWhy }, { onSuccess: () => { setEndId(null); setEndWhy('') } })}>{L('End', 'إلغاء')}</button>
                      <button type="button" className="px-1 text-xs text-slate-500" onClick={() => setEndId(null)}>✕</button>
                    </span>
                  ) : <button type="button" className="rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50" onClick={() => { setEndId(r.id); setEndWhy('') }}>{L('End', 'إلغاء')}</button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
