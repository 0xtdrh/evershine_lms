'use client'

/**
 * 6-4 CRM (owner 1/12): «who should I talk to now?» — one file per mobile (families, students 18+, schools, companies,
 * partners…), ordered by what must be done first (late / new → 🔥 hottest → oldest), the journey worked out from the
 * real data, the next step, the deadline for the first contact. Tab «Settings» (crm:approve): first-contact hours,
 * working hours, who gets new files.
 */
import { waHref } from '@/lib/ui/whatsapp'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Phone, MessageCircle, Clock, Contact } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { FilterBar } from '@/components/ui/filter-bar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { STAGES, type Heat, type NextStep } from '@/lib/crm/journey'
import { HEAT_CLASS, KIND_TEXT, STATUS_TEXT, fmtWhen, heatBadge, stageText, t3, type Options } from '@/components/crm/labels'
import { CrmSettingsPanel } from '@/components/crm/CrmSettingsPanel'
import { showTab } from '@/lib/ui/show-tab'
import { AdsTab } from '@/components/crm/AdsTab'
import { Ambassadors, AtRisk, DealsBoard, WinBack } from '@/components/crm/CareTabs'

type Row = {
  id: string; kind: string; name: string; orgName: string | null; phone: string | null; status: string; stage: string; score: number; heat: Heat
  step: NextStep & { dueAt: string | null }; owner: string | null; firstSource: string | null; lastSource: string | null; createdAt: string; firstDueAt: string | null; firstContactAt: string | null
}
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const wa = waHref

