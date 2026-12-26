'use client'

import { ReceiptRepeat } from '@/components/fees/ReceiptRepeat'
import { FINANCE_WORKSPACE_ROLES } from '@/lib/navigation/collection'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { pageRole } from '@/components/layout/PageSeed'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { FamilyFeeBox } from '@/components/lessons/FamilyFeePay'
import { ParentWalletCard } from '@/components/portal/ParentWalletCard'
import { StudentInvoicesHiddenNote } from '@/components/portal/StudentPortalWalletCard'
import { cycleLabel } from '@/lib/i18n/labels'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import { useSession } from 'next-auth/react'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Plus, Search, DollarSign, ChevronLeft, ChevronRight, X, CreditCard, FileText, UploadCloud, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter
} from '@/components/ui/dialog'
import { Card, CardContent } from '@/components/ui/card'
import { AccessDenied } from '@/components/AccessDenied'
import { motion, AnimatePresence } from 'framer-motion'
import { fadeUp, staggerContainer } from '@/lib/animations'
import { DataList } from '@/components/ui/data-list'
import { EmptyState } from '@/components/shared/empty-state'
import { PaymentProofUploadModal } from '@/components/fees/PaymentProofUploadModal'
import { PayInvoiceSheet } from '@/components/portal/PayInvoiceSheet'
import { getCanonicalStudentClassSection, type EnrollmentRecord } from '@/lib/academic/record-formatters'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { useAfterPayment } from '@/lib/fees/use-after-payment'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'

interface FeeInvoice {
  id: string
  challanNumber: string
  month: string
  academicYear: string
  totalAmount: string | number
  paidAmount: string | number
  status: string
  proofStatus: string | null
  dueDate: string
  student: {
    id: string
    firstName: string
    lastName: string
    registrationNumber: string
    section?: string | null
    class?: { name?: string | null } | null
    enrollments?: EnrollmentRecord[]
  }
}

const STATUS_STYLES: Record<string, string> = {
  PAID: 'bg-green-100 text-green-700 border-green-200',
  PARTIALLY_PAID: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  ISSUED: 'bg-blue-100 text-blue-700 border-blue-200',
  OVERDUE: 'bg-red-100 text-red-700 border-red-200',
  CANCELLED: 'bg-gray-100 text-gray-500 border-gray-200',
  DRAFT: 'bg-gray-100 text-gray-600 border-gray-200',
}

interface CollectPaymentModalProps {
  invoice: FeeInvoice | null
  onClose: () => void
}

