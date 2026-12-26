'use client'

/** S547: the incident log — managers see their places, whoever reported sees their own. Design: docs/design-incidents.md. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { shortDay } from '@/lib/dates/session-day'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { activeCount, useUrlFilters } from '@/hooks/use-url-filters'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KeyNumbers } from '@/components/ui/key-numbers'
import { FilterBar } from '@/components/ui/filter-bar'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { IncidentSheet, SEV_TONE, whenText, type Incident } from '@/components/incidents/IncidentSheet'
import { ReportSheet } from '@/components/incidents/ReportSheet'
import { KINDS, KIND_TEXT, SEVERITY_TEXT, STATE_TEXT } from '@/lib/incidents/rules'
import { Plus, ShieldAlert } from 'lucide-react'

interface Data { rows: Incident[]; totals: { open: number; due: number; familyNotTold: number; thisMonth: number }; can: { create: boolean; act: boolean; seesAll: boolean } }
const FILTERS = { q: '', status: 'LIVE', kind: '', from: '', to: '', id: '', new: '', group: '' }

export default function IncidentsPage() {
  const ar = useI18n().locale === 'ar'
  const { can, ready } = useMyPermissions()
  const [f, setF, reset] = useUrlFilters(FILTERS)
  const [adding, setAdding] = useState(false)
  const allowed = can('incidents', 'create') || can('incidents', 'read')
  // «needs a look» is worked out here from the open ones
  const status = f.status === 'DUE' || f.status === 'TELL' ? 'LIVE' : f.status === 'ALL' ? '' : f.status
  const qs = new URLSearchParams(Object.entries({ q: f.q, status, kind: f.kind, from: f.from, to: f.to }).filter(([, v]) => v)).toString()
  const q = useQuery({ queryKey: ['incidents', qs], queryFn: () => fetchApi<Data>(`/api/incidents?${qs}`), enabled: ready && allowed })
  if (!ready) return <PageFrame><PageSkeleton variant="list" /></PageFrame>
  if (!allowed) return <AccessDenied />
  const d = q.data, rows = (d?.rows ?? []).filter((r) => (f.status !== 'DUE' || r.due) && (f.status !== 'TELL' || r.students.some((s) => !s.toldHow)))
  const pick = (s: string) => setF({ status: f.status === s ? 'LIVE' : s })
  const formOpen = adding || !!f.new
  const filtered = !!f.q || !!f.kind || !!f.from || !!f.to || f.status !== 'LIVE'
  return (
    <PageFrame phoneBar={can('incidents', 'create')}>
      <PageHeader icon={ShieldAlert} title={L('Incident log', 'سجل الحوادث')} help={d?.can.seesAll === false ? L('What you reported, and what was done about it.', 'اللي بلّغت عنه، واتعمل فيه إيه.') : L('What happened, who was told, and what was done, until it is closed.', 'إيه اللي حصل، ومين اتبلّغ، واتعمل إيه، لحد ما تتقفل.')}
        primary={{ label: L('Something happened', 'حاجة حصلت'), icon: Plus, onClick: () => setAdding(true), hidden: !can('incidents', 'create') }} />
      {q.isError ? <ListEmpty failed title={L('The log did not load', 'السجل ماحمّلش')} onRetry={() => q.refetch()} /> : (
        <>
          {d?.can.seesAll !== false && <KeyNumbers loading={q.isLoading} items={d ? [
            { key: 'DUE', label: L('Need a look', 'محتاجة متابعة'), value: d.totals.due, tone: d.totals.due ? 'bad' : 'good', active: f.status === 'DUE', onClick: () => pick('DUE') },
            { key: 'OPEN', label: L('Open', 'مفتوحة'), value: d.totals.open, tone: d.totals.open ? 'wait' : 'neutral', active: f.status === 'LIVE', onClick: () => setF({ status: 'LIVE' }) },
            { key: 'TELL', label: L('Family not told', 'الأهل لسه ماعرفوش'), value: d.totals.familyNotTold, tone: d.totals.familyNotTold ? 'wait' : 'neutral', active: f.status === 'TELL', onClick: () => pick('TELL') },
            { key: 'MONTH', label: L('This month', 'الشهر ده'), value: d.totals.thisMonth },
          ] : []} />}
          <FilterBar search={{ value: f.q, onChange: (v) => setF({ q: v }), placeholder: L('Number or words…', 'رقم أو كلمة…') }} active={activeCount(f, FILTERS, ['q', 'id', 'new', 'group'])} onReset={reset}
            quick={[
              { key: 'LIVE', label: L('Open', 'مفتوحة'), active: f.status === 'LIVE', onClick: () => setF({ status: 'LIVE' }) }, ...(d?.can.seesAll === false ? [] : [{ key: 'DUE', label: L('Need a look', 'محتاجة متابعة'), active: f.status === 'DUE', tone: 'red' as const, onClick: () => setF({ status: 'DUE' }) }]),
              { key: 'CLOSED', label: L('Closed', 'اتقفلت'), active: f.status === 'CLOSED', onClick: () => setF({ status: 'CLOSED' }) }, { key: 'ALL', label: L('All', 'الكل'), active: f.status === 'ALL', onClick: () => setF({ status: 'ALL' }) },
            ]}
            fields={[{ key: 'kind', label: L('Kind', 'النوع'), value: f.kind, onChange: (v) => setF({ kind: v }), options: KINDS.map((k) => ({ value: k, label: `${KIND_TEXT[k].icon} ${L(KIND_TEXT[k].en, KIND_TEXT[k].ar)}` })) }, { key: 'from', label: L('From', 'من'), kind: 'date', value: f.from, onChange: (v) => setF({ from: v }) }, { key: 'to', label: L('To', 'لحد'), kind: 'date', value: f.to, onChange: (v) => setF({ to: v }) }]}>
            <DataExchangeButtons dataset="incidents" filters={{ from: f.from, to: f.to }} />
          </FilterBar>
          {q.isLoading ? <PageSkeleton variant="list" title={false} /> : rows.length ? (
            <div className="grid gap-2.5 lg:grid-cols-2">
              {rows.map((r) => (
                <button key={r.id} type="button" data-testid="incident-row" onClick={() => setF({ id: r.id })} className={`tn-press flex gap-3 rounded-2xl border bg-white p-3.5 text-start hover:border-indigo-300 ${r.due ? 'border-rose-300' : 'border-slate-200'}`}>
                  <span className="text-2xl" aria-hidden>{KIND_TEXT[r.kind].icon}</span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-1.5"><b className="text-slate-900">{L(KIND_TEXT[r.kind].en, KIND_TEXT[r.kind].ar)}</b><StatusPill tone={SEV_TONE[r.severity]}>{L(SEVERITY_TEXT[r.severity].en, SEVERITY_TEXT[r.severity].ar)}</StatusPill><StatusPill tone={r.status === 'CLOSED' ? 'off' : r.due ? 'bad' : 'wait'}>{r.due ? L('Needs a look', 'محتاجة متابعة') : L(STATE_TEXT[r.status].en, STATE_TEXT[r.status].ar)}</StatusPill></span>
                    <span className="block text-xs text-slate-500">{whenText(r.at, ar)} · {r.place}{r.group ? ` · ${r.group}` : ''}</span>
                    <span className="line-clamp-2 text-sm text-slate-700" dir="auto">{r.text}</span>
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">{r.students.length > 0 && <span>{L(`${r.students.length} child(ren)`, arCount(r.students.length, AR_NOUN.child))}</span>}{r.students.some((s) => !s.toldHow) && <span className="font-medium text-amber-700">{L('Family not told yet', 'الأهل لسه ماعرفوش')}</span>}{r.followUpAt && r.status !== 'CLOSED' && <span>{L(`Look again ${shortDay(r.followUpAt, false)}`, `المتابعة ${shortDay(r.followUpAt, true)}`)}{r.owner ? ` · ${r.owner}` : ''}</span>}{r.partner && !r.partnerToldAt && r.status !== 'CLOSED' && <span className="font-medium text-amber-700">{L('Partner not told yet', 'الشريك لسه ماعرفش')}</span>}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : filtered ? <ListEmpty filtered onClear={reset} title={L('Nothing with these filters', 'مفيش حاجة بالفلاتر دي')} /> : <ListEmpty good title={L('Nothing open. All is well.', 'مفيش حاجة مفتوحة. كله تمام.')} hint={L('If something happens in a session or at the place, report it at once from here.', 'لو حصل أي حاجة في حصة أو في المكان، بلّغ عنها من هنا على طول.')} />}
        </>
      )}
      <IncidentSheet id={f.id || null} onClose={() => setF({ id: '' })} />
      <ReportSheet open={formOpen} groupId={f.group} kind={f.new} onClose={() => { setAdding(false); setF({ new: '', group: '' }) }} onSent={(id) => { setAdding(false); setF({ new: '', group: '', id }) }} />
    </PageFrame>
  )
}