export default function CrmPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  const [f, setF] = useState({ q: '', kind: '', status: '', heat: '', owner: '', stage: '', late: '' })
  const [adding, setAdding] = useState(false)
  // links from «your work today»: ?late=1 / ?owner=me; from a website request: ?q=<mobile>
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('late') || p.get('owner') || p.get('q')) setF((x) => ({ ...x, q: p.get('q') ?? '', late: p.get('late') ? '1' : '', owner: p.get('owner') ?? '' }))
  }, [])
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['crm', qs], queryFn: () => fetchApi<{ total: number; lateCount?: number; rows: Row[] }>(`/api/crm/contacts?${qs}`), enabled: ready && can('crm', 'read') && !tab })
  const { data: opts } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<Options>('/api/crm/options'), enabled: ready && can('crm', 'read'), staleTime: 300_000 })
  if (ready && !can('crm', 'read')) return <AccessDenied title={L('Customer follow-up', 'متابعة العملاء')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  // the real number from the server (every matching file), not the late ones among the rows shown
  const lateCount = data?.lateCount ?? 0

  return (
    <PageFrame width="max-w-5xl" phoneBar={can('crm', 'create') && !tab}>
      <PageHeader
        icon={ICONS.crm}
        title={L('Customer follow-up', 'متابعة العملاء')}
        help={L('Who to talk to now — the most urgent first.', 'مين تكلّمه دلوقتي — الأهم الأول.')}
        primary={{ label: L('New contact', 'عميل جديد'), onClick: () => setAdding(true), icon: Plus, hidden: !can('crm', 'create') || !!tab }}
      />
      {!tab && <>
        <ScreenNumbers
          screen="crm"
          pick={(n) => n.key === 'CRM_LATE' ? { active: !!f.late, onClick: () => setF({ ...f, late: f.late ? '' : '1' }) }
            : n.key === 'CRM_MINE' ? { active: f.owner === 'me', onClick: () => setF({ ...f, owner: f.owner === 'me' ? '' : 'me' }) }
            : n.key === 'CRM_HOT' ? { active: f.heat === 'HOT', onClick: () => setF({ ...f, heat: f.heat === 'HOT' ? '' : 'HOT' }) }
            : undefined}
        />
        <AttentionLine screen="crm" />
      </>}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max min-w-full gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
          {[['', L('Contacts', 'العملاء')], ['deals', L('Deals', 'الصفقات')], ['risk', L('At risk', 'في خطر')], ['winback', L('Bring back', 'رجّعهم')], ['ambassadors', L('Ambassadors', 'السفراء')], ['ads', L('Ads', 'الإعلانات')], ...(can('crm', 'approve') ? [['settings', L('Settings', 'الإعدادات')]] : [])].map(([k, label]) => (
            <button key={k} ref={(tab ?? '') === k ? showTab : undefined} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 ${(tab ?? '') === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>
          ))}
        </div>
      </div>
      {tab === 'deals' ? <DealsBoard mine={false} /> : tab === 'risk' ? <AtRisk /> : tab === 'winback' ? <WinBack canEdit={can('crm', 'update')} /> : tab === 'ambassadors' ? <Ambassadors /> : tab === 'ads' ? <AdsTab /> : tab === 'settings' && can('crm', 'approve') ? <CrmSettingsPanel opts={opts} /> : (
        <>
          <FilterBar
            search={{ value: f.q, onChange: (q) => setF({ ...f, q }), placeholder: L('Name, mobile, school…', 'الاسم أو الموبايل أو المدرسة…') }}
            quick={[
              { key: 'late', label: L('Late', 'متأخر'), active: !!f.late, onClick: () => setF({ ...f, late: f.late ? '' : '1' }), tone: 'red', count: lateCount || undefined },
              { key: 'mine', label: L('Mine', 'بتوعي'), active: f.owner === 'me', onClick: () => setF({ ...f, owner: f.owner === 'me' ? '' : 'me' }) },
              { key: 'hot', label: '🔥 ' + L('Hot', 'سخن'), active: f.heat === 'HOT', onClick: () => setF({ ...f, heat: f.heat === 'HOT' ? '' : 'HOT' }), tone: 'amber' },
              { key: 'none', label: L('Not given to anyone', 'مش متوزّع'), active: f.owner === 'none', onClick: () => setF({ ...f, owner: f.owner === 'none' ? '' : 'none' }) },
            ]}
            fields={[
              { key: 'kind', label: L('Type', 'النوع'), value: f.kind, onChange: (kind) => setF({ ...f, kind }), options: Object.keys(KIND_TEXT).map((k) => ({ value: k, label: t3(KIND_TEXT, k) })) },
              { key: 'stage', label: L('Journey', 'الرحلة'), value: f.stage, onChange: (stage) => setF({ ...f, stage }), options: STAGES.map((s) => ({ value: s, label: stageText(s) })) },
              { key: 'status', label: L('Status', 'الحالة'), value: f.status, onChange: (status) => setF({ ...f, status }), options: Object.keys(STATUS_TEXT).map((k) => ({ value: k, label: t3(STATUS_TEXT, k) })), allLabel: L('Open + not now', 'المفتوح + مش دلوقتي') },
              { key: 'owner', label: L('Given to', 'متوزّع على'), value: ['me', 'none'].includes(f.owner) ? '' : f.owner, onChange: (owner) => setF({ ...f, owner }), options: (opts?.people ?? []).map((p) => ({ value: p.id, label: p.name })) },
            ]}
            active={[f.kind, f.status, f.heat, f.owner, f.stage, f.late].filter(Boolean).length}
            onReset={() => setF({ q: f.q, kind: '', status: '', heat: '', owner: '', stage: '', late: '' })}
          />
          {isLoading ? <PageSkeleton variant="list" rows={5} title={false} /> : !data?.rows.length ? (
            <ListEmpty failed={isError} onRetry={() => { void refetch() }} icon={ICONS.crm} title={L('Nobody here yet', 'لسه مفيش حد هنا')} filtered={[f.kind, f.status, f.heat, f.owner, f.stage, f.late, f.q].some(Boolean)}
              onClear={() => setF({ q: '', kind: '', status: '', heat: '', owner: '', stage: '', late: '' })}
              hint={L('Forms, website requests and new accounts land here by themselves. A call or a visit? Add the person yourself.', 'الفورمات وطلبات الموقع والحسابات الجديدة بتنزل هنا لوحدها. حد اتصل أو زار؟ ضيفه بنفسك.')}
              action={can('crm', 'create') ? { label: L('New contact', 'عميل جديد'), onClick: () => setAdding(true), icon: Plus } : null} />
          ) : (
            <>
              <p className="text-xs text-slate-500">{L(`${data.total} contacts`, `${data.total} عميل`)}</p>
              <div className="tn-stagger grid gap-2">
                {data.rows.map((r) => <ContactCard key={r.id} r={r} />)}
              </div>
            </>
          )}
        </>
      )}
      <NewContact open={adding} onClose={() => setAdding(false)} opts={opts} />
    </PageFrame>
  )
}

function ContactCard({ r }: { r: Row }) {
  const late = r.step.key === 'LATE_FIRST'
  return (
    <div className={`rounded-2xl border bg-white p-3 shadow-sm ${late ? 'border-rose-300' : r.step.urgent ? 'border-amber-200' : 'border-slate-200'}`}>
      <Link href={`/dashboard/crm/${r.id}`} className="block space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg" aria-hidden>{KIND_TEXT[r.kind]?.[2]}</span>
          <span className="min-w-0 flex-1 truncate font-bold text-slate-900">{r.name}{r.orgName && r.orgName !== r.name ? <span className="font-normal text-slate-500"> · {r.orgName}</span> : null}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${HEAT_CLASS[r.heat]}`}>{heatBadge(r.heat)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>{t3(KIND_TEXT, r.kind)}</span>
          <span>🧭 {stageText(r.stage)}</span>
          {r.status !== 'OPEN' && <span className="rounded bg-slate-100 px-1.5">{t3(STATUS_TEXT, r.status)}</span>}
          <span>👤 {r.owner ?? L('Not given to anyone', 'مش متوزّع')}</span>
        </div>
        {r.step.key !== 'NONE' && (
          <p className={`flex items-center gap-1.5 text-sm font-semibold ${late ? 'text-rose-700' : r.step.urgent ? 'text-amber-800' : 'text-slate-700'}`}>
            <Clock className="h-4 w-4 shrink-0" />{L(r.step.en, r.step.ar)}{r.step.dueAt && ['CALL_NEW', 'LATE_FIRST'].includes(r.step.key) ? <span className="font-normal opacity-80"> · {L('by', 'قبل')} {fmtWhen(r.step.dueAt)}</span> : null}
          </p>
        )}
      </Link>
      {r.phone && (
        <div className="mt-2 flex gap-2">
          <a href={`tel:${r.phone}`} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"><Phone className="h-4 w-4" />{L('Call', 'اتصال')}</a>
          <a href={wa(r.phone)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800"><MessageCircle className="h-4 w-4" />{L('WhatsApp', 'واتساب')}</a>
        </div>
      )}
    </div>
  )
}

function NewContact({ open, onClose, opts }: { open: boolean; onClose: () => void; opts?: Options }) {
  const qc = useQueryClient()
  const [v, setV] = useState({ kind: 'FAMILY', name: '', orgName: '', phone: '', email: '', campusId: '', note: '', adLinkId: '' })
  const org = !['FAMILY', 'STUDENT'].includes(v.kind)
  const save = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/crm/contacts', { method: 'POST', body: JSON.stringify({ ...v, orgName: org ? v.orgName || null : null, email: v.email || null, campusId: v.campusId || null, note: v.note || null, adLinkId: v.adLinkId || null }) }),
    onSuccess: (x) => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['crm'] }); onClose(); window.location.href = `/dashboard/crm/${x.id}` },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <BottomSheet open={open} onClose={onClose} title={L('New contact', 'عميل جديد')}>
      <div className="space-y-3">
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Type', 'النوع')}
          <select className={inp} value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>{Object.keys(KIND_TEXT).map((k) => <option key={k} value={k}>{KIND_TEXT[k][2]} {t3(KIND_TEXT, k)}</option>)}</select>
        </label>
        {org && <label className="block space-y-1 text-sm font-medium text-slate-700">{L('School / company name', 'اسم المدرسة / الشركة')}<input className={inp} value={v.orgName} onChange={(e) => setV({ ...v, orgName: e.target.value })} /></label>}
        <label className="block space-y-1 text-sm font-medium text-slate-700">{org ? L('Contact person', 'الشخص المسؤول') : L('Name', 'الاسم')}<input className={inp} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Mobile', 'الموبايل')}<input className={inp} dir="ltr" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('E-mail (optional)', 'الإيميل (اختياري)')}<input className={inp} dir="ltr" inputMode="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Branch', 'الفرع')}
          <select className={inp} value={v.campusId} onChange={(e) => setV({ ...v, campusId: e.target.value })}><option value="">{L('— Not set —', '— مش محدد —')}</option>{opts?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
        {!!opts?.ads?.length && <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Which ad did they come from? (if they said)', 'جه من أنهي إعلان؟ (لو قال)')}
          <select className={inp} value={v.adLinkId} onChange={(e) => setV({ ...v, adLinkId: e.target.value })}><option value="">—</option>{opts.ads.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.code}</option>)}</select>
        </label>}
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Note', 'ملاحظة')}<textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
        <p className="text-xs text-slate-500">{L('The same mobile is always the same file: if it exists you will see it.', 'نفس الموبايل = نفس الملف: لو موجود هيفتحلك.')}</p>
        <button type="button" disabled={save.isPending || v.name.trim().length < 2 || v.phone.trim().length < 8} onClick={() => save.mutate()} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
      </div>
    </BottomSheet>
  )
}
