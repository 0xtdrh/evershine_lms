'use client'

import { waitsForManager } from '@/components/discounts/waits'
import { ReceiptRepeat } from '@/components/fees/ReceiptRepeat'
import { ICONS } from '@/lib/ui/icons'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { FoldSection } from '@/components/ui/fold-section'
import { FilterBar } from '@/components/ui/filter-bar'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useState, useMemo, useCallback, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { DoubleReceipt } from '@/components/fees/DoubleReceipt'
import { isDoubleProof } from '@/lib/fees/pending-proof'
import { ApiError, fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { formatMoneyL as formatCurrency } from '@/lib/i18n/money'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { notify } from '@/lib/notify'
import { Search, Plus, Trash2, Download, CreditCard, AlertTriangle, CheckCircle2, Loader2, Eye, FileCheck, X, ImageIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { getCanonicalStudentClassSection, type EnrollmentRecord } from '@/lib/academic/record-formatters'
import { academicMonthLabel } from '@/lib/fees/reporting'
import { DateInput } from '@/components/ui/date-input'
import { campusLabel } from '@/lib/places/label'
import { L, useI18n } from '@/lib/i18n/client'

interface StudentResult {
  id: string; registrationNumber: string; firstName: string; lastName: string
  fatherName: string; section?: string | null; class?: { name: string } | null; activeEnrollments?: EnrollmentRecord[]; feeStatus: string; dueAmount: string | number
}
interface FeeItem { description: string; amount: string }
interface CampusOption { id: string; name: string }
interface ClassOption { id: string; grade: number; section: string; campus?: { name: string } }
interface ReportFiltersProps {
  campuses: CampusOption[]
  classes: ClassOption[]
  selectedCampusId: string
  selectedClassId: string
  setSelectedCampusId: (value: string) => void
  setSelectedClassId: (value: string) => void
  canSelectCampus: boolean
}

const YEAR = new Date().getFullYear()
const AY   = `${YEAR - 1}-${YEAR}`
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
const THIS_MONTH = academicMonthLabel(MONTHS[new Date().getMonth()], AY)

async function downloadExcel(url: string, filename: string) {
  const res = await fetch(url, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(L('The export failed, try again', 'التصدير مانفعش، جرّب تاني'))
  const blob = await res.blob()
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename })
  a.click(); URL.revokeObjectURL(a.href)
}

export default function AccountantFeesPage() {
  const [urlTab, setUrlTab] = useUrlTab()
  useI18n() // re-render on a language switch
  const { data: session, status } = useSession()
  const role = (session?.user?.role as string) || ''
  const userCampusId = (session?.user as any)?.campusId || ''
  const canSelectCampus = !userCampusId || role === 'SUPER_ADMIN' || role === 'ADMIN'
  const [selectedCampusId, setSelectedCampusId] = useState<string>(userCampusId)
  const [selectedClassId, setSelectedClassId] = useState<string>('')

  const { data: campusesData } = useQuery({
    queryKey: ['campuses', 'paged'],
    queryFn: () => fetchPaginatedApi<CampusOption>('/api/campuses?limit=100'),
    enabled: !!session,
    staleTime: 60_000,
  })
  const campuses = campusesData?.data ?? []

  const classQuery = selectedCampusId ? `/api/classes?campusId=${selectedCampusId}&limit=200` : '/api/classes?limit=200'
  const { data: classesData, error: classesError } = useQuery({
    queryKey: ['accountant-fees-classes', selectedCampusId],
    queryFn: () => fetchApi<ClassOption[]>(classQuery),
    enabled: !!session,
    staleTime: 60_000,
  })
  const classes = classesData ?? []

  useEffect(() => {
    if (!classesError) return
    console.error('Failed to load classes for fees page', classesError)
    notify.error(L('Unable to load classes. Please check permissions or try again.', 'الجروبات ماحمّلتش. جرّب تاني.'))
  }, [classesError])

  useEffect(() => {
    if (userCampusId) setSelectedCampusId(userCampusId)
  }, [userCampusId])

  if (status === 'loading') return <ScreenSkeleton />
  if (!['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(role)) {
    return <AccessDenied title={L('Fee Collection Access', 'التحصيل')} message="Only finance staff can access this workspace." />
  }
  return (
    <PageFrame phoneBar>
      <PageHeader
        icon={ICONS.collection}
        title={L('Fee collection', 'التحصيل')}
        help={L('Issue invoices, check receipts, follow late payers and export the lists.', 'اعمل فواتير، راجع الإيصالات، تابع المتأخرين، وصدّر القوايم.')}
        primary={{ label: L('Record a payment', 'سجّل دفعة'), href: '/dashboard/fees', icon: Plus }}
        more={[
          { label: L('Issue an invoice', 'فاتورة جديدة'), onClick: () => setUrlTab('invoice'), icon: CreditCard },
          { label: L('Wallets & top-ups', 'المحافظ والشحن'), href: '/dashboard/wallet', icon: CheckCircle2 },
        ]}
      />
      {/* S320 / S366: late invoices and receipts open their tab */}
      <ScreenNumbers
        screen="collection"
        campusId={selectedCampusId || undefined}
        pick={(n) => n.key === 'OVERDUE_INV' ? { active: urlTab === 'defaulters', onClick: () => setUrlTab('defaulters') }
          : n.key === 'PROOFS' ? { active: urlTab === 'proofs', onClick: () => setUrlTab('proofs') }
          : n.key === 'TODAY' || n.key === 'MONTH' ? { active: urlTab === 'paid', onClick: () => setUrlTab('paid') }
          : undefined}
      />
      <AttentionLine screen="collection" />
      <div className="print:hidden"><DataExchangeButtons dataset="payments" /></div>
      {/* S69 (owner 29/11): the 4 steps show on the first visit; after that they stay folded (the choice is remembered) */}
      <FoldSection id="collect-steps" firstTimeOnly openOnPhone title={L('Fee collection steps', 'خطوات التحصيل')} hint={L('Go in order: invoice, receipts check, then the exports.', 'امشي بالترتيب: الفاتورة، مراجعة الإيصالات، وبعدين التقارير.')}>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
          {/* 7-ج (29/11): Arabic, no template words (challan / CNIC / roll number); on a phone the steps are one short row */}
          {[
            ['1', L('Find the student', 'دوّر على الطالب'), L('By name or registration number.', 'بالاسم أو رقم القيد.')],
            ['2', L('Issue the invoice', 'اعمل الفاتورة'), L('Month, due date and the fee lines, then issue it.', 'الشهر، وآخر ميعاد للدفع، وبنود الرسوم، وبعدين اعملها.')],
            ['3', L('Check the receipts', 'راجع الإيصالات'), L('Approve the full or part amount of an uploaded receipt.', 'وافق على المبلغ كله أو جزء منه من صورة الإيصال.')],
            ['4', L('Export', 'صدّر'), L('The late payers and the paid lists for the books.', 'قايمة المتأخرين والمدفوع للحسابات.')],
          ].map(([step, title, body]) => (
            <div key={step} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:block md:p-4">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-black text-white">{step}</span>
              <div className="min-w-0 md:mt-3">
                <p className="text-sm font-bold text-slate-900">{title}</p>
                <p className="hidden text-xs leading-5 text-slate-500 md:mt-1 md:block">{body}</p>
              </div>
            </div>
          ))}
        </div>
      </FoldSection>

      {/* item 4: a tab can be opened from a link (?tab=proofs), e.g. from «Your work today» */}
      <Tabs value={urlTab ?? 'invoice'} onValueChange={setUrlTab} className="space-y-4">
        <TabsList className="max-w-full overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          <TabsTrigger value="invoice" className="gap-2"><CreditCard className="h-4 w-4" />{L('Issue Invoice', 'فاتورة جديدة')}</TabsTrigger>
          <TabsTrigger value="defaulters" className="gap-2"><AlertTriangle className="h-4 w-4" />{L('Defaulters', 'المتأخرين')}</TabsTrigger>
          <TabsTrigger value="paid" className="gap-2"><CheckCircle2 className="h-4 w-4" />{L('Paid Fees', 'المدفوع')}</TabsTrigger>
          <TabsTrigger value="proofs" className="gap-2"><FileCheck className="h-4 w-4" />{L('Payment Proofs', 'إيصالات للمراجعة')}</TabsTrigger>
        </TabsList>
        <TabsContent value="invoice"><IssueInvoiceTab /></TabsContent>
        <TabsContent value="defaulters"><DefaultersTab
          campuses={campuses}
          classes={classes}
          selectedCampusId={selectedCampusId}
          selectedClassId={selectedClassId}
          setSelectedCampusId={setSelectedCampusId}
          setSelectedClassId={setSelectedClassId}
          canSelectCampus={canSelectCampus}
        /></TabsContent>
        <TabsContent value="proofs"><PaymentProofsTab /></TabsContent>
        <TabsContent value="paid"><PaidFeesTab
          campuses={campuses}
          classes={classes}
          selectedCampusId={selectedCampusId}
          selectedClassId={selectedClassId}
          setSelectedCampusId={setSelectedCampusId}
          setSelectedClassId={setSelectedClassId}
          canSelectCampus={canSelectCampus}
        /></TabsContent>
      </Tabs>
    </PageFrame>
  )
}

function IssueInvoiceTab() {
  const queryClient = useQueryClient()
  const [query, setQuery]     = useState('')
  const [student, setStudent] = useState<StudentResult | null>(null)
  const [month, setMonth]     = useState(THIS_MONTH)
  const [ay, setAy]           = useState(AY)
  const [dueDate, setDueDate] = useState('')
  const [discount, setDiscount] = useState('0')
  const [notes, setNotes]     = useState('')
  const [items, setItems]     = useState<FeeItem[]>([{ description: 'Course fee', amount: '' }])

  const { data: sData, isFetching } = useQuery({
    queryKey: ['fee-student-search', query],
    queryFn: () => fetchPaginatedApi<StudentResult>(`/api/students?search=${encodeURIComponent(query)}&limit=8&includeEnrollments=true`),
    enabled: query.length >= 2,
    staleTime: 10_000,
  })
  const results = useMemo(() => sData?.data ?? [], [sData?.data])

  const total = useMemo(() => {
    const sum = items.reduce((a, it) => a + (parseFloat(it.amount) || 0), 0)
    return Math.max(0, sum - (parseFloat(discount) || 0))
  }, [items, discount])

  const mutation = useMutation({
    mutationFn: async () => {
      if (!student) throw new Error(L('Select a student first', 'اختار الطالب الأول'))
      if (!dueDate) throw new Error(L('Set a due date', 'حدد آخر ميعاد للدفع'))
      const valid = items.filter(it => it.description && parseFloat(it.amount) > 0)
      if (!valid.length) throw new Error(L('Add at least one item with an amount', 'ضيف بند واحد على الأقل بمبلغ'))
      return fetchApi<unknown>('/api/accountant/fees/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id, month, academicYear: ay,
          dueDate: new Date(dueDate).toISOString(),
          items: valid.map(it => ({ description: it.description, amount: parseFloat(it.amount) })),
          discount: parseFloat(discount) || 0, notes: notes || undefined,
        }),
      })
    },
    onSuccess: (made) => {
      if (!waitsForManager(made)) notify.success(L('Invoice issued', 'الفاتورة اتعملت'), { description: L(`For ${student?.firstName} ${student?.lastName}`, `للطالب ${student?.firstName} ${student?.lastName}`) })
      queryClient.invalidateQueries({ queryKey: ['accountant-fees'] })
      setStudent(null); setQuery(''); setItems([{ description: 'Course fee', amount: '' }])
      setDiscount('0'); setNotes(''); setDueDate('')
    },
    onError: (e: unknown) => notify.error(L('Invoice failed', 'الفاتورة ماتعملتش'), { description: e instanceof Error ? e.message : L('Unknown error', 'حصل خطأ') }),
  })

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle className="text-base">{L('1. Select Student', '1. اختار الطالب')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input id="student-search" className="ps-9" placeholder={L('Name or reg. number…', 'الاسم أو رقم القيد…')}
                value={query} onChange={e => setQuery(e.target.value)} />
            </div>
            {isFetching && <p className="text-xs text-slate-400 flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{L('Searching…', 'بيدوّر…')}</p>}
            {query.length >= 2 && !isFetching && results.length === 0 && !student && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {L('No active student found. Search by name or registration number.', 'مالقيناش طالب. دوّر بالاسم أو رقم القيد.')}
              </p>
            )}
            {results.length > 0 && !student && (
              <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 divide-y">
                {results.map(s => (
                  <button key={s.id} onClick={() => { setStudent(s); setQuery('') }}
                    className="w-full text-start p-3 hover:bg-teal-50 transition-colors">
                    <p className="font-semibold text-sm">{s.firstName} {s.lastName}</p>
                    <p className="text-xs text-slate-500">{s.registrationNumber} · {getCanonicalStudentClassSection(s)} {L('· Due:', '· مستحق:')} <span className="text-red-600 font-semibold">{formatCurrency(s.dueAmount)}</span></p>
                  </button>
                ))}
              </div>
            )}
            {student && (
              <div className="rounded-xl border-2 border-teal-200 bg-teal-50 p-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold text-slate-900">{student.firstName} {student.lastName}</p>
                    <p className="text-xs text-slate-600">{student.registrationNumber} · {getCanonicalStudentClassSection(student)}</p>
                    <p className="text-xs text-slate-600">{L('Father:', 'الأب:')} {student.fatherName}</p>
                    <p className="text-xs text-red-600 font-semibold">{L('Outstanding:', 'الباقي:')} {formatCurrency(student.dueAmount)}</p>
                  </div>
                  <button onClick={() => setStudent(null)} className="text-xs text-slate-400 hover:text-red-500">{L('Change', 'غيّر')}</button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">{L('2. Invoice Details', '2. بيانات الفاتورة')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="inv-month">{L('Month', 'الشهر')}</Label>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger id="inv-month"><SelectValue /></SelectTrigger>
                <SelectContent>{MONTHS.map(m => <SelectItem key={m} value={`${m} ${YEAR}`}>{m} {YEAR}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="hidden">
              <Label htmlFor="inv-ay">{L('Academic Year', 'السنة الدراسية')}</Label>
              <Input id="inv-ay" value={ay} onChange={e => setAy(e.target.value)} placeholder="2025-2026" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="inv-due">{L('Due Date', 'ميعاد الدفع')}</Label>
              <DateInput id="inv-due" value={dueDate} onChange={e => setDueDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="inv-disc">{L('Discount (EGP)', 'الخصم (ج.م)')}</Label>
              <Input id="inv-disc" type="number" min="0" value={discount} onChange={e => setDiscount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="inv-notes">{L('Notes', 'ملاحظات')}</Label>
              <Textarea id="inv-notes" maxLength={500} rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder={L('Optional remarks…', 'ملاحظات (اختياري)…')} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{L('3. Fee Line Items', '3. بنود الفاتورة')}</CardTitle>
          <CardDescription>{L('Each charge appears separately on the student\'s invoice.', 'كل بند بيظهر لوحده في فاتورة الطالب.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.map((item, i) => (
            <div key={i} className="flex gap-3 items-end">
              <div className="flex-1 space-y-1">
                <Label htmlFor={`desc-${i}`}>{L('Description', 'البيان')}</Label>
                <Input id={`desc-${i}`} value={item.description}
                  onChange={e => setItems(p => p.map((x, j) => j === i ? { ...x, description: e.target.value } : x))}
                  placeholder={L('Tuition Fee / Computer Lab…', 'مثلاً: رسوم الكورس…')} />
              </div>
              <div className="w-36 space-y-1">
                <Label htmlFor={`amt-${i}`}>{L('Amount (EGP)', 'المبلغ (ج.م)')}</Label>
                <Input id={`amt-${i}`} type="number" min="0" step="0.01" value={item.amount}
                  onChange={e => setItems(p => p.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))}
                  placeholder="0" />
              </div>
              {items.length > 1 && (
                <Button aria-label={L('Delete', 'امسح')} variant="ghost" size="icon" onClick={() => setItems(p => p.filter((_, j) => j !== i))}
                  className="text-red-500 hover:bg-red-50">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setItems(p => [...p, { description: '', amount: '' }])}
            className="gap-2 border-dashed border-teal-300 text-teal-700 hover:bg-teal-50">
            <Plus className="h-4 w-4" /> {L('Add line item', 'ضيف بند')}
          </Button>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
            {items.filter(it => it.description && parseFloat(it.amount) > 0).map((it, i) => (
              <div key={i} className="flex justify-between text-sm text-slate-600">
                <span>{it.description}</span><span>{formatCurrency(parseFloat(it.amount))}</span>
              </div>
            ))}
            {parseFloat(discount) > 0 && (
              <div className="flex justify-between text-sm text-emerald-600"><span>{L('Discount', 'الخصم')}</span><span>−{formatCurrency(parseFloat(discount))}</span></div>
            )}
            <div className="border-t border-slate-200 pt-2 flex justify-between font-black text-slate-900">
              <span>{L('Total Payable', 'الإجمالي المطلوب')}</span><span>{formatCurrency(total)}</span>
            </div>
          </div>
          <Button id="issue-invoice-btn" onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !student || !dueDate}
            className="w-full bg-teal-600 hover:bg-teal-700 text-white">
            {mutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin me-2" />{L('Issuing the invoice…', 'بيعمل الفاتورة…')}</> : L('Issue the invoice', 'اعمل الفاتورة')}
          </Button>
          {!student && <p className="text-xs text-slate-400 text-center">{L('Select a student to enable invoice generation.', 'اختار طالب الأول علشان تعمل الفاتورة.')}</p>}
        </CardContent>
      </Card>
    </div>
  )
}

function DefaultersTab({ campuses, classes, selectedCampusId, selectedClassId, setSelectedCampusId, setSelectedClassId, canSelectCampus }: ReportFiltersProps) {
  const [ay, setAy]           = useState('') // no year filter (years are hidden)
  const [exporting, setExp]   = useState(false)
  const handleExport = useCallback(async () => {
    setExp(true)
    try {
      const params = new URLSearchParams(ay ? { academicYear: ay } : {})
      if (selectedCampusId) params.set('campusId', selectedCampusId)
      if (selectedClassId) params.set('classId', selectedClassId)
      await downloadExcel(`/api/accountant/fees/export/defaulters?${params.toString()}`, `defaulters${ay ? `-${ay}` : ''}.xlsx`)
      notify.success(L('Defaulter list downloaded', 'قايمة المتأخرين نزلت'))
    } catch {
      notify.error(L('Export failed', 'التصدير فشل'))
    } finally {
      setExp(false)
    }
  }, [ay, selectedCampusId, selectedClassId])
  return (
    <Card>
      <CardHeader><CardTitle>{L('Fee Defaulters Report', 'تقرير المتأخرين في الدفع')}</CardTitle>
        <CardDescription>{L('Students with UNPAID or PARTIALLY_PAID status, sorted by highest outstanding amount.', 'الطلاب اللي عليهم فلوس (مادفعوش أو دفعوا جزء)، مترتبين من الأكبر للأصغر.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          {canSelectCampus ? (
            <div className="space-y-1">
              <Label htmlFor="def-campus">{L('Campus', 'الفرع')}</Label>
              <Select value={selectedCampusId} onValueChange={(value) => { setSelectedCampusId(value === '__all__' ? '' : value); setSelectedClassId('') }}>
                <SelectTrigger id="def-campus" className="w-56"><SelectValue placeholder={L('All campuses', 'كل الفروع')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{L('All campuses', 'كل الفروع')}</SelectItem>
                  {campuses.map((campus) => <SelectItem key={campus.id} value={campus.id}>{campusLabel(campus)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : selectedCampusId ? (
            <div className="space-y-1">
              <Label>{L('Campus', 'الفرع')}</Label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {campuses.find(c => c.id === selectedCampusId)?.name ?? L('Current branch', 'الفرع الحالي')}
              </div>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="def-class">{L('Class / Section', 'الجروب')}</Label>
            <Select value={selectedClassId} onValueChange={(value) => setSelectedClassId(value === '__all__' ? '' : value)}>
              <SelectTrigger id="def-class" className="w-72"><SelectValue placeholder={L('All classes', 'كل الجروبات')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{L('All classes', 'كل الجروبات')}</SelectItem>
                {classes.map((cls) => (
                  <SelectItem key={cls.id} value={cls.id}>
                    {`${cls.grade} ${cls.section}${cls.campus?.name ? ` — ${cls.campus.name}` : ''}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="hidden"><Label htmlFor="def-ay">{L('Academic Year', 'السنة الدراسية')}</Label>
            <Input id="def-ay" value={ay} onChange={e => setAy(e.target.value)} className="w-40" />
          </div>
          <Button id="export-defaulters-btn" onClick={handleExport} disabled={exporting} className="gap-2 bg-red-600 hover:bg-red-700 text-white">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {L('Export Defaulter List (Excel)', 'صدّر المتأخرين (Excel)')}
          </Button>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 space-y-1">
          <p className="font-semibold text-sm">{L('Report includes:', 'التقرير فيه:')} </p>
          <p>{L('Registration no. · Student & father name · Class · Contact number · Outstanding amount (EGP) · Last invoice no.', 'رقم القيد · اسم الطالب والأب · الجروب · التليفون · الباقي (ج.م) · آخر فاتورة')}</p>
        </div>
      </CardContent>
    </Card>
  )
}

function PaidFeesTab({ campuses, classes, selectedCampusId, selectedClassId, setSelectedCampusId, setSelectedClassId, canSelectCampus }: ReportFiltersProps) {
  const [month, setMonth]   = useState(THIS_MONTH)
  const [ay, setAy]         = useState('') // no year filter (years are hidden)
  const [exporting, setExp] = useState(false)
  const monthOptions = useMemo(
    () => MONTHS.map((monthName) => academicMonthLabel(monthName, ay)),
    [ay]
  )
  const handleExport = useCallback(async () => {
    setExp(true)
    try {
      const params = new URLSearchParams(ay ? { month, academicYear: ay } : { month })
      if (selectedCampusId) params.set('campusId', selectedCampusId)
      if (selectedClassId) params.set('classId', selectedClassId)
      await downloadExcel(`/api/accountant/fees/export/paid?${params.toString()}`, `paid-${month.replace(' ', '-')}.xlsx`)
      notify.success(L('Paid fees list downloaded', 'قايمة المدفوع نزلت'))
    } catch {
      notify.error(L('Export failed', 'التصدير فشل'))
    } finally {
      setExp(false)
    }
  }, [month, ay, selectedCampusId, selectedClassId])
  return (
    <Card>
      <CardHeader><CardTitle>{L('Paid Fees Report', 'تقرير المدفوع')}</CardTitle>
        <CardDescription>{L('Export all PAID invoices for a given month and academic year.', 'صدّر كل الفواتير المدفوعة لشهر معيّن.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          {canSelectCampus ? (
            <div className="space-y-1">
              <Label htmlFor="paid-campus">{L('Campus', 'الفرع')}</Label>
              <Select value={selectedCampusId} onValueChange={(value) => { setSelectedCampusId(value === '__all__' ? '' : value); setSelectedClassId('') }}>
                <SelectTrigger id="paid-campus" className="w-56"><SelectValue placeholder={L('All campuses', 'كل الفروع')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{L('All campuses', 'كل الفروع')}</SelectItem>
                  {campuses.map((campus) => <SelectItem key={campus.id} value={campus.id}>{campusLabel(campus)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : selectedCampusId ? (
            <div className="space-y-1">
              <Label>{L('Campus', 'الفرع')}</Label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {campuses.find(c => c.id === selectedCampusId)?.name ?? L('Current branch', 'الفرع الحالي')}
              </div>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="paid-class">{L('Class / Section', 'الجروب')}</Label>
            <Select value={selectedClassId} onValueChange={(value) => setSelectedClassId(value === '__all__' ? '' : value)}>
              <SelectTrigger id="paid-class" className="w-72"><SelectValue placeholder={L('All classes', 'كل الجروبات')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{L('All classes', 'كل الجروبات')}</SelectItem>
                {classes.map((cls) => (
                  <SelectItem key={cls.id} value={cls.id}>
                    {`${cls.grade} ${cls.section}${cls.campus?.name ? ` — ${cls.campus.name}` : ''}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label htmlFor="paid-month">{L('Month', 'الشهر')}</Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger id="paid-month" className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>{monthOptions.map((monthLabel) => <SelectItem key={monthLabel} value={monthLabel}>{monthLabel}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="hidden"><Label htmlFor="paid-ay">{L('Academic Year', 'السنة الدراسية')}</Label>
            <Input id="paid-ay" value={ay} onChange={e => {
              const nextAcademicYear = e.target.value
              setAy(nextAcademicYear)
              if (/^\d{4}-\d{4}$/.test(nextAcademicYear)) {
                setMonth(academicMonthLabel(month.split(' ')[0], nextAcademicYear))
              }
            }} className="w-40" />
          </div>
          <Button id="export-paid-btn" onClick={handleExport} disabled={exporting} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {L('Export Paid List (Excel)', 'صدّر المدفوع (Excel)')}
          </Button>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          <p className="font-semibold text-sm">{L('Report includes:', 'التقرير فيه:')} </p>
          <p>{L('Registration no. · Student & father name · Class · Month · Amount paid (EGP) · Payment date · Method · Challan no.', 'رقم القيد · اسم الطالب والأب · الجروب · الشهر · المدفوع (ج.م) · تاريخ الدفع · الطريقة · رقم الفاتورة')}</p>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Payment Proofs Queue ─────────────────────────────────────────────────────

interface PendingProofInvoice {
  id: string
  challanNumber: string
  month: string
  academicYear: string
  totalAmount: string | number
  paidAmount: string | number
  status: string
  proofUrl: string | null
  proofDeclaredAmount?: string | number | null
  proofRemarks: string | null
  proofUploadedAt: string | null
  proofStatus: string | null
  dueDate: string
  student: {
    id: string
    firstName: string
    lastName: string
    registrationNumber: string
    fatherName: string
    campus: { name: string }
    class: { name: string; grade: number } | null
  }
}

function PaymentProofsTab() {
  const qc = useQueryClient()
  const [selectedProof, setSelectedProof] = useState<PendingProofInvoice | null>(null)
  const [actionType, setActionType] = useState<'APPROVE' | 'REJECT'>('APPROVE')
  const [actionRemarks, setActionRemarks] = useState('')
  const [paidAmountStr, setPaidAmountStr] = useState('')
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  const { data: proofs, isLoading } = useQuery({
    queryKey: ['accountant-pending-proofs'],
    queryFn: () => fetchApi<PendingProofInvoice[]>('/api/accountant/fees/pending-proofs'),
    refetchInterval: 30_000,
  })

  const actionMutation = useMutation({
    mutationFn: async ({ invoiceId, action, remarks, paidAmount, seenProofUrl }: {
      invoiceId: string; action: string; remarks?: string; paidAmount?: number; seenProofUrl?: string
    }) =>
      fetchApi<{ paymentId?: string; receiptNumber?: string } | null>(`/api/accountant/fees/invoices/${invoiceId}/proof`, {
        method: 'PATCH',
        body: JSON.stringify({ action, remarks, paidAmount, seenProofUrl }),
      }),
    onSuccess: (res) => {
      if (actionType === 'APPROVE' && res?.paymentId) {
        const paymentId = res.paymentId
        notify.success(L(`Payment approved — receipt ${res.receiptNumber ?? ''}`, `الدفعة اتوافق عليها — إيصال ${res.receiptNumber ?? ''}`), {
          action: { label: L('Receipt', 'الإيصال'), onClick: () => window.open(`/receipts/${paymentId}`, '_blank') },
        })
      } else {
        notify.success(actionType === 'APPROVE' ? L('Payment approved!', 'الدفع اتوافق عليه!') : L('Payment rejected.', 'الإيصال اترفض.'))
      }
      setSelectedProof(null)
      setActionRemarks('')
      setPaidAmountStr('')
      qc.invalidateQueries({ queryKey: ['accountant-pending-proofs'] })
    },
    onError: (e: Error) => {
      notify.error(e.message)
      // S1347: the receipt changed meanwhile → close the window and load the new picture (pressing again could never work)
      if (e instanceof ApiError && e.code === 'PROOF_CHANGED') { setSelectedProof(null); setPaidAmountStr(''); void qc.invalidateQueries({ queryKey: ['accountant-pending-proofs'] }) }
    },
  })

  // S110: search + branch + «oldest first / waiting 2+ days» on the proofs queue
  const [pf, setPf, resetPf] = useUrlFilters({ pq: '', pcampus: '', pold: '' })
  const allProofs = proofs ?? []
  const pendingList = allProofs.filter((inv) => {
    const q = pf.pq.trim().toLowerCase()
    if (q && ![`${inv.student.firstName} ${inv.student.lastName}`, inv.student.registrationNumber, inv.challanNumber, inv.student.fatherName].some((x) => x?.toLowerCase().includes(q))) return false
    if (pf.pcampus && inv.student.campus.name !== pf.pcampus) return false
    if (pf.pold === '1' && !(inv.proofUploadedAt && Date.now() - new Date(inv.proofUploadedAt).getTime() >= 2 * 86400_000)) return false
    return true
  })
  const proofCampuses = [...new Set(allProofs.map((x) => x.student.campus.name))].sort()

  const handleAction = () => {
    if (!selectedProof) return
    if (actionType === 'REJECT' && !actionRemarks.trim()) {
      notify.error(L('Rejection reason is required', 'لازم تكتب سبب الرفض'))
      return
    }
    const paidNum = paidAmountStr ? parseFloat(paidAmountStr) : undefined
    // S1314: the amount on the receipt is needed when the parent did not write one
    if (actionType === 'APPROVE' && !(paidNum && paidNum > 0) && !Number(selectedProof.proofDeclaredAmount ?? 0)) {
      notify.error(L('Write the amount on the receipt', 'اكتب المبلغ اللي في الإيصال'))
      return
    }
    actionMutation.mutate({
      invoiceId: selectedProof.id,
      action: actionType,
      remarks: actionRemarks.trim() || undefined,
      paidAmount: paidNum && paidNum > 0 ? paidNum : undefined,
      seenProofUrl: selectedProof.proofUrl ?? undefined,
    })
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileCheck className="h-5 w-5 text-amber-600" /> {L('Payment Proofs Queue', 'إيصالات للمراجعة')}
          </CardTitle>
          <CardDescription>
            {L('Review uploaded payment receipts. Approve with exact amount or reject with reason.', 'راجع الإيصالات اللي الأهالي رفعوها: وافق بالمبلغ اللي وصل فعلًا، أو ارفض بسبب.')}
            {pendingList.length > 0 && (
              <Badge variant="destructive" className="ms-2 !text-white">{pendingList.length} {L('pending', 'مستني')}</Badge>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {allProofs.length > 0 && (
            <FilterBar
              search={{ value: pf.pq, onChange: (pq) => setPf({ pq }), placeholder: L('Student, reg. no. or invoice no.…', 'الطالب أو رقم القيد أو رقم الفاتورة…') }}
              quick={[{ key: 'old', tone: 'amber', active: pf.pold === '1', onClick: () => setPf({ pold: pf.pold === '1' ? '' : '1' }), label: L('Waiting 2+ days', 'مستني من يومين أو أكتر'), count: allProofs.filter((inv) => inv.proofUploadedAt && Date.now() - new Date(inv.proofUploadedAt).getTime() >= 2 * 86400_000).length }]}
              fields={proofCampuses.length > 1 ? [{ key: 'pcampus', label: L('Branch', 'الفرع'), value: pf.pcampus, onChange: (pcampus) => setPf({ pcampus }), options: proofCampuses.map((c) => ({ value: c, label: c })) }] : []}
              active={[pf.pcampus, pf.pold].filter(Boolean).length}
              onReset={() => resetPf()}
            />
          )}
          {isLoading ? (
            <PageSkeleton variant="list" rows={4} title={false} />
          ) : allProofs.length > 0 && pendingList.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">{L('Nothing matches these filters.', 'مفيش حاجة بالفلاتر دي.')}</p>
          ) : pendingList.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <CheckCircle2 className="h-12 w-12 mx-auto text-green-300 mb-3" />
              <p className="font-semibold">{L('All clear!', 'مفيش حاجة مستنية!')}</p>
              <p className="text-sm">{L('No payment proofs awaiting verification.', 'مفيش إيصالات مستنية مراجعة.')}</p>
            </div>
          ) : (
            <div className="tn-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {pendingList.map((inv) => {
                const total = Number(inv.totalAmount)
                const paid = Number(inv.paidAmount)
                const remaining = total - paid
                return (
                  <div key={inv.id} className="rounded-2xl border-2 border-amber-200 bg-amber-50/30 p-4 space-y-3">
                    {/* Student Info */}
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-sm text-slate-900">
                          {inv.student.firstName} {inv.student.lastName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {[inv.student.registrationNumber, inv.student.class?.name, inv.student.campus.name].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-amber-700 border-amber-300 text-[10px]">
                        {L('PENDING', 'مستني')}
                      </Badge>
                    </div>

                    {/* Financial Details */}
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className="bg-white rounded-lg p-2 border border-slate-200">
                        <p className="text-slate-400 font-semibold">{L('Challan', 'الفاتورة')}</p>
                        <p className="font-mono font-bold text-slate-800 truncate">{inv.challanNumber}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-slate-200">
                        <p className="text-slate-400 font-semibold">{L('Total', 'الإجمالي')}</p>
                        <p className="font-bold text-slate-800">{formatCurrency(total)}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-red-100">
                        <p className="text-red-400 font-semibold">{L('Due', 'المستحق')}</p>
                        <p className="font-bold text-red-700">{formatCurrency(remaining)}</p>
                      </div>
                    </div>

                    {/* Proof Thumbnail */}
                    {inv.proofUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(inv.proofUrl)}
                        className="relative w-full h-32 rounded-lg overflow-hidden border border-slate-200 bg-white group"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={inv.proofUrl}
                          alt={L('Payment proof', 'إيصال الدفع')}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                          <Eye className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg" />
                        </div>
                      </button>
                    )}

                    {/* Student Remarks */}
                    {inv.proofRemarks && (
                      <div className="bg-white rounded-lg p-2 border border-slate-200 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">{L('Note:', 'ملاحظة:')}</span> {inv.proofRemarks}
                      </div>
                    )}

                    {/* Upload time */}
                    {inv.proofUploadedAt && (
                      <p className="text-[10px] text-slate-400">
                        {L('Uploaded', 'اترفع')} {new Date(inv.proofUploadedAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    )}

                    <ReceiptRepeat invoiceId={inv.id} />
                    {/* Action Buttons */}
                    {isDoubleProof(inv.status) ? (
                      <DoubleReceipt key={inv.proofUrl} invoiceId={inv.id} cancelled={inv.status === 'CANCELLED'} declared={Number(inv.proofDeclaredAmount ?? 0)} proofUrl={inv.proofUrl} child={inv.student.firstName} />
                    ) : <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1 bg-green-600 hover:bg-green-700 text-white gap-1 text-xs"
                        onClick={() => {
                          setSelectedProof(inv)
                          setActionType('APPROVE')
                          // S1344 (browser test 19/12): never the whole balance by itself — what the parent wrote, else empty (it must be typed)
                          const wrote = Number(inv.proofDeclaredAmount ?? 0)
                          setPaidAmountStr(wrote > 0 ? String(Math.min(wrote, remaining)) : '')
                        }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> {L('Approve', 'موافقة')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 border-red-300 text-red-600 hover:bg-red-50 gap-1 text-xs"
                        onClick={() => {
                          setSelectedProof(inv)
                          setActionType('REJECT')
                        }}
                      >
                        <X className="w-3.5 h-3.5" /> {L('Reject', 'رفض')}
                      </Button>
                    </div>}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Lightbox */}
      <Dialog open={!!lightboxUrl} onOpenChange={() => setLightboxUrl(null)}>
        <DialogContent className="sm:max-w-3xl p-2">
          {lightboxUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightboxUrl} alt={L('Payment proof full view', 'الإيصال بالحجم الكامل')} className="w-full h-auto max-h-[80vh] object-contain rounded-lg" />
          )}
        </DialogContent>
      </Dialog>

      {/* Approve / Reject Dialog */}
      <Dialog open={!!selectedProof} onOpenChange={(open) => { if (!open) setSelectedProof(null) }}>
        <DialogContent fullOnMobile className="sm:max-w-md max-sm:overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionType === 'APPROVE' ? (
                <><CheckCircle2 className="w-5 h-5 text-green-600" /> {L('Approve Payment', 'وافق على الدفع')}</>
              ) : (
                <><X className="w-5 h-5 text-red-600" /> {L('Reject Proof', 'ارفض الإيصال')}</>
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedProof && (
                <>
                  {L('Invoice:', 'الفاتورة:')} <span className="font-mono font-bold">{selectedProof.challanNumber}</span>
                  <br />
                  {L('Student:', 'الطالب:')} <span className="font-bold">{selectedProof.student.firstName} {selectedProof.student.lastName}</span>
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {actionType === 'APPROVE' && selectedProof && (
              <div className="space-y-1.5">
                <Label>{L('Verified Paid Amount (EGP)', 'المبلغ اللي وصل فعلًا (ج.م)')}</Label>
                <Input
                  type="number"
                  placeholder={L(`Max: ${Number(selectedProof.totalAmount) - Number(selectedProof.paidAmount)}`, `أقصى مبلغ: ${Number(selectedProof.totalAmount) - Number(selectedProof.paidAmount)}`)}
                  value={paidAmountStr}
                  onChange={(e) => setPaidAmountStr(e.target.value)}
                  min={1}
                  max={Number(selectedProof.totalAmount) - Number(selectedProof.paidAmount)}
                />
                <p className="text-[11px] text-slate-500">
                  {Number(selectedProof.proofDeclaredAmount ?? 0) > 0
                    ? L(`The parent wrote ${Number(selectedProof.proofDeclaredAmount)} EGP — leave it blank to use it, or write what really arrived.`, `ولي الأمر كتب ${Number(selectedProof.proofDeclaredAmount)} ج.م — سيبه فاضي ويتاخد، أو اكتب اللي وصل فعلًا.`)
                    : L('Required: the parent wrote no amount — write what is on the receipt.', 'لازم: ولي الأمر ماكتبش مبلغ — اكتب اللي في الإيصال.')}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>
                {L('Remarks', 'ملاحظات')} {actionType === 'REJECT' && <span className="text-red-500">*</span>}
              </Label>
              <Textarea
                placeholder={actionType === 'REJECT' ? L('Reason for rejection (required)', 'سبب الرفض (لازم)') : L('Optional notes...', 'ملاحظات (اختياري)…')}
                value={actionRemarks}
                onChange={(e) => setActionRemarks(e.target.value)} maxLength={500}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedProof(null)} disabled={actionMutation.isPending}>
              {L('Cancel', 'إلغاء')}
            </Button>
            <Button
              onClick={handleAction}
              disabled={actionMutation.isPending}
              className={actionType === 'APPROVE'
                ? 'bg-green-600 hover:bg-green-700 text-white'
                : 'bg-red-600 hover:bg-red-700 text-white'
              }
            >
              {actionMutation.isPending ? (
                <><Loader2 className="w-4 h-4 animate-spin me-1" /> {L('Processing...', 'بيتعمل…')}</>
              ) : (
                actionType === 'APPROVE' ? L('Confirm Approval', 'أكّد الموافقة') : L('Confirm Rejection', 'أكّد الرفض')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
