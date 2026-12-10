'use client'

/**
 * 9-ب batch 2 (10/12) — the certificates screen tabs:
 *  - ApprovalTab: certificates waiting for a manager (rule «after approval»), approve one / the chosen / all.
 *  - GroupTab: «who gets what» in one group (S677) + issue for everyone ready / reveal the group at the ceremony (S699).
 *  - RulesTab: when certificates come out / show, per company / branch / track / course / level (S694) + unpaid invoice (S691).
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, CheckCheck, Sparkles, Plus, Trash2, Award } from 'lucide-react'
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
      if (r.issued != null) notify.success(L(`${r.issued} issued`, `طلع ${r.issued} شهادة`))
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

interface Rule { scope: string; scopeId?: string | null; issue?: string | null; reveal?: string | null; invoice?: string | null }
interface RulesData { rules: Rule[]; defaults: { issue: string; reveal: string; invoice: string }; canEdit: boolean; scopes: Record<string, { id: string; name: string }[]> }

const SCOPES: Record<string, [string, string]> = { COMPANY: ['Whole company', 'الشركة كلها'], CAMPUS: ['Branch / place', 'فرع / مكان'], TRACK: ['Track', 'مسار'], COURSE: ['Course', 'كورس'], LEVEL: ['Level', 'ليفل'] }

export function RulesTab() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cert-rules'], queryFn: () => fetchApi<RulesData>('/api/certificates/rules') })
  const [draft, setDraft] = useState<Rule[] | null>(null)
  const rules = draft ?? q.data?.rules ?? []
  const save = useMutation({
    mutationFn: (r: Rule[]) => fetchApi<{ rules: Rule[] }>('/api/certificates/rules', { method: 'PUT', body: JSON.stringify({ rules: r }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setDraft(null); qc.invalidateQueries({ queryKey: ['cert-rules'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading || !q.data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  const d = q.data
  const edit = (i: number, patch: Partial<Rule>) => setDraft(rules.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const sel = 'min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm disabled:bg-slate-50'
  const choice = (i: number, key: 'issue' | 'reveal' | 'invoice', val: string | null | undefined) => (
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
        <div key={i} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-5">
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
          <div className="flex gap-2">
            {choice(i, 'invoice', r.invoice)}
            {d.canEdit ? <button type="button" onClick={() => setDraft(rules.filter((_, k) => k !== i))} className="min-h-11 rounded-xl px-2 text-red-600 hover:bg-red-50" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button> : null}
          </div>
        </div>
      ))}
      {d.canEdit ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} border border-slate-200 hover:bg-slate-50`} onClick={() => setDraft([...rules, { scope: rules.some((r) => r.scope === 'COMPANY') ? 'LEVEL' : 'COMPANY', scopeId: null }])}>
            <Plus className="h-4 w-4" />{L('Add a rule', 'ضيف قاعدة')}
          </button>
          {draft ? <button type="button" disabled={save.isPending} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`} onClick={() => save.mutate(rules)}>{L('Save', 'احفظ')}</button> : null}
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
  const cand = useQuery({ queryKey: ['cert-candidates', groupId], enabled: !!groupId, queryFn: () => fetchApi<CandData>(`/api/certificates/candidates?groupId=${groupId}`) })
  const go = useMutation({
    mutationFn: () => fetchApi<{ issued: number; had: number; refused: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify({ action: 'event', name, date, type, studentIds: Object.keys(picked) }) }),
    onSuccess: (r) => {
      notify.success(L(`${r.issued} issued${r.had ? ` · ${r.had} already had one` : ''}`, `طلع ${r.issued} شهادة${r.had ? ` · ${r.had} كان معاهم` : ''}`))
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
      {n ? <p className="text-sm text-slate-600">{L(`${n} students picked (from every group you opened)`, `اتختار ${n} طالب (من كل الجروبات اللي فتحتها)`)}: {Object.values(picked).slice(0, 8).join('، ')}{n > 8 ? '…' : ''}</p> : null}
      <button type="button" disabled={!n || name.trim().length < 3 || go.isPending} onClick={() => go.mutate()} className={`${btn} bg-indigo-600 text-white`}>
        {go.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}{L(`Issue ${n} certificates`, `طلّع ${n} شهادة`)}
      </button>
    </div>
  )
}
