'use client'

/**
 * Schools board (S1293, S1726–S1731, owner 21/12): every school from «interested» to «working partner», what its families did
 * and the one next thing to do. Rules: lib/schools/board-rules.ts, engine: lib/schools/board.ts, design: docs/design-schools-board.md.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { activeCount, useUrlFilters } from '@/hooks/use-url-filters'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KeyNumbers } from '@/components/ui/key-numbers'
import { FilterBar } from '@/components/ui/filter-bar'
import { ListEmpty } from '@/components/ui/list-empty'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { SchoolCard } from '@/components/schools/SchoolCard'
import { SchoolSheet } from '@/components/schools/SchoolSheet'
import { BoardSettingsSheet, NewSchool } from '@/components/schools/BoardForms'
import type { Board } from '@/components/schools/board-types'
import { STAGES, STAGE_TEXT } from '@/lib/schools/board-rules'
import { Handshake, Plus, School, Settings2, Users } from 'lucide-react'

const FILTERS = { q: '', stage: '', need: '', school: '' }
const MONTHS: [string, string][] = [['January', 'يناير'], ['February', 'فبراير'], ['March', 'مارس'], ['April', 'أبريل'], ['May', 'مايو'], ['June', 'يونيو'], ['July', 'يوليو'], ['August', 'أغسطس'], ['September', 'سبتمبر'], ['October', 'أكتوبر'], ['November', 'نوفمبر'], ['December', 'ديسمبر']]

export default function SchoolsBoardPage() {
  const { can, ready } = useMyPermissions()
  const [f, setF] = useUrlFilters(FILTERS)
  const [adding, setAdding] = useState(false)
  const [settings, setSettings] = useState(false)
  const allowed = can('crm', 'read')
  const q = useQuery({ queryKey: ['schools-board'], queryFn: () => fetchApi<Board>('/api/schools-board'), enabled: allowed })
  const rows = useMemo(() => {
    const all = q.data?.rows ?? [], text = f.q.trim().toLowerCase()
    return all.filter((r) => (f.stage === 'OUT' ? r.state !== 'OPEN' : r.state === 'OPEN' && (!f.stage || r.stage === f.stage))
      && (!text || [r.name, r.contactName, r.phone, r.campus, r.owner].some((x) => x?.toLowerCase().includes(text)))
      && (f.need === 'URGENT' ? r.step.urgent : f.need === 'WORTH' ? r.worth?.level === 'YES' : f.need === 'WORKSHOP' ? r.needsWorkshop : f.need === 'NOBRANCH' ? !r.campusId : true))
  }, [q.data, f])
  if (!ready) return <PageFrame><PageSkeleton variant="list" /></PageFrame>
  if (!allowed) return <AccessDenied />
  const d = q.data, all = d?.rows ?? []
  const count = (s: string) => all.filter((r) => r.state === 'OPEN' && r.stage === s).length
  const out = all.filter((r) => r.state !== 'OPEN').length, urgent = all.filter((r) => r.step.urgent).length
  const need = (k: string) => setF({ need: f.need === k ? '' : k, stage: '' })
  const clear = () => setF({ q: '', stage: '', need: '' })
  return (
    <PageFrame phoneBar={can('crm', 'create')}>
      <PageHeader icon={Handshake} title={L('Schools board', 'لوحة المدارس')} help={L('Every school from «interested» to «working partner»: what its families did and what to do next.', 'كل مدرسة من «مهتمة» لحد «شريك شغّال»: عيلاتها عملت إيه، وإيه اللي جاي.')}
        primary={{ label: L('New school', 'مدرسة جديدة'), icon: Plus, onClick: () => setAdding(true), hidden: !can('crm', 'create') }}
        more={[
          { label: L('Board settings', 'إعدادات اللوحة'), icon: Settings2, onClick: () => setSettings(true), hidden: !can('partners', 'update') || !d },
          { label: L('Partners', 'الشركاء'), icon: Handshake, href: '/dashboard/partners', hidden: !can('partners', 'read') },
          { label: L('Students’ schools', 'مدارس الطلاب'), icon: School, href: '/dashboard/schools', hidden: !can('students', 'read') },
          { label: L('Customer follow-up', 'متابعة العملاء'), icon: Users, href: '/dashboard/crm' },
        ]} />
      {q.isError ? <ListEmpty failed title={L('The board did not load', 'اللوحة ماحمّلتش')} onRetry={() => q.refetch()} /> : (
        <>
          <KeyNumbers loading={q.isLoading} items={d ? [
            { key: 'URGENT', label: L('Need you now', 'محتاجين حركة'), value: urgent, tone: urgent ? 'wait' : 'neutral', active: f.need === 'URGENT', onClick: () => need('URGENT') },
            { key: 'WORTH', label: L('Worth a contract', 'تستاهل عقد'), value: d.totals.worth, tone: d.totals.worth ? 'good' : 'neutral', active: f.need === 'WORTH', onClick: () => need('WORTH') },
            { key: 'WORKSHOP', label: L('No workshop for long', 'من غير ورشة من زمان'), value: d.totals.needWorkshop, tone: d.totals.needWorkshop ? 'wait' : 'neutral', active: f.need === 'WORKSHOP', onClick: () => need('WORKSHOP') },
            { key: 'PAID', label: L('Came → paid', 'حضروا ← دفعوا'), value: `${d.totals.came} ${L('→', '←')} ${d.totals.paid}`, hint: L(`${d.totals.booked} booked`, `${d.totals.booked} حجزوا`) },
          ] : []} />
          {d?.bestMonth && <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">{L(`Best month for workshops: ${MONTHS[d.bestMonth.month - 1][0]} (about ${d.bestMonth.came} children came to each)`, `أحسن شهر للورش: ${MONTHS[d.bestMonth.month - 1][1]} (حوالي ${d.bestMonth.came} طفل في كل ورشة)`)}</p>}
          {!!d?.noBranch && <button type="button" onClick={() => need('NOBRANCH')} aria-pressed={f.need === 'NOBRANCH'} className={`flex min-h-11 w-full items-center rounded-xl border px-3 text-start text-sm ${f.need === 'NOBRANCH' ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{L(`${d.noBranch} school(s) with no branch: only the management sees them — give each to a branch`, `مدارس من غير فرع (${d.noBranch}): الإدارة بس شايفاها — سلّم كل واحدة لفرع`)}</button>}
          <FilterBar search={{ value: f.q, onChange: (v) => setF({ q: v }), placeholder: L('School, person or mobile…', 'مدرسة أو اسم أو موبايل…') }} active={activeCount(f, FILTERS, ['q', 'school'])} onReset={clear}
            quick={[{ key: 'ALL', label: L('All', 'الكل'), active: !f.stage, count: all.length - out, onClick: () => setF({ stage: '' }) },
              ...STAGES.filter((s) => count(s) > 0 || f.stage === s).map((s) => ({ key: s, label: L(STAGE_TEXT[s].en, STAGE_TEXT[s].ar), active: f.stage === s, count: count(s), onClick: () => setF({ stage: s, need: '' }) })),
              ...(out ? [{ key: 'OUT', label: L('Not now / lost', 'مش دلوقتي / خسرناها'), active: f.stage === 'OUT', count: out, onClick: () => setF({ stage: 'OUT', need: '' }) }] : [])]}>
            <DataExchangeButtons dataset="schoolsBoard" />
          </FilterBar>
          {q.isLoading ? <PageSkeleton variant="list" title={false} /> : rows.length ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <SchoolCard key={r.id} r={r} onOpen={() => setF({ school: r.id })} />)}</div>
          ) : all.length ? <ListEmpty filtered onClear={clear} title={L('No school with these filters', 'مفيش مدرسة بالفلاتر دي')} /> : (
            <ListEmpty icon={School} title={L('No schools yet', 'لسه مفيش مدارس')} hint={L('Add the first school that is interested, then plan its workshop.', 'ضيف أول مدرسة مهتمة، وبعدها حدّد ورشتها.')} action={can('crm', 'create') ? { label: L('New school', 'مدرسة جديدة'), icon: Plus, onClick: () => setAdding(true) } : null} />
          )}
        </>
      )}
      <SchoolSheet id={f.school || null} onClose={() => setF({ school: '' })} />
      <NewSchool open={adding} onClose={() => setAdding(false)} onMade={(id) => { setAdding(false); setF({ school: id }) }} />
      {d && <BoardSettingsSheet open={settings} onClose={() => setSettings(false)} now={d.settings} />}
    </PageFrame>
  )
}
