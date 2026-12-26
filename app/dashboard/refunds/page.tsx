'use client'

import { walletNote } from '@/components/wallet/WalletLedger'
import { cycleLabel } from '@/lib/i18n/labels'
import { askText } from '@/components/ui/confirm-dialog'

import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { useUrlTab } from '@/hooks/use-url-tab'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Check, Loader2, Plus, Save, Trash2, Undo2, X } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'

interface RefundRow {
  id: string
  refundNumber: string | null
  status: string
  amount: number
  suggestedAmount: number
  method: 'CASH' | 'WALLET'
  payoutMethod: string | null
  reason: string | null
  rejectedReason: string | null
  createdAt: string
  otherApproves?: boolean
  student: { id: string; firstName: string; lastName: string; registrationNumber: string } | null
  invoice: { id: string; challanNumber: string; month: string } | null
  requestedBy: string | null
  approvedBy: string | null
}
interface Rule { untilDaysBeforeFirst?: number | null; scopeType: string; scopeId: string | null; allowed: boolean; adminFeeType: 'FIXED' | 'PERCENT'; adminFeeValue: number; deductBasis: 'ATTENDED' | 'HELD'; note?: string | null }
interface Options { places?: { id: string; name: string }[]; partners?: { id: string; name: string }[];
  tracks: { id: string; name: string }[]
  courses: { id: string; name: string }[]
  levels: { id: string; name: string; subjectId: string }[]
  groups: { id: string; name: string; detail: string }[]
}

const STATUS_CLASS: Record<string, string> = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
}
const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
// final test wave 2 (12/12): the refund lines were English on the Arabic screen
const REFUND_STATUS: Record<string, [string, string]> = { PENDING: ['waiting', 'مستني موافقة'], APPROVED: ['approved', 'اتوافق'], REJECTED: ['rejected', 'اترفض'], CANCELLED: ['cancelled', 'اتلغى'] }

export default function RefundsPage() {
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
    read: !!p.refunds?.includes('read'),
    approve: !!p.refunds?.includes('approve'),
    rules: !!p.refunds?.includes('read') || !!p.finance_settings?.includes('read'),
    editRules: !!p.finance_settings?.includes('update'),
  }
  if (status === 'loading' || (status === 'authenticated' && !perms)) return null
  if (!can.read) return <AccessDenied />
  const tab = urlTab ?? (can.approve ? 'requests' : 'all')
  return (
    <PageFrame>
      <PageHeader
        icon={ICONS.refund}
        title={L('Refunds', 'الاسترداد')}
        help={L('To refund, open the invoice and press “Refund”. Approvals, history and the rules are here.', 'علشان ترجّع فلوس افتح الفاتورة واضغط «استرداد». الموافقات والسجل والقواعد هنا.')}
        more={[{ label: L('Invoices', 'الفواتير'), href: '/dashboard/fees' }, { label: L('Wallet', 'المحفظة'), href: '/dashboard/wallet' }]}
      />
      <ScreenNumbers screen="refunds" pick={(n) => n.key === 'RF_PENDING' && can.approve ? { active: tab === 'requests', onClick: () => setUrlTab('requests') } : n.key === 'RF_COUNT_MONTH' ? { active: tab === 'all', onClick: () => setUrlTab('all') } : undefined} />
      <AttentionLine screen="refunds" />
      <Tabs value={tab} onValueChange={setUrlTab}>
        <TabsList>
          {can.approve && <TabsTrigger value="requests">{L('Requests', 'الطلبات')}</TabsTrigger>}
          <TabsTrigger value="all">{L('All refunds', 'كل عمليات الاسترداد')}</TabsTrigger>
          {can.rules && <TabsTrigger value="rules">{L('Rules', 'القواعد')}</TabsTrigger>}
        </TabsList>
        {can.approve && <TabsContent value="requests"><RefundList status="PENDING" canApprove /></TabsContent>}
        <TabsContent value="all"><RefundList status="ALL" canApprove={false} /></TabsContent>
        {can.rules && <TabsContent value="rules"><Rules canEdit={can.editRules} /></TabsContent>}
      </Tabs>
    </PageFrame>
  )
}

