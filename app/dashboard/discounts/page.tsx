'use client'

import { HandDiscounts } from '@/components/discounts/HandDiscounts'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { BadgePercent, Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { GiveDiscountDialog, valueText, type DiscountTypeOption } from '@/components/discounts/GiveDiscountDialog'
import { ApplyToInvoicesDialog, type AffectedInvoice } from '@/components/discounts/ApplyToInvoicesDialog'
import { statusName } from '@/lib/i18n/status'
import { egp } from '@/lib/i18n/money'
import { bi } from '@/lib/i18n/bilingual'
import { L, useI18n } from '@/lib/i18n/client'
import { DateInput } from '@/components/ui/date-input'

interface TypeRow extends DiscountTypeOption {
  scopeType: string
  scopeId: string | null
  validFrom: string | null
  validTo: string | null
  stackable: boolean
  appliesToOneToOne?: boolean
  _count?: { assignments: number; invoiceDiscounts: number }
}
interface Assignment {
  id: string
  status: string
  value: number
  reason: string | null
  rejectedReason: string | null
  discountType: { name: string; valueType: string; duration: string; approvalMode: string }
  student: { id: string; firstName: string; lastName: string; registrationNumber: string } | null
  group: { id: string; name: string } | null
  track: { id: string; name: string } | null
  requestedBy: string | null
  approvedBy: string | null
  createdAt: string
}
interface Options {
  tracks: { id: string; name: string }[]
  courses: { id: string; name: string; trackId: string | null }[]
  levels: { id: string; name: string; subjectId: string }[]
  groups: { id: string; name: string; detail: string }[]
}
interface Rules { allowStacking: boolean; maxTotalPercent: number | null; siblingAppliesTo: 'SECOND_AND_LATER' | 'ALL'; earlyRenewalTypeId: string | null; birthdayTypeId?: string | null; handMaxPercent?: number }
interface Report { total: number; byType: Row[]; byGroup: Row[]; byStaff: Row[] }
interface Row { name: string; amount: number; count: number }

const KIND = bi({ MANUAL: ['Manual', 'يدوي'], SIBLING: ['Siblings', 'إخوات'], PROMO: ['Limited-time offer', 'عرض لفترة'], OTHER: ['Other', 'حاجة تانية'] })
const DURATION = bi({ EVERY_CYCLE: ['Every month', 'كل شهر'], FIRST_CYCLE: ['First month only', 'أول شهر بس'], ONE_TIME: ['One time', 'مرة واحدة'] })
const APPROVAL = bi({ STAFF: ['Any staff member', 'أي حد من الموظفين'], MANAGER: ['Manager only', 'المدير بس'], STAFF_WITH_APPROVAL: ['Staff requests, manager approves', 'الموظف يطلب والمدير يوافق'] })
const STATUS_CLASS: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  ENDED: 'bg-slate-100 text-slate-600 border-slate-200',
}

const emptyType = (): Partial<TypeRow> => ({
  name: '', kind: 'MANUAL', valueType: 'PERCENT', value: 10, editableValue: false, maxValue: null,
  duration: 'EVERY_CYCLE', autoApply: false, approvalMode: 'STAFF_WITH_APPROVAL', // 2026-10-24: a new type needs a manager's OK unless chosen otherwise
  scopeType: 'ALL', scopeId: null,
  validFrom: null, validTo: null, stackable: true, isActive: true,
})