function CollectPaymentModal({ invoice, onClose }: CollectPaymentModalProps) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Cash')
  const [transactionId, setTransactionId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [loading, setLoading] = useState(false)
  const afterPayment = useAfterPayment()
  const remaining = invoice ? Number(invoice.totalAmount) - Number(invoice.paidAmount) : 0
  // S2537: most families pay all that is left → the amount is ready (one tap less); a part payment is typed over it
  useEffect(() => { setAmount(invoice && remaining > 0 ? String(remaining) : ''); setTransactionId(''); setRemarks('') }, [invoice?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!invoice) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const payAmount = parseFloat(amount)
    if (!payAmount || payAmount <= 0) {
      notify.error(L('Enter a valid payment amount', 'اكتب مبلغ صحيح'))
      return
    }
    if (payAmount > remaining) {
      notify.error(L(`Amount exceeds remaining balance of EGP ${remaining.toLocaleString('en-US')}`, `المبلغ أكبر من الباقي (${remaining.toLocaleString('en-US')} ج.م)`))
      return
    }

    setLoading(true)
    try {
      const res = await fetchApi<{ id: string; receiptNumber?: string }>(`/api/fees/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: payAmount,
          paymentMethod: method,
          transactionId: transactionId || undefined,
          remarks: remarks || undefined,
        }),
      })
      notify.success(L('Payment recorded successfully', 'الدفع اتسجل'))
      queryClient.invalidateQueries({ queryKey: ['fees'] })
      onClose()
      afterPayment(res?.id, res?.receiptNumber) // open / print the receipt (Settings > Payments)
    } catch (err: any) {
      notify.error(err.message || L('Failed to record payment', 'الدفع ماتسجلش')) // no «not recorded» title: after a cut nobody knows yet
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={!!invoice} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-green-600" />
            {L('Collect Payment', 'تحصيل')}
          </DialogTitle>
          <DialogDescription>
            {L('Challan:', 'الفاتورة:')} <span className="font-mono font-medium">{invoice.challanNumber}</span>
            <br />
            {L('Student:', 'الطالب:')} <span className="font-medium">{invoice.student.firstName} {invoice.student.lastName}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 py-2">
          <Card className="bg-blue-50 border-blue-200">
            <CardContent className="p-3">
              <p className="text-xs text-blue-600 font-medium">{L('Total Due', 'المطلوب')}</p>
              <p className="text-lg font-bold text-blue-800">{Number(invoice.totalAmount).toLocaleString('en-US')} {L('EGP', 'ج.م')}</p>
            </CardContent>
          </Card>
          <Card className="bg-green-50 border-green-200">
            <CardContent className="p-3">
              <p className="text-xs text-green-600 font-medium">{L('Remaining', 'الباقي')}</p>
              <p className="text-lg font-bold text-green-800">{remaining.toLocaleString('en-US')} {L('EGP', 'ج.م')}</p>
            </CardContent>
          </Card>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{L('Payment Amount (EGP)', 'المبلغ (ج.م)')}</Label>
            <Input
              type="number"
              placeholder={L(`Max: ${remaining}`, `أقصى مبلغ: ${remaining}`)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              min={1}
              max={remaining}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>{L('Payment Method', 'طريقة الدفع')}</Label>
            <PaymentMethodSelect value={method} onValueChange={setMethod} />
          </div>
          {method !== 'Cash' && (
            <div className="space-y-1.5">
              <Label>{L('Transaction / Reference ID', 'رقم العملية')}</Label>
              <Input
                placeholder={L('Bank transaction reference', 'رقم العملية البنكية')}
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
              />
              <ReceiptRepeat typed={transactionId} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>{L('Remarks (optional)', 'ملاحظات (اختياري)')}</Label>
            <Input
              placeholder={L('Any notes...', 'أي ملاحظات…')}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)} maxLength={500}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
              {L('Cancel', 'إلغاء')}
            </Button>
            <Button type="submit" disabled={loading} className="bg-green-600 hover:bg-green-700 text-white">
              {loading ? L('Recording...', 'بيتسجل…') : L('Record payment (top up & pay)', 'سجّل الدفع')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const STATUS_AR: Record<string, string> = { ISSUED: 'صادرة', PARTIALLY_PAID: 'مدفوعة جزئيًا', PAID: 'مدفوعة', OVERDUE: 'متأخرة', CANCELLED: 'ملغية' }

type FeeLike = { status: string; totalAmount: unknown; paidAmount: unknown; dueDate: string | Date }
/** a cancelled invoice owes nothing */
const feeBalance = (fee: FeeLike) => fee.status === 'CANCELLED' ? 0 : Number(fee.totalAmount) - Number(fee.paidAmount)
const feeOpen = (fee: FeeLike) => fee.status !== 'PAID' && fee.status !== 'CANCELLED'
const feeOverdue = (fee: FeeLike) => new Date(fee.dueDate) < new Date() && feeOpen(fee)

export default function FeesManagementPage() {
  const { data: session, status } = useSession()
  useI18n() // re-render on a language switch
  const role = (session?.user?.role as string) || pageRole() || '' // S331: role sent with the page
  const isFamily = role === 'PARENT' || role === 'GUARDIAN'
  const workspace = FINANCE_WORKSPACE_ROLES.includes(role) // S2532: the collection page refuses the others
  // final test wave 2 (12/12): the menu, «Record a payment» on the collection page and the home quick button send a
  // secretary / branch manager here with fees:read, but the page only let three roles in → «no access». Staff with the
  // permission get the staff view (the API already limits the invoices to their places).
  const { can: canPerm, ready: permsReady } = useMyPermissions()
  const staffByPerm = !isFamily && role !== 'STUDENT' && role !== 'TEACHER' && canPerm('fees', 'read')
  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(role) || staffByPerm
  const ALLOWED_ROLES = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'STUDENT', 'PARENT', 'GUARDIAN']
  const canViewFees = ALLOWED_ROLES.includes(role) || staffByPerm

  const searchParams = useSearchParams()
  const filterStudentId = searchParams.get('studentId') ?? ''

  // S110: the filters live in the link (search, status, proofs waiting)
  const [ff, setFf, resetFf] = useUrlFilters({ q: '', status: '', proof: '' })
  const search = ff.q, statusFilter = ff.status, proofStatusFilter = ff.proof
  const setSearch = (q: string) => setFf({ q })
  const [page, setPage] = useState(1)
  const setF = (patch: Partial<typeof ff>) => { setFf(patch); setPage(1) }
  const [collectInvoice, setCollectInvoice] = useState<FeeInvoice | null>(null)
  const [uploadInvoice, setUploadInvoice] = useState<FeeInvoice | null>(null)
  const limit = 20

  // S661 (owner 9/12): the «invoice due soon» reminder opens the pay sheet of that invoice (/dashboard/fees?pay=<id>)
  const payParam = searchParams.get('pay') ?? ''
  useEffect(() => {
    if (!payParam || !isFamily) return
    fetchApi<FeeInvoice & { studentId?: string }>(`/api/fees/${encodeURIComponent(payParam)}`)
      .then((raw) => {
        const inv = ((raw as { data?: FeeInvoice }).data ?? raw) as FeeInvoice & { studentId?: string }
        if (!inv?.id || ['PAID', 'CANCELLED'].includes(inv.status)) return
        setUploadInvoice({ ...inv, student: inv.student ?? ({ id: inv.studentId } as FeeInvoice['student']) })
      })
      .catch(() => {})
  }, [payParam, isFamily])

  useEffect(() => {
    if (!canViewFees || !filterStudentId) return
    fetchApi<{ firstName: string; lastName: string; registrationNumber: string }>(
      `/api/students/${filterStudentId}`
    )
      .then((raw) => {
        const s = (raw as { data?: { firstName: string; lastName: string; registrationNumber: string } }).data ?? raw
        if (s?.registrationNumber) setSearch(s.registrationNumber)
      })
      .catch(() => {})
  }, [canViewFees, filterStudentId])

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('limit', String(limit))
  if (statusFilter) params.set('status', statusFilter)
  if (proofStatusFilter) params.set('proofStatus', proofStatusFilter)
  if (filterStudentId) params.set('studentId', filterStudentId)
  // final test 18/11: searched on the server (all invoices), not only the 20 shown on this page
  const searchTerm = useDebouncedValue(search.trim())
  if (searchTerm) params.set('search', searchTerm)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['fees', page, statusFilter, proofStatusFilter, filterStudentId, searchTerm],
    queryFn: () => fetchPaginatedApi<FeeInvoice>(`/api/fees?${params.toString()}`),
    staleTime: 30_000,
    enabled: canViewFees,
  })

  useEffect(() => { setPage(1) }, [searchTerm])

  // S2535: «take the payment now» after a desk registration opens the pay sheet of that child's open invoice
  const collectNow = searchParams.get('collect') === '1' && !!filterStudentId && !isFamily
  const collectDone = useRef(false)
  useEffect(() => {
    if (!collectNow || collectDone.current || !data?.data?.length) return
    const open = data.data.filter((f) => f.student?.id === filterStudentId && feeOpen(f))
    collectDone.current = true
    if (open.length === 1) setCollectInvoice(open[0])
  }, [collectNow, data, filterStudentId])

  const invoices = data?.data ?? []
  const pagination = data?.pagination

  const filtered = invoices

  // Route guard: teachers have no fee management workflow
  if (status === 'loading' || (!ALLOWED_ROLES.includes(role) && !permsReady)) return <ScreenSkeleton />
  if (!canViewFees) {
    return (
      <AccessDenied
        title={L('Invoices', 'الفواتير')}
        message={L('You do not have access to invoices.', 'مالكش صلاحية على الفواتير.')}
      />
    )
  }

  return (
    <motion.div 
      initial="initial"
      animate="animate"
      variants={staggerContainer}
      className="space-y-6 max-w-7xl mx-auto pb-24 md:pb-0"
    >
      {/* Collect payment modal */}
      <CollectPaymentModal invoice={collectInvoice} onClose={() => setCollectInvoice(null)} />
      
      {/* Upload proof modal (Students/Guardians) */}
      {/* S663 (owner 9/12): a parent pays through the wallet (one way); students keep the old receipt upload */}
      <PayInvoiceSheet open={!!uploadInvoice && isFamily} onOpenChange={(o) => { if (!o) setUploadInvoice(null) }}
        invoice={uploadInvoice ? { id: uploadInvoice.id, challanNumber: uploadInvoice.challanNumber, totalAmount: uploadInvoice.totalAmount, paidAmount: uploadInvoice.paidAmount, studentId: uploadInvoice.student.id } : null} />
      <PaymentProofUploadModal
        open={!!uploadInvoice && !isFamily}
        onOpenChange={(open) => { if (!open) setUploadInvoice(null) }}
        invoice={uploadInvoice}
        uploadEndpoint={uploadInvoice ? `/api/fees/${uploadInvoice.id}/proof` : ''}
        successMessage={L('Payment proof submitted!', 'إيصال الدفع اتبعت!')}
        successQueryKeys={[['fees']]}
      />

      {/* phase 2 (28/11): «الفلوس» for parents = the wallet first, then the invoices */}
      {isFamily && <FamilyFeeBox />}
      {isFamily && <div id="wallets"><ParentWalletCard /></div>}
      {role === 'STUDENT' && <StudentInvoicesHiddenNote />}
      {/* screens batch 3 (owner 4/12): staff get the one frame — header, key numbers, «waiting for you» line */}
      {isAdmin ? (
        <>
          <PageHeader
            icon={ICONS.invoice}
            title={L('Invoices', 'الفواتير')}
            help={pagination ? `${pagination.total.toLocaleString('en-US')} ${L('invoices in this list', 'فاتورة في القايمة دي')}` : L('Every invoice of your branches', 'كل فواتير فروعك')}
            primary={{ label: L('Generate invoice', 'عمل فاتورة'), href: '/dashboard/fees/generate', icon: Plus }}
            more={workspace ? [{ label: L('Fee collection', 'التحصيل'), href: '/dashboard/accountant/fees', icon: CreditCard }] : []}
          />
          <ScreenNumbers
            screen="invoices"
            pick={(n) => n.key === 'UNPAID' ? { active: statusFilter === 'ISSUED', onClick: () => setF({ status: statusFilter === 'ISSUED' ? '' : 'ISSUED' }) }
              : n.key === 'PARTIAL_INV' ? { active: statusFilter === 'PARTIALLY_PAID', onClick: () => setF({ status: statusFilter === 'PARTIALLY_PAID' ? '' : 'PARTIALLY_PAID' }) }
              : n.key === 'PROOFS' ? { active: proofStatusFilter === 'PENDING', onClick: () => setF({ proof: proofStatusFilter === 'PENDING' ? '' : 'PENDING' }) }
              : n.key === 'OVERDUE_INV' ? (workspace ? { href: '/dashboard/accountant/fees?tab=defaulters' } : { active: statusFilter === 'OVERDUE', onClick: () => setF({ status: statusFilter === 'OVERDUE' ? '' : 'OVERDUE' }) })
              : undefined}
          />
          <AttentionLine screen="invoices" />
          <div className="print:hidden"><DataExchangeButtons dataset="invoices" /></div>
          {filterStudentId && (
            <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5 w-fit">
              {L('Showing invoices for one student —', 'فواتير طالب واحد —')}{' '}
              <Link href={`/dashboard/students/${filterStudentId}`} className="underline font-medium">{L('view profile', 'افتح ملفه')}</Link>
            </p>
          )}
        </>
      ) : (
      <motion.div variants={fadeUp(0.1)} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl shadow-soft-lg border border-slate-200/60">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <div className="p-2 bg-green-100 rounded-lg text-green-600">
              <DollarSign className="w-6 h-6" />
            </div>
            {isAdmin ? L('Invoices', 'الفواتير') : L('My invoices', 'فواتيري')}
          </h1>
          <div className="mt-2 print:hidden"><DataExchangeButtons dataset="invoices" /></div>
          <p className="text-sm text-slate-500 mt-1 font-medium ml-11">
            {pagination ? `${pagination.total.toLocaleString('en-US')} ${pagination.total >= 3 && pagination.total <= 10 ? L('invoices', 'فواتير') : L('invoices', 'فاتورة')}` : L('Loading…', 'بيحمّل…')}
          </p>
          {filterStudentId && (
            <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5 mt-2 ml-11 w-fit">
              {L('Showing invoices for one student —', 'فواتير طالب واحد —')}{' '}
              {isAdmin ? (
                <Link href={`/dashboard/students/${filterStudentId}`} className="underline font-medium">
                  {L('view profile', 'افتح ملفه')}
                </Link>
              ) : (
                <Link href="/dashboard/fees" className="underline font-medium">{L('show all', 'اعرض الكل')}</Link>
              )}
            </p>
          )}
        </div>
        {isAdmin && (
          <Link href="/dashboard/fees/generate">
            <Button className="gap-2 bg-green-600 hover:bg-green-700 transition-colors shadow-md hover:shadow-lg">
              <Plus className="w-4 h-4" />
              {L('Generate invoice', 'عمل فاتورة')}
            </Button>
          </Link>
        )}
      </motion.div>
      )}

      <motion.div variants={fadeUp(0.2)} className="bg-white rounded-2xl border border-slate-200/60 shadow-soft-md overflow-hidden flex flex-col">
        {/* Search + filter bar */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/50">
          <FilterBar
            search={{ value: search, onChange: setSearch, placeholder: L('Invoice no., student name or reg. no.', 'رقم الفاتورة أو اسم الطالب أو رقم التسجيل') }}
            quick={[
              { key: 'overdue', tone: 'red', active: statusFilter === 'OVERDUE', onClick: () => setF({ status: statusFilter === 'OVERDUE' ? '' : 'OVERDUE' }), label: L('Overdue', 'متأخرة') },
              { key: 'unpaid', active: statusFilter === 'ISSUED', onClick: () => setF({ status: statusFilter === 'ISSUED' ? '' : 'ISSUED' }), label: L('Not paid', 'مادفعتش') },
              { key: 'partial', active: statusFilter === 'PARTIALLY_PAID', onClick: () => setF({ status: statusFilter === 'PARTIALLY_PAID' ? '' : 'PARTIALLY_PAID' }), label: L('Paid part', 'مدفوع جزء') },
              ...(isAdmin ? [{ key: 'proofs', tone: 'amber' as const, active: proofStatusFilter === 'PENDING', onClick: () => setF({ proof: proofStatusFilter === 'PENDING' ? '' : 'PENDING' }), label: L('Pending proofs', 'إيصالات مستنية') }] : []),
            ]}
            fields={[
              { key: 'status', label: L('Status', 'الحالة'), value: statusFilter, onChange: (status) => setF({ status }), options: ['ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED'].map((x) => ({ value: x, label: L(x.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), STATUS_AR[x]) })) },
            ]}
            active={[statusFilter, proofStatusFilter].filter(Boolean).length}
            onReset={() => { resetFf(); setPage(1) }}
          />
        </div>

        {/* S322: a card per invoice on a phone (final test 14/11 L02: amount + pay button in view), short table + side
            panel on a tablet, full table on a computer */}
        <div className="p-3 md:p-0">
        <DataList
          testId="invoices-list"
          loading={isLoading}
          rows={filtered}
          rowKey={(fee) => fee.id}
          empty={<ListEmpty failed={isError} onRetry={() => { void refetch() }} icon={ICONS.invoice} title={L('No invoices yet', 'لسه مفيش فواتير')} filtered={Object.values(ff).some(Boolean)} onClear={() => { resetFf(); setPage(1) }}
            hint={L('Invoices are made by themselves when a student joins a group. You can also make one by hand.', 'الفواتير بتتعمل لوحدها لما الطالب يدخل جروب، وتقدر تعمل واحدة بإيدك.')}
            action={{ label: L('Generate invoice', 'عمل فاتورة'), href: '/dashboard/fees/generate', icon: Plus }} />}
          columns={[
            { key: 'no', header: L('Invoice no.', 'رقم الفاتورة'), className: 'font-mono text-xs text-slate-600', cell: (fee) => fee.challanNumber },
            { key: 'student', compact: true, header: L('Student', 'الطالب'), cell: (fee) => (
              <Link href={`/dashboard/students/${fee.student.id}`} className="hover:underline">
                <p className="font-medium text-sm text-gray-900">{fee.student.firstName} {fee.student.lastName}</p>
                {/* one line inside the tablet table (the whole line is in the side panel) */}
                <p className="text-xs text-gray-400 [[data-view=compact]_&]:max-w-[12rem] [[data-view=compact]_&]:truncate">{fee.student.registrationNumber} · {getCanonicalStudentClassSection({ ...fee.student, activeEnrollments: fee.student.enrollments })}</p>
              </Link>
            ) },
            { key: 'month', header: L('Month', 'الشهر'), className: 'text-sm', cell: (fee) => L(fee.month, cycleLabel(fee.month, 'ar')) },
            { key: 'total', header: L('Total', 'الإجمالي'), className: 'text-sm font-medium', cell: (fee) => egp(Number(fee.totalAmount)) },
            { key: 'paid', header: L('Paid', 'المدفوع'), className: 'text-sm text-green-700', cell: (fee) => egp(Number(fee.paidAmount)) },
            { key: 'balance', compact: true, header: L('Balance', 'الباقي'), cell: (fee) => {
              const balance = feeBalance(fee)
              return <span className={`text-sm font-medium ${balance > 0 ? 'text-red-600' : 'text-gray-400'}`}>{balance > 0 ? egp(balance) : '—'}</span>
            } },
            { key: 'due', compact: true, header: L('Due date', 'ميعاد الدفع'), cell: (fee) => (
              <span className={`text-xs ${feeOverdue(fee) ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
                {new Date(fee.dueDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}
                {feeOverdue(fee) && ' ⚠'}
              </span>
            ) },
            { key: 'status', compact: true, header: L('Status', 'الحالة'), cell: (fee) => (
              <>
                <span className={`inline-flex text-xs px-2 py-0.5 rounded-full font-medium border ${STATUS_STYLES[fee.status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {L(fee.status.replace('_', ' '), STATUS_AR[fee.status] ?? fee.status)}
                </span>
                {fee.proofStatus === 'PENDING' && (
                  <span className="ms-1 inline-flex text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 font-bold whitespace-nowrap">
                    {L('PROOF PENDING', 'الإيصال بيتراجع')}
                  </span>
                )}
              </>
            ) },
            { key: 'actions', hideInPanel: true, align: 'end', header: L('Actions', 'إجراءات'), cell: (fee) => (
              <div className="flex items-center justify-end gap-2">
                {isAdmin && feeOpen(fee) && (
                  <Button variant="outline" size="sm" className="gap-1.5 border-green-300 text-green-700 hover:bg-green-50 h-7 text-xs" onClick={() => setCollectInvoice(fee)}>
                    <DollarSign className="w-3 h-3" /> {L('Collect', 'تحصيل')}
                  </Button>
                )}
                {!isAdmin && feeOpen(fee) && fee.proofStatus !== 'PENDING' && (
                  <Button variant="outline" size="sm" className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 h-7 text-xs font-bold" onClick={() => setUploadInvoice(fee)}>
                    <UploadCloud className="w-3 h-3" /> {L('Pay', 'ادفع')}
                  </Button>
                )}
                {!isAdmin && fee.proofStatus === 'PENDING' && (
                  <Button variant="outline" size="sm" disabled className="gap-1.5 border-amber-300 text-amber-600 bg-amber-50 h-7 text-[10px] font-bold">
                    <Loader2 className="w-3 h-3 animate-spin" /> {L('Pending', 'مستني')}
                  </Button>
                )}
                <Link href={`/dashboard/fees/${fee.id}`}>
                  <Button variant="ghost" size="sm" className="h-7 text-xs text-gray-500">{L('View', 'عرض')}</Button>
                </Link>
              </div>
            ) },
          ]}
          panelTitle={(fee) => `${fee.student.firstName} ${fee.student.lastName} · ${fee.challanNumber}`}
          panelActions={(fee) => (
            <>
              {isAdmin && feeOpen(fee) && (
                <Button className="h-11 flex-1 gap-2 bg-green-600 text-white hover:bg-green-700" onClick={() => setCollectInvoice(fee)}><DollarSign className="h-4 w-4" /> {L('Collect', 'تحصيل')}</Button>
              )}
              {!isAdmin && feeOpen(fee) && fee.proofStatus !== 'PENDING' && (
                <Button className="h-11 flex-1 gap-2" onClick={() => setUploadInvoice(fee)}><UploadCloud className="h-4 w-4" /> {L('Pay', 'ادفع')}</Button>
              )}
              <Link href={`/dashboard/fees/${fee.id}`} className="flex-1"><Button variant="outline" className="h-11 w-full">{L('Open the invoice', 'افتح الفاتورة')}</Button></Link>
            </>
          )}
          card={(fee) => {
            const total = Number(fee.totalAmount)
            const paid = Number(fee.paidAmount)
            const balance = feeBalance(fee)
            const isOverdue = feeOverdue(fee)
            const canPay = !isAdmin && feeOpen(fee) && fee.proofStatus !== 'PENDING'
            return (
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{fee.student.firstName} {fee.student.lastName}</p>
                      <p className="truncate text-xs text-slate-500">{L(fee.month, cycleLabel(fee.month, 'ar'))}</p>
                    </div>
                    <span className={`inline-flex shrink-0 text-xs px-2 py-0.5 rounded-full font-medium border ${STATUS_STYLES[fee.status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {L(fee.status.replace('_', ' '), STATUS_AR[fee.status] ?? fee.status)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 p-2"><p className="text-[11px] text-slate-500">{L('Total', 'الإجمالي')}</p><p className="text-sm font-semibold">{total.toLocaleString('en-US')}</p></div>
                    <div className="rounded-lg bg-emerald-50 p-2"><p className="text-[11px] text-emerald-700">{L('Paid', 'المدفوع')}</p><p className="text-sm font-semibold text-emerald-700">{paid.toLocaleString('en-US')}</p></div>
                    <div className={`rounded-lg p-2 ${balance > 0 ? 'bg-red-50' : 'bg-slate-50'}`}><p className={`text-[11px] ${balance > 0 ? 'text-red-600' : 'text-slate-500'}`}>{L('Left', 'الباقي')}</p><p className={`text-sm font-semibold ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>{balance > 0 ? balance.toLocaleString('en-US') : '—'}</p></div>
                  </div>
                  <p className={`mt-2 text-xs ${isOverdue ? 'font-medium text-red-600' : 'text-slate-500'}`}>
                    {balance > 0
                      ? <>{L('Pay by', 'ادفع قبل')} {new Date(fee.dueDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })}{isOverdue && ' ⚠'} · </>
                      : null /* night 10/12: a paid invoice said «pay by …» */}
                    {L('EGP', 'ج.م')}
                  </p>
                  <div className="mt-3 flex gap-2">
                    {canPay && (
                      <Button className="h-10 flex-1 gap-2 text-sm font-bold" onClick={() => setUploadInvoice(fee)}>
                        <UploadCloud className="h-4 w-4" /> {L('Pay', 'ادفع')}
                      </Button>
                    )}
                    {!isAdmin && fee.proofStatus === 'PENDING' && (
                      <Button variant="outline" disabled className="h-10 flex-1 gap-2 border-amber-300 bg-amber-50 text-amber-700"><Loader2 className="h-4 w-4 animate-spin" /> {L('Receipt being checked', 'الإيصال بيتراجع')}</Button>
                    )}
                    {isAdmin && feeOpen(fee) && (
                      <Button variant="outline" className="h-10 flex-1 gap-2 border-green-300 text-green-700" onClick={() => setCollectInvoice(fee)}><DollarSign className="h-4 w-4" /> {L('Collect', 'تحصيل')}</Button>
                    )}
                    <Link href={`/dashboard/fees/${fee.id}`} className={canPay || isAdmin ? '' : 'flex-1'}>
                      <Button variant="outline" className="h-10 w-full">{L('View', 'عرض')}</Button>
                    </Link>
                  </div>
                </div>
            )
          }}
        />
        </div>

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50">
            <p className="text-sm text-slate-500 font-medium">
              {((page - 1) * limit) + 1}–{Math.min(page * limit, pagination.total)} {L('of', 'من')} {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <Button aria-label={L('Previous', 'اللي قبله')} variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="h-8 w-8 p-0 border-slate-200">
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </Button>
              <span className="text-sm font-semibold px-2">{page} / {pagination.totalPages}</span>
              <Button aria-label={L('Next', 'اللي بعده')} variant="outline" size="sm" onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))} disabled={page >= pagination.totalPages} className="h-8 w-8 p-0 border-slate-200">
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