function RefundList({ status, canApprove }: { status: string; canApprove: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['refunds', status],
    queryFn: () => fetchApi<RefundRow[]>(`/api/refunds${status === 'ALL' ? '' : `?status=${status}`}`),
  })
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'approve' | 'reject'; reason?: string; row?: RefundRow }) =>
      fetchApi(`/api/refunds/${id}`, { method: 'PATCH', body: JSON.stringify({ action, reason }) }),
    onSuccess: (_r, v) => {
      // fixes 15/11 (I/J): after credit to the wallet, offer to pay another invoice with it
      if (v.action === 'approve' && v.row?.method === 'WALLET' && v.row.student) {
        const sid = v.row.student.id
        notify.success(L('Refund approved — the money is in the wallet', 'الاسترداد اتوافق عليه — الفلوس في المحفظة'), { description: L('The family was told. You can pay another invoice with it now.', 'ولي الأمر اتبلّغ. تقدر تدفع بيه فاتورة تانية دلوقتي.'), action: { label: L('Pay an invoice', 'ادفع فاتورة'), onClick: () => { window.location.href = `/dashboard/students/${sid}?tab=money` } }, duration: 10000 })
      } else notify.success(v.action === 'approve' ? L('Refund approved', 'الاسترداد اتوافق عليه') : L('Refund rejected', 'الاسترداد اترفض'))
      qc.invalidateQueries()
    },
    onError: (err: Error) => notify.error(err.message || L('Could not save', 'ماتحفظش')),
  })
  return (
    <Card>
      <CardContent className="space-y-2 pt-6">
        {isLoading && <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>}
        {data?.length === 0 && <p className="text-sm text-muted-foreground">{L('Nothing here.', 'مفيش حاجة هنا.')}</p>}
        {data?.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
            <div className="min-w-0">
              <div className="font-medium">
                {money(r.amount)} · {r.method === 'WALLET' ? L('to wallet', 'للمحفظة') : `${L('money back', 'فلوس راجعة')} (${walletNote(r.payoutMethod ?? '')})`}
                <span className={`ml-2 rounded border px-1.5 py-0.5 text-xs ${STATUS_CLASS[r.status] ?? ''}`}>{REFUND_STATUS[r.status] ? L(...REFUND_STATUS[r.status]) : r.status}</span>
                {r.refundNumber && <span className="ml-2 text-xs text-muted-foreground">{r.refundNumber}</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {r.student ? `${r.student.firstName} ${r.student.lastName} (${r.student.registrationNumber})` : '—'}
                {r.invoice ? ` · ${L('invoice', 'فاتورة')} ${r.invoice.challanNumber} (${L(r.invoice.month, cycleLabel(r.invoice.month, 'ar'))})` : ''}
                {` · ${L('suggested', 'المقترح')} ${money(r.suggestedAmount)} · ${L('by', 'طلبه')} ${r.requestedBy ?? '—'}`}
                {r.approvedBy ? ` · ${r.status === 'REJECTED' ? L('rejected by', 'رفضه') : L('approved by', 'وافق عليه')} ${r.approvedBy}` : ''}
                {r.reason ? ` · ${r.reason}` : ''}{r.rejectedReason ? ` · ${r.rejectedReason}` : ''}
              </div>
            </div>
            <div className="flex gap-2">
              {r.status === 'APPROVED' && <Link href={`/refunds/${r.id}`} className="text-sm text-blue-600 hover:underline">{L('Receipt', 'الإيصال')}</Link>}
              {canApprove && r.status === 'PENDING' && (
                <>
                  {r.otherApproves ? <span className="self-center text-xs font-medium text-amber-700">{L('You asked for it: another person approves', 'إنت اللي طلبته: حد تاني يوافق')}</span> : <Button size="sm" onClick={() => act.mutate({ id: r.id, action: 'approve', row: r })} disabled={act.isPending}><Check className="mr-1 h-4 w-4" /> {L('Approve', 'موافقة')}</Button>}
                  <Button size="sm" variant="outline" onClick={async () => { const reason = await askText(L('Reject this refund? The reason (optional):', 'ترفض الاسترداد ده؟ السبب (اختياري):'), { yes: L('Reject', 'ارفض'), danger: true }); if (reason !== null) act.mutate({ id: r.id, action: 'reject', reason: reason || undefined }) }} disabled={act.isPending}><X className="mr-1 h-4 w-4" /> {L('Reject', 'رفض')}</Button>
                </>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function Rules({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['refund-rules'], queryFn: () => fetchApi<Rule[]>('/api/refunds/rules') })
  const { data: options } = useQuery({ queryKey: ['discount-options'], queryFn: () => fetchApi<Options>('/api/discounts/options') })
  const [rules, setRules] = useState<Rule[] | null>(null)
  useEffect(() => { if (data) setRules(data) }, [data])
  const save = useMutation({
    mutationFn: (rs: Rule[]) => fetchApi<Rule[]>('/api/refunds/rules', { method: 'PUT', body: JSON.stringify({ rules: rs }) }),
    onSuccess: (rs) => { notify.success(L('Refund rules saved', 'قواعد الاسترداد اتحفظت')); setRules(rs); qc.invalidateQueries({ queryKey: ['refund-rules'] }) },
    onError: (err: Error) => notify.error(err.message || L('Could not save', 'ماتحفظش')),
  })
  const listFor = useMemo(() => (scope: string) => {
    if (scope === 'TRACK') return options?.tracks ?? []
    if (scope === 'COURSE') return options?.courses ?? []
    if (scope === 'LEVEL') return (options?.levels ?? []).map((l) => ({ id: l.id, name: `${options?.courses.find((c) => c.id === l.subjectId)?.name ?? ''} — ${l.name}` }))
    if (scope === 'GROUP') return options?.groups ?? []
    if (scope === 'CAMPUS') return options?.places ?? []
    if (scope === 'PARTNER') return options?.partners ?? []
    if (scope === 'MODE') return [{ id: 'ONLINE', name: L('Online', 'أونلاين') }, { id: 'BRANCH', name: L('In a branch', 'في الفرع') }]
    return []
  }, [options])
  if (!rules) return <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>
  const set = (i: number, patch: Partial<Rule>) => setRules(rules.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{L('Refund rules', 'قواعد الاسترداد')}</CardTitle>
        <CardDescription>
          {L('The most specific rule wins (group › level › course › track › teaching way › place › partner › everywhere). With no rule, refunds are allowed with no admin fee and attended sessions are deducted.', 'القاعدة الأدق هي اللي بتمشي (جروب › مستوى › كورس › تراك › طريقة التعليم › مكان › شريك › الكل). من غير قاعدة، الاسترداد مسموح من غير مصاريف إدارية والحصص اللي حضرها بتتخصم.')}
          {' '}{L('Platform fees follow only their own line («Platform fees»); with no such line they can always be given back.', 'رسوم المنصة ليها سطرها لوحدها («رسوم المنصة»)، ومن غيره بتترجع عادي حتى لو الاسترداد ممنوع.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rules.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-6">
            <Select value={r.scopeType} onValueChange={(v) => set(i, { scopeType: v, scopeId: null })} disabled={!canEdit}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {['ALL', 'TRACK', 'COURSE', 'LEVEL', 'GROUP', 'ONE_TO_ONE', 'RECORDED', 'MODE', 'CAMPUS', 'PARTNER', 'PLATFORM', 'EVENT'].map((s) => <SelectItem key={s} value={s}>{({ EVENT: L('Events', 'الفعاليات'), PLATFORM: L('Platform fees', 'رسوم المنصة'), ALL: L('Everywhere', 'كل حاجة'), TRACK: L('Track', 'مسار'), COURSE: L('Course', 'كورس'), LEVEL: L('Level', 'مستوى'), GROUP: L('Group', 'جروب'), ONE_TO_ONE: 'One-to-One', RECORDED: L('Recorded courses', 'الكورسات المسجلة'), MODE: L('Online / branch', 'أونلاين / فرع'), CAMPUS: L('Place', 'مكان'), PARTNER: L('Partner', 'شريك') } as Record<string, string>)[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            {r.scopeType !== 'ALL' && r.scopeType !== 'ONE_TO_ONE' && r.scopeType !== 'RECORDED' && r.scopeType !== 'PLATFORM' && r.scopeType !== 'EVENT' ? (
              <Select value={r.scopeId ?? undefined} onValueChange={(v) => set(i, { scopeId: v })} disabled={!canEdit}>
                <SelectTrigger className="sm:col-span-2"><SelectValue placeholder={L('Which one', 'أنهي واحد')} /></SelectTrigger>
                <SelectContent>{listFor(r.scopeType).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
              </Select>
            ) : <div className="sm:col-span-2" />}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.allowed} disabled={!canEdit} onChange={(e) => set(i, { allowed: e.target.checked })} /> {L('Refunds allowed', 'الاسترداد مسموح')}</label>
            <label className="flex items-center gap-1 text-xs sm:col-span-3">{L('Only until this many days before the first session (empty = no limit; closed after it starts)', 'لحد قبل أول حصة بكام يوم (فاضي = من غير حد؛ بيتقفل بعد ما يبدأ)')}
              <Input type="number" min={0} className="w-20" value={r.untilDaysBeforeFirst ?? ''} disabled={!canEdit || !r.allowed} onChange={(e) => set(i, { untilDaysBeforeFirst: e.target.value === '' ? null : Number(e.target.value) })} /></label>
            <div className="flex items-center gap-1 sm:col-span-2">
              <span className="text-xs">{L('Fee', 'المصاريف')}</span>
              <Input type="number" min={0} className="w-24" value={r.adminFeeValue} disabled={!canEdit || !r.allowed} onChange={(e) => set(i, { adminFeeValue: Number(e.target.value) || 0 })} />
              <Select value={r.adminFeeType} onValueChange={(v) => set(i, { adminFeeType: v as Rule['adminFeeType'] })} disabled={!canEdit || !r.allowed}>
                <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="FIXED">{L('EGP', 'ج.م')}</SelectItem><SelectItem value="PERCENT">%</SelectItem></SelectContent>
              </Select>
            </div>
            <Select value={r.deductBasis} onValueChange={(v) => set(i, { deductBasis: v as Rule['deductBasis'] })} disabled={!canEdit || !r.allowed}>
              <SelectTrigger className="sm:col-span-3"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ATTENDED">{L('Deduct the sessions the student attended', 'اخصم الحصص اللي الطالب حضرها')}</SelectItem>
                <SelectItem value="HELD">{L('Deduct every session the group held', 'اخصم كل الحصص اللي الجروب عملها')}</SelectItem>
              </SelectContent>
            </Select>
            {canEdit && <Button size="icon" variant="ghost" onClick={() => setRules(rules.filter((_, k) => k !== i))} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
          </div>
        ))}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setRules([...rules, { scopeType: rules.some((r) => r.scopeType === 'ALL') ? 'TRACK' : 'ALL', scopeId: null, allowed: true, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' }])}>
              <Plus className="mr-1 h-4 w-4" /> {L('Add rule', 'ضيف قاعدة')}
            </Button>
            <Button onClick={() => save.mutate(rules)} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} {L('Save rules', 'احفظ القواعد')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