export default function DiscountsPage() {
  useI18n() // re-render on a language switch
  const [urlTab, setUrlTab] = useUrlTab()
  const { data: session, status } = useSession()
  const role = session?.user?.role
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    enabled: status === 'authenticated' && !!role,
  })
  const p = perms?.permissions ?? {}
  const can = {
    read: !!p.discounts?.includes('read') || !!p.discount_approvals?.includes('read'),
    give: !!p.discounts?.includes('create') || !!p.discount_approvals?.includes('approve'),
    approve: !!p.discount_approvals?.includes('approve'),
    end: !!p.discounts?.includes('update') || !!p.discount_approvals?.includes('approve'),
    types: !!p.discount_types?.includes('read'),
    editTypes: !!p.discount_types?.includes('update') || !!p.discount_types?.includes('create'),
    rules: !!p.finance_settings?.includes('read'),
    editRules: !!p.finance_settings?.includes('update'),
  }

  if (status === 'loading' || (status === 'authenticated' && !perms)) return null
  if (!can.read && !can.types) return <AccessDenied />

  return (
    <PageFrame>
      <PageHeader icon={ICONS.discount} title={L('Discounts', 'الخصومات')} help={L('Discount types, discounts given, approvals and the monthly report.', 'أنواع الخصومات، والخصومات المتطبّقة، والموافقات، والتقرير الشهري.')} />
      <HandDiscounts />
      <Tabs value={urlTab ?? (can.approve ? 'requests' : 'given')} onValueChange={setUrlTab}>
        <TabsList className="flex-wrap">
          {can.approve && <TabsTrigger value="requests">{L('Requests', 'الطلبات')}</TabsTrigger>}
          {can.read && <TabsTrigger value="given">{L('Discounts', 'الخصومات')}</TabsTrigger>}
          {can.types && <TabsTrigger value="types">{L('Types', 'الأنواع')}</TabsTrigger>}
          {can.read && <TabsTrigger value="report">{L('Report', 'التقرير')}</TabsTrigger>}
          {can.rules && <TabsTrigger value="rules">{L('Rules', 'القواعد')}</TabsTrigger>}
        </TabsList>
        {can.approve && <TabsContent value="requests"><Requests /></TabsContent>}
        {can.read && <TabsContent value="given"><Given canGive={can.give} canEnd={can.end} /></TabsContent>}
        {can.types && <TabsContent value="types"><Types canEdit={can.editTypes} /></TabsContent>}
        {can.read && <TabsContent value="report"><ReportTab /></TabsContent>}
        {can.rules && <TabsContent value="rules"><RulesTab canEdit={can.editRules} /></TabsContent>}
      </Tabs>
    </PageFrame>
  )
}

function who(a: Assignment) {
  if (a.student) return `${a.student.firstName} ${a.student.lastName} (${a.student.registrationNumber})`
  if (a.group) return L(`Whole group ${a.group.name}`, `جروب ${a.group.name} كله`)
  return '—'
}
function where(a: Assignment) {
  if (a.student && a.group) return L(`group ${a.group.name}`, `جروب ${a.group.name}`)
  if (a.track) return L(`track ${a.track.name}`, `تراك ${a.track.name}`)
  return a.student ? 'all groups' : ''
}

function Requests() {
  const qc = useQueryClient()
  const [ask, setAsk] = useState<{ id: string; invoices: AffectedInvoice[] } | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['discounts', 'PENDING'], queryFn: () => fetchApi<Assignment[]>('/api/discounts?status=PENDING') })
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'approve' | 'reject'; reason?: string }) =>
      fetchApi<{ assignment: { id: string }; affectedInvoices: AffectedInvoice[] }>(`/api/discounts/${id}`, { method: 'PATCH', body: JSON.stringify({ action, reason }) }),
    onSuccess: (r, v) => {
      notify.success(v.action === 'approve' ? 'Approved' : 'Rejected')
      qc.invalidateQueries({ queryKey: ['discounts'] })
      if (v.action === 'approve' && r.affectedInvoices?.length) setAsk({ id: r.assignment.id, invoices: r.affectedInvoices })
    },
    onError: (err: Error) => notify.error(err.message || L('Could not save', 'ماتحفظش')),
  })
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{L('Waiting for approval', 'مستني موافقة')}</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>}
        {data?.length === 0 && <p className="text-sm text-muted-foreground">{L('No requests.', 'مفيش طلبات.')}</p>}
        {data?.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
            <div className="min-w-0">
              <div className="font-medium">{a.discountType.name} · {a.discountType.valueType === 'PERCENT' ? `${a.value}%` : egp(a.value)}</div>
              <div className="text-xs text-muted-foreground">{who(a)} {where(a) && `· ${where(a)}`} {L('· by', '· من')} {a.requestedBy ?? '—'}{a.reason ? ` · ${a.reason}` : ''}</div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => act.mutate({ id: a.id, action: 'approve' })} disabled={act.isPending}><Check className="mr-1 h-4 w-4" /> {L('Approve', 'موافقة')}</Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const reason = await askText(L('Reject this discount? The reason (optional):', 'ترفض الخصم ده؟ السبب (اختياري):'), { yes: L('Reject', 'ارفض'), danger: true })
                  if (reason !== null) act.mutate({ id: a.id, action: 'reject', reason: reason || undefined })
                }}
                disabled={act.isPending}
              >
                <X className="mr-1 h-4 w-4" /> {L('Reject', 'رفض')}
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
      <ApplyToInvoicesDialog assignmentId={ask?.id ?? null} invoices={ask?.invoices ?? []} onDone={() => setAsk(null)} />
    </Card>
  )
}

function Given({ canGive, canEnd }: { canGive: boolean; canEnd: boolean }) {
  const qc = useQueryClient()
  const [filter, setFilter] = useState('ACTIVE')
  const [groupDialog, setGroupDialog] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['discounts', 'list', filter],
    queryFn: () => fetchApi<Assignment[]>(`/api/discounts${filter === 'ALL' ? '' : `?status=${filter}`}`),
  })
  const end = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/discounts/${id}`, { method: 'PATCH', body: JSON.stringify({ action: 'end' }) }),
    onSuccess: () => { notify.success(L('Stopped from the next invoice', 'اتوقف من الفاتورة الجاية')); qc.invalidateQueries({ queryKey: ['discounts'] }) },
    onError: (err: Error) => notify.error(err.message || L('Could not stop it', 'ماتوقفش')),
  })
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{L('Discounts given', 'الخصومات المتطبّقة')}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['ACTIVE', 'PENDING', 'ENDED', 'REJECTED', 'ALL'].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All' : s}</SelectItem>)}
              </SelectContent>
            </Select>
            {canGive && <Button variant="outline" onClick={() => setGroupDialog(true)}><Plus className="mr-1 h-4 w-4" /> {L('Whole-group discount', 'خصم لجروب كامل')}</Button>}
          </div>
        </div>
        <CardDescription>{L('For one student, open the student page › Discounts › Add.', 'لطالب واحد: افتح صفحة الطالب › الخصومات › إضافة.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>}
        {data?.length === 0 && <p className="text-sm text-muted-foreground">{L('Nothing here.', 'مفيش حاجة هنا.')}</p>}
        {data?.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
            <div className="min-w-0">
              <div className="font-medium">
                {a.discountType.name} · {a.discountType.valueType === 'PERCENT' ? `${a.value}%` : egp(a.value)}
                <span className={`ml-2 rounded border px-1.5 py-0.5 text-xs ${STATUS_CLASS[a.status] ?? ''}`}>{statusName(a.status)}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {who(a)} {where(a) && `· ${where(a)}`} {L('· by', '· من')} {a.requestedBy ?? '—'}
                {a.approvedBy && a.approvedBy !== a.requestedBy ? L(` · approved by ${a.approvedBy}`, ` · وافق ${a.approvedBy}`) : ''}
                {a.reason ? ` · ${a.reason}` : ''}{a.rejectedReason ? L(` · rejected: ${a.rejectedReason}`, ` · اترفض: ${a.rejectedReason}`) : ''}
              </div>
            </div>
            {canEnd && (a.status === 'ACTIVE' || a.status === 'PENDING') && (
              <Button size="sm" variant="ghost" onClick={() => end.mutate(a.id)} disabled={end.isPending}>{L('Stop', 'وقّف')}</Button>
            )}
          </div>
        ))}
      </CardContent>
      <GiveDiscountDialog open={groupDialog} onOpenChange={setGroupDialog} student={null} />
    </Card>
  )
}

function Types({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Partial<TypeRow> | null>(null)
  const { data } = useQuery({ queryKey: ['discount-types'], queryFn: () => fetchApi<TypeRow[]>('/api/discount-types') })
  const { data: options } = useQuery({ queryKey: ['discount-options'], queryFn: () => fetchApi<Options>('/api/discounts/options') })
  const remove = useMutation({
    mutationFn: (id: string) => fetchApi<{ deactivated?: boolean }>(`/api/discount-types/${id}`, { method: 'DELETE' }),
    onSuccess: (r) => { notify.success(r?.deactivated ? L('Already used: switched off instead of deleted', 'الخصم ده اتستخدم قبل كده، فاتقفل بدل ما يتمسح') : L('Deleted', 'اتمسح')); qc.invalidateQueries({ queryKey: ['discount-types'] }) },
    onError: (err: Error) => notify.error(err.message || L('Could not delete', 'ماتمسحش')),
  })
  const scopeName = (t: TypeRow) => {
    if (t.scopeType === 'ALL' || !t.scopeId) return L('Everywhere', 'في كل حتة')
    const list = t.scopeType === 'TRACK' ? options?.tracks : t.scopeType === 'COURSE' ? options?.courses : t.scopeType === 'LEVEL' ? options?.levels : options?.groups
    return `${({ TRACK: L('Track', 'تراك'), COURSE: L('Course', 'كورس'), LEVEL: L('Level', 'مستوى'), GROUP: L('Group', 'جروب') } as Record<string, string>)[t.scopeType] ?? ''} ${list?.find((x) => x.id === t.scopeId)?.name ?? ''}`
  }
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">{L('Discount types', 'أنواع الخصومات')}</CardTitle>
          {canEdit && <Button onClick={() => setEditing(emptyType())}><Plus className="mr-1 h-4 w-4" /> {L('New type', 'نوع جديد')}</Button>}
        </div>
        <CardDescription>{L('Editing a type changes NEW invoices only; issued invoices keep their discount.', 'تعديل النوع بيأثر على الفواتير الجديدة بس؛ الفواتير اللي طلعت بتفضل بخصمها.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {data?.length === 0 && <p className="text-sm text-muted-foreground">{L('No types yet. Start with e.g. “Siblings 10%”, “Manual”, “Summer offer”.', 'لسه مفيش أنواع. ابدأ مثلاً بـ «إخوات 10%»، «يدوي»، «عرض الصيف».')}</p>}
        {data?.map((t) => (
          <div key={t.id} className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm ${t.isActive ? '' : 'opacity-60'}`}>
            <div className="min-w-0">
              <div className="font-medium">{t.name} · {valueText(t)}{t.editableValue ? ` (editable${t.maxValue != null ? `, max ${Number(t.maxValue)}` : ''})` : ''}{!t.isActive && ' · off'}</div>
              <div className="text-xs text-muted-foreground">
                {KIND[t.kind]} · {DURATION[t.duration]} · {t.autoApply ? L('automatic', 'تلقائي') : APPROVAL[t.approvalMode]} · {scopeName(t)}
                {t.stackable ? L(' · combines with others', ' · بيتجمع مع خصم تاني') : L(' · not combined with others', ' · مابيتجمعش مع خصم تاني')}
                {(t.validFrom || t.validTo) && ` · ${t.validFrom ? t.validFrom.slice(0, 10) : '…'} → ${t.validTo ? t.validTo.slice(0, 10) : '…'}`}
                {t._count ? ` · ${L('used on', 'اتطبق على')} ${L(`${t._count.invoiceDiscounts} invoice(s)`, arCount(t._count.invoiceDiscounts, AR_NOUN.invoice))}` : ''}
              </div>
            </div>
            {canEdit && (
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" onClick={() => setEditing(t)} aria-label={L('Edit', 'تعديل')}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={async () => { if ((await ask(L(`Delete "${t.name}"?`, `تمسح «${t.name}»؟`)))) remove.mutate(t.id) }} aria-label={L('Delete', 'امسح')}><Trash2 className="h-4 w-4 text-red-600" /></Button>
              </div>
            )}
          </div>
        ))}
      </CardContent>
      {editing && <TypeDialog value={editing} options={options} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function TypeDialog({ value, options, onClose }: { value: Partial<TypeRow>; options?: Options; onClose: () => void }) {
  const qc = useQueryClient()
  const [t, setT] = useState<Partial<TypeRow>>(value)
  const set = (patch: Partial<TypeRow>) => setT({ ...t, ...patch })
  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...t,
        value: Number(t.value),
        maxValue: t.editableValue && t.maxValue !== null && t.maxValue !== undefined && t.maxValue !== '' ? Number(t.maxValue) : null,
        validFrom: t.validFrom || null,
        validTo: t.validTo || null,
        scopeId: t.scopeType === 'ALL' ? null : t.scopeId,
      }
      return t.id
        ? fetchApi(`/api/discount-types/${t.id}`, { method: 'PATCH', body: JSON.stringify(body) })
        : fetchApi('/api/discount-types', { method: 'POST', body: JSON.stringify(body) })
    },
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['discount-types'] }); onClose() },
    onError: (err: Error) => notify.error(err.message || L('Could not save', 'ماتحفظش')),
  })
  const scopeList = useMemo(() => {
    if (t.scopeType === 'TRACK') return options?.tracks ?? []
    if (t.scopeType === 'COURSE') return options?.courses ?? []
    if (t.scopeType === 'LEVEL') return (options?.levels ?? []).map((l) => ({ id: l.id, name: `${options?.courses.find((c) => c.id === l.subjectId)?.name ?? ''} — ${l.name}` }))
    if (t.scopeType === 'GROUP') return options?.groups ?? []
    return []
  }, [t.scopeType, options])
  useEffect(() => { if (t.kind === 'SIBLING' && t.autoApply === undefined) set({ autoApply: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (label: string, v: string | undefined, onChange: (v: string) => void, items: { value: string; label: string }[]) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={v} onValueChange={onChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  )
  const check = (label: string, v: boolean | undefined, onChange: (v: boolean) => void, hint?: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={!!v} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] sm:max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{t.id ? L('Edit discount type', 'تعديل نوع الخصم') : L('New discount type', 'نوع خصم جديد')}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label>{L('Name', 'الاسم')}</Label>
            <Input value={t.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder={L('e.g. Siblings, Summer offer, Manual', 'مثلاً: إخوات، عرض الصيف، يدوي')} />
          </div>
          {pick(L('Kind', 'النوع'), t.kind, (v) => set({ kind: v, ...(v === 'SIBLING' ? { autoApply: true } : {}) }), Object.entries(KIND).map(([value, label]) => ({ value, label })))}
          {pick(L('Value type', 'نوع القيمة'), t.valueType, (v) => set({ valueType: v as 'PERCENT' | 'FIXED' }), [{ value: 'PERCENT', label: L('Percentage (%)', 'نسبة (%)') }, { value: 'FIXED', label: L('Fixed amount (EGP)', 'مبلغ ثابت (ج.م)') }])}
          <div className="space-y-1">
            <Label>{L('Value (', 'القيمة (')}{t.valueType === 'PERCENT' ? '%' : L('EGP', 'ج.م')})</Label>
            <Input type="number" min={0} value={t.value ?? ''} onChange={(e) => set({ value: e.target.value })} />
          </div>
          {pick(L('How long', 'لمدة قد إيه'), t.duration, (v) => set({ duration: v }), Object.entries(DURATION).map(([value, label]) => ({ value, label })))}
          <div className="sm:col-span-2">
            {check(L('Staff may change the value when giving it', 'الموظف يقدر يغيّر القيمة وهو بيديه'), t.editableValue, (v) => set({ editableValue: v }))}
          </div>
          {t.editableValue && (
            <div className="space-y-1">
              <Label>{L('Maximum value', 'أقصى قيمة')}</Label>
              <Input type="number" min={0} value={t.maxValue ?? ''} onChange={(e) => set({ maxValue: e.target.value === '' ? null : e.target.value })} />
            </div>
          )}
          <div className="sm:col-span-2">
            {check(L('Automatic (the system applies it, no one gives it by hand)', 'تلقائي (السيستم بيطبّقه، محدش بيديه بإيده)'), t.autoApply, (v) => set({ autoApply: v }),
              t.kind === 'SIBLING' ? L('Siblings: who gets it is set in the Rules tab.', 'الإخوات: مين ياخده بيتحدد من تبويب القواعد.') : L('Applies to everyone in "Where" during its dates.', 'بيتطبّق على كل اللي في «فين» في التواريخ بتاعته.'))}
          </div>
          {!t.autoApply && pick(L('Who can give it', 'مين يقدر يديه'), t.approvalMode, (v) => set({ approvalMode: v }), Object.entries(APPROVAL).map(([value, label]) => ({ value, label })))}
          {pick(L('Where', 'فين'), t.scopeType, (v) => set({ scopeType: v, scopeId: null }), [
            { value: 'ALL', label: L('Everywhere', 'في كل حتة') }, { value: 'TRACK', label: L('A track', 'تراك') }, { value: 'COURSE', label: L('A course', 'كورس') }, { value: 'LEVEL', label: L('A level', 'مستوى') }, { value: 'GROUP', label: L('A group', 'جروب') },
          ])}
          {t.scopeType !== 'ALL' && pick(L('Which one', 'أنهي واحد'), t.scopeId ?? undefined, (v) => set({ scopeId: v }), scopeList.map((x) => ({ value: x.id, label: x.name })))}
          <div className="space-y-1">
            <Label>{L('From (optional)', 'من (اختياري)')}</Label>
            <DateInput value={t.validFrom ? String(t.validFrom).slice(0, 10) : ''} onChange={(e) => set({ validFrom: e.target.value || null })} />
          </div>
          <div className="space-y-1">
            <Label>{L('To (optional)', 'لحد (اختياري)')}</Label>
            <DateInput value={t.validTo ? String(t.validTo).slice(0, 10) : ''} onChange={(e) => set({ validTo: e.target.value || null })} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            {check(L('Can be combined with other discounts', 'ينفع يتجمع مع خصومات تانية'), t.stackable, (v) => set({ stackable: v }), L('If not, it only applies alone (when it is the better deal). Combining must also be allowed in Rules.', 'لو لأ: بيتطبّق لوحده لما يكون هو الأحسن. ولازم التجميع يكون مسموح في القواعد كمان.'))}
            {check(L('Also on One-to-One', 'كمان على One-to-One'), !!t.appliesToOneToOne, (v) => set({ appliesToOneToOne: v }), L('Off = this discount never touches a One-to-One. On + "applied automatically" = it applies by itself.', 'مقفول = الخصم ده مابيقربش من One-to-One. مفتوح ومعاه «تلقائي» = بيتطبّق لوحده.'))}
            {check(L('Active', 'شغّال'), t.isActive, (v) => set({ isActive: v }))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
          <Button onClick={() => save.mutate()} disabled={!t.name || save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {L('Save', 'حفظ')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ReportTab() {
  const today = new Date()
  const first = new Date(today.getFullYear(), today.getMonth(), 1)
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const [from, setFrom] = useState(iso(first))
  const [to, setTo] = useState(iso(today))
  const { data, isLoading } = useQuery({
    queryKey: ['discounts-report', from, to],
    queryFn: () => fetchApi<Report>(`/api/discounts/report?from=${from}&to=${to}`),
  })
  const table = (title: string, rows: Row[] = []) => (
    <div>
      <p className="mb-1 text-sm font-semibold">{title}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : rows.map((r) => (
        <div key={r.name} className="flex items-baseline justify-between gap-2 border-b py-1 text-sm">
          <span className="min-w-0 break-words" dir="auto">{r.name.includes(' · ') ? L(r.name.split(' · ')[0], r.name.split(' · ')[1]) : r.name} <span className="text-xs text-muted-foreground">({r.count})</span></span>
          <span className="shrink-0 tabular-nums">{r.amount.toLocaleString('en-US')} {L('EGP', 'ج.م')}</span>
        </div>
      ))}
    </div>
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{L('Discounts on invoices issued in the period', 'الخصومات على الفواتير اللي طلعت في الفترة')}</CardTitle>
        <div className="flex flex-wrap items-end gap-2 pt-2">
          <div className="space-y-1"><Label>{L('From', 'من')}</Label><DateInput value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label>{L('To', 'لحد')}</Label><DateInput value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p> : (
          <>
            <p className="text-lg font-semibold">{L('Total:', 'الإجمالي:')} {data?.total.toLocaleString('en-US') ?? 0} {L('EGP', 'ج.م')}</p>
            <div className="grid gap-4 md:grid-cols-3">
              {table(L('By type', 'حسب النوع'), data?.byType)}
              {table(L('By group', 'حسب الجروب'), data?.byGroup)}
              {table(L('Given by', 'مين اداه'), data?.byStaff)}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function RulesTab({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['discount-rules'], queryFn: () => fetchApi<Rules>('/api/discounts/rules') })
  const [r, setR] = useState<Rules | null>(null)
  useEffect(() => { if (data) setR(data) }, [data])
  const { data: types } = useQuery({ queryKey: ['discount-types'], queryFn: () => fetchApi<TypeRow[]>('/api/discount-types') })
  const save = useMutation({
    mutationFn: (v: Rules) => fetchApi<Rules>('/api/discounts/rules', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Rules saved', 'القواعد اتحفظت')); qc.invalidateQueries({ queryKey: ['discount-rules'] }) },
    onError: (err: Error) => notify.error(err.message || L('Could not save', 'ماتحفظش')),
  })
  if (!r) return <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{L('Rules', 'القواعد')}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={r.allowStacking} disabled={!canEdit} onChange={(e) => setR({ ...r, allowStacking: e.target.checked })} />
          <span>{L('A student can get more than one discount on the same invoice', 'الطالب ممكن ياخد أكتر من خصم على نفس الفاتورة')}
            <span className="block text-xs text-muted-foreground">{L('Off: only the biggest discount applies. On: discounts marked “can be combined” add up.', 'مقفول: أكبر خصم بس هو اللي بيتطبّق. مفتوح: الخصومات اللي عليها «ينفع يتجمع» بتتجمع.')}</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={r.maxTotalPercent !== null} disabled={!canEdit} onChange={(e) => setR({ ...r, maxTotalPercent: e.target.checked ? 50 : null })} />
            {L('Maximum total discount', 'أقصى خصم إجمالي')}
          </label>
          {r.maxTotalPercent !== null && (
            <>
              <Input type="number" min={0} max={100} className="w-24" value={r.maxTotalPercent} disabled={!canEdit} onChange={(e) => setR({ ...r, maxTotalPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
              <span>{L('% of the price', '% من السعر')}</span>
            </>
          )}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {L('A discount typed on an invoice waits for a manager when it is above', 'الخصم اللي يتكتب بالإيد على الفاتورة يستنى موافقة المدير لو أكتر من')}
          <Input type="number" min={0} max={100} className="w-24" value={r.handMaxPercent ?? 10} disabled={!canEdit} onChange={(e) => setR({ ...r, handMaxPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} data-testid="hand-max" /> %
        </label>
        <div className="space-y-1 text-sm">
          <Label>{L('Sibling discount goes to', 'خصم الإخوات لمين')}</Label>
          <Select value={r.siblingAppliesTo} onValueChange={(v) => setR({ ...r, siblingAppliesTo: v as Rules['siblingAppliesTo'] })} disabled={!canEdit}>
            <SelectTrigger className="max-w-md"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="SECOND_AND_LATER">{L('Every brother/sister except the first registered', 'كل الإخوات ما عدا أول واحد اتسجّل')}</SelectItem>
              <SelectItem value="ALL">{L('All brothers and sisters', 'كل الإخوات')}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{L('Siblings = same parent phone, both in an active group now. Whether it is automatic is set on the sibling discount type.', 'الإخوات = نفس موبايل ولي الأمر، والاتنين في جروب شغال دلوقتي. هل الخصم بيتحط لوحده ولا لأ، ده بيتحدد في نوع خصم الإخوات.')}</p>
        </div>
        <div className="space-y-1 text-sm">
          <Label>{L('Early renewal discount', 'خصم التجديد بدري')}</Label>
          <Select value={r.earlyRenewalTypeId ?? 'none'} onValueChange={(v) => setR({ ...r, earlyRenewalTypeId: v === 'none' ? null : v })} disabled={!canEdit}>
            <SelectTrigger className="max-w-md"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{L('Off', 'مقفول')}</SelectItem>
              {(types ?? []).filter((t) => t.isActive).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {L('When a parent confirms “continuing next month” before the last session, the student gets this discount on next month’s invoice. Create the type in “Discount types” first (for example “Early renewal 5%”, duration “once”). Changing it later does not touch discounts already given.', 'لما ولي الأمر يأكد «مكمّلين الشهر الجاي» قبل آخر حصة، الطالب ياخد الخصم ده على فاتورة الشهر الجاي. اعمل النوع الأول من «أنواع الخصم» (مثلاً «تجديد بدري 5%»، المدة «مرة واحدة»). لو غيّرته بعدين، الخصومات اللي اتدّت قبل كده مش هتتغير.')}
          </p>
        </div>
        <div className="space-y-1 text-sm">
          <Label>{L('Birthday discount', 'خصم عيد الميلاد')}</Label>
          <Select value={r.birthdayTypeId ?? 'none'} onValueChange={(v) => setR({ ...r, birthdayTypeId: v === 'none' ? null : v })} disabled={!canEdit}>
            <SelectTrigger className="max-w-md"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{L('Off', 'مقفول')}</SelectItem>
              {(types ?? []).filter((t) => t.isActive).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {L('On a student’s birthday they get this discount on their next invoice (a gift). Create the type first (for example “Birthday gift 50 EGP”, duration “once”).', 'في عيد ميلاد الطالب ياخد الخصم ده على فاتورته الجاية (هدية). اعمل النوع الأول (مثلاً «هدية عيد ميلاد 50 ج.م»، المدة «مرة واحدة»).')}
          </p>
        </div>
        {canEdit && <Button onClick={() => save.mutate(r)} disabled={save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {L('Save rules', 'احفظ القواعد')}</Button>}
      </CardContent>
    </Card>
  )
}
