'use client'

import { waitsForManager } from '@/components/discounts/waits'
import { ReceiptRepeat } from '@/components/fees/ReceiptRepeat'
import { cycleLabel } from '@/lib/i18n/labels'
import { walletNote } from '@/components/wallet/WalletLedger'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useState, use } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { PaymentProofUploadModal } from '@/components/fees/PaymentProofUploadModal'
import { PayInvoiceSheet } from '@/components/portal/PayInvoiceSheet'
import { ArrowLeft, Printer, Ban, Trash2, DollarSign, Loader2, FileText, CheckCircle, AlertTriangle, UploadCloud, Eye, Download, MoreHorizontal } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import Link from 'next/link'
import { SharePdfButton, type SharedPdf } from '@/components/ui/share-pdf-button'
import { notify } from '@/lib/notify'
import { paymentDetailsRowsFromSnapshot } from '@/lib/fees/payment-details'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { useAfterPayment } from '@/lib/fees/use-after-payment'
import { fmtDate, InstallmentsPanel, useNextPart } from '@/components/fees/InstallmentsPanel'
import { InvoiceMoneyActions } from '@/components/refunds/InvoiceMoneyActions'
import { PayOnlineButton } from '@/components/fees/PayOnlineButton'
import { DateInput } from '@/components/ui/date-input'
import { statusName } from '@/lib/i18n/status'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { invoiceStatusText } from '@/lib/i18n/labels'

interface FeeItem {
  id: string
  description: string
  amount: string | number
}

interface EnrollmentSection {
  status: string
  rollNumber?: string | null
  classSection?: {
    className?: string | null
    sectionName?: string | null
    shift?: { name?: string | null; code?: string | null } | null
  } | null
}

interface StudentDetails {
  id: string
  firstName: string
  lastName: string
  registrationNumber: string
  rollNumber?: string
  dueAmount: number
  campus: { name: string; code: string; address?: string | null }
  batch?: { name: string }
  class?: { name: string; grade: number }
  enrollments?: EnrollmentSection[]
}

interface FeeInvoice {
  id: string
  classSection?: { campus?: { name: string; address: string | null } | null } | null
  challanNumber: string
  studentId: string
  month: string
  academicYear: string
  dueDate: string
  subtotal: string | number
  discount: string | number
  discountLines?: { label: string; amount: number }[]
  refundedAmount?: string | number
  payments?: { id: string; amount: number; paymentDate: string; paymentMethod: string; receiptNumber: string | null; status: string }[]
  lateFee: string | number
  totalAmount: string | number
  paidAmount: string | number
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED'
  notes?: string
  bankAccounts?: string
  proofUrl?: string
  /** S1314: what the parent wrote on the receipt (Decimal → string) */
  proofDeclaredAmount?: string | number | null
  proofStatus?: string
  proofRemarks?: string
  issuedBy: string
  createdAt: string
  items: FeeItem[]
  student: StudentDetails
}

const STATUS_STYLES: Record<string, string> = {
  PAID: 'bg-green-100 text-green-700 border-green-200',
  PARTIALLY_PAID: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  ISSUED: 'bg-blue-100 text-blue-700 border-blue-200',
  OVERDUE: 'bg-red-100 text-red-700 border-red-200',
  CANCELLED: 'bg-gray-100 text-gray-500 border-gray-200',
}

const renderBankAccountsTable = (bankAccountsStr: string) => {
  const rows = paymentDetailsRowsFromSnapshot(bankAccountsStr)
  if (rows.length === 0) {
    return <p className="text-[10px] text-gray-500 italic">{L('Please deposit cash at the Accounts Office.', 'ادفع كاش في الحسابات.')}</p>
  }

  return (
    <div className="grid grid-cols-1 gap-1.5 w-full">
      {rows.map((row) => (
        <div key={`${row.label}-${row.value}`} className="flex justify-between gap-3 rounded border border-gray-200 bg-white px-2 py-1 text-[9px]">
          <span className="font-bold uppercase text-gray-600">{row.label.replace(/\s*-\s*account name$/i, L(' - account name', ' — باسم'))}</span>
          <span className="text-right font-mono font-bold text-blue-900">{row.value}</span>
        </div>
      ))}
    </div>
  )
}

export default function FeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { locale } = useI18n() // re-render on a language switch
  const { id } = use(params)
  const nextPart = useNextPart(id)
  const router = useRouter()
  const queryClient = useQueryClient()

  // Collect Payment state
  const [showPayModal, setShowPayModal] = useState(false)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('Cash')
  const [transactionId, setTransactionId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const afterPayment = useAfterPayment()
  
  const { data: session } = useSession()
  const role = (session?.user?.role as string) || ''
  const { can } = useMyPermissions()

  // Student upload state
  const [showUploadModal, setShowUploadModal] = useState(false)

  // Admin verify state
  const [showVerifyModal, setShowVerifyModal] = useState(false)
  const [verifyAction, setVerifyAction] = useState<'APPROVE'|'REJECT'>('APPROVE')
  const [verifyRemarks, setVerifyRemarks] = useState('')
  const [verifyPaidAmount, setVerifyPaidAmount] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const [lastPdf, setLastPdf] = useState<SharedPdf | null>(null) // S1050
  // S67 / 7-د: on a phone the 3 printable copies stay folded under the summary until asked for
  const [showCopies, setShowCopies] = useState(false)
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [editMonth, setEditMonth] = useState('')
  const [editAcademicYear, setEditAcademicYear] = useState('')
  const [editDueDate, setEditDueDate] = useState('')
  const [editDiscount, setEditDiscount] = useState('0')
  const [editLateFee, setEditLateFee] = useState('0')
  const [editNotes, setEditNotes] = useState('')
  const [editItems, setEditItems] = useState<Array<{ description: string; amount: string }>>([])

  // Fetch Invoice details
  const { data: invoice, isLoading, error } = useQuery<FeeInvoice>({
    queryKey: ['fee-invoice', id],
    queryFn: () => fetchApi<FeeInvoice>(`/api/fees/${id}`),
    staleTime: 30_000,
  })

  // Cancel Mutation
  const cancelMutation = useMutation({
    mutationFn: () => fetchApi(`/api/fees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'CANCELLED' })
    }),
    onSuccess: () => {
      notify.success(L('Challan cancelled successfully', 'الفاتورة اتلغت'))
      queryClient.invalidateQueries({ queryKey: ['fee-invoice', id] })
      queryClient.invalidateQueries({ queryKey: ['fees'] })
    },
    onError: (err: any) => {
      notify.error(err.message || L('Failed to cancel challan', 'الفاتورة ماتلغتش'))
    }
  })

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: () => fetchApi(`/api/fees/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notify.success(L('Challan deleted successfully', 'الفاتورة اتمسحت'))
      queryClient.invalidateQueries({ queryKey: ['fees'] })
      router.push('/dashboard/fees')
    },
    onError: (err: any) => {
      notify.error(err.message || L('Failed to delete challan', 'الفاتورة ماتمسحتش'))
    }
  })

  const editMutation = useMutation({
    mutationFn: () => fetchApi(`/api/fees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        month: editMonth,
        academicYear: editAcademicYear,
        dueDate: editDueDate,
        discount: Number(editDiscount) || 0,
        lateFee: Number(editLateFee) || 0,
        notes: editNotes || null,
        items: editItems.map((item) => ({ description: item.description.trim(), amount: Number(item.amount) })),
      }),
    }),
    onSuccess: (made) => {
      if (!waitsForManager(made)) notify.success(L('Challan updated and republished successfully', 'الفاتورة اتعدلت'))
      setShowEditDialog(false)
      queryClient.invalidateQueries({ queryKey: ['fee-invoice', id] })
      queryClient.invalidateQueries({ queryKey: ['fees'] })
    },
    onError: (err: any) => notify.error(err.message || L('Failed to update challan', 'الفاتورة ماتعدّلتش')),
  })

  if (isLoading) {
    return (
      <PageSkeleton variant="detail" />
    )
  }

  if (error || !invoice) {
    return (
      <div className="max-w-md mx-auto text-center py-12 space-y-4">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto" />
        <h2 className="text-xl font-bold text-gray-900">{L('Failed to load invoice', 'الفاتورة ماحمّلتش')}</h2>
        <p className="text-sm text-gray-500">{L('The requested fee record could not be found or you do not have permission to view it.', 'الفاتورة مش موجودة أو مش مسموح لك تشوفها.')}</p>
        <Link href="/dashboard/fees">
          <Button variant="outline" className="mt-2">{L('Back to List', 'رجوع للقايمة')}</Button>
        </Link>
      </div>
    )
  }

  const subtotal = Number(invoice.subtotal)
  const discount = Number(invoice.discount)
  const lateFee = Number(invoice.lateFee)
  const total = Number(invoice.totalAmount)
  const paid = Number(invoice.paidAmount)
  const balance = total - paid
  const admissionFee = invoice.items.reduce((sum, item) => /admission fee/i.test(item.description) ? sum + Number(item.amount) : sum, 0)
  const courseFee = invoice.items.reduce((sum, item) => /course(?:s)? fee/i.test(item.description) ? sum + Number(item.amount) : sum, 0)
  const academicFeeTotal = admissionFee + courseFee

  // Safe date parser — handles both ISO timestamp strings and plain date strings
  // to avoid Invalid Date when the DB stores a full UTC timestamp.
  const parseSafeDate = (raw: string | null | undefined): Date | null => {
    if (!raw) return null
    // If raw is already a date-only string (YYYY-MM-DD), appending T00:00:00 is safe.
    // If it includes a 'T' it is a full ISO string — parse directly.
    const d = raw.includes('T') ? new Date(raw) : new Date(`${raw}T00:00:00`)
    return isNaN(d.getTime()) ? null : d
  }

  const dueDateObj = parseSafeDate(invoice.dueDate)
  const dueDateDisplay = dueDateObj
    ? dueDateObj.toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
    : '—'

  // Resolve class + section + shift from the active enrollment (most specific) or fall back to student.class
  const activeEnrollment = invoice.student.enrollments?.[0]
  const enrolledClassName   = activeEnrollment?.classSection?.className   || invoice.student.class?.name || null
  const enrolledSectionName = activeEnrollment?.classSection?.sectionName || null
  const enrolledShiftName: string | null = null // session shift is switched off (TechNova)

  const classSectionDisplay = [
    enrolledClassName,
    enrolledSectionName,
    enrolledShiftName,
  ].filter(Boolean).join(' — ') || L('No group', 'من غير جروب')

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountNum = parseFloat(payAmount)
    if (!amountNum || amountNum <= 0) {
      notify.error(L('Please enter a valid positive amount', 'اكتب مبلغ صحيح'))
      return
    }
    if (amountNum > balance) {
      notify.error(L(`Amount exceeds remaining balance of EGP ${balance.toLocaleString('en-US')}`, `المبلغ أكبر من الباقي (${balance.toLocaleString('en-US')} ج.م)`))
      return
    }

    setIsRecording(true)
    try {
      const res = await fetchApi<{ id: string; receiptNumber?: string }>(`/api/fees/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amountNum,
          paymentMethod: payMethod,
          transactionId: transactionId || undefined,
          remarks: remarks || undefined,
        }),
      })
      notify.success(L('Payment recorded successfully!', 'الدفع اتسجل!'))
      setShowPayModal(false)
      setPayAmount('')
      setTransactionId('')
      setRemarks('')
      queryClient.invalidateQueries({ queryKey: ['fee-invoice', id] })
      queryClient.invalidateQueries({ queryKey: ['fees'] })
      afterPayment(res?.id, res?.receiptNumber) // open / print the receipt (Settings > Payments)
    } catch (err: any) {
      notify.error(err.message || L('Failed to record payment', 'الدفع ماتسجّلش'))
    } finally {
      setIsRecording(false)
    }
  }


  const handleVerifyProof = async (e: React.FormEvent) => {
    e.preventDefault()
    if (verifyAction === 'REJECT' && !verifyRemarks) {
      notify.error(L('Please provide a reason for rejection', 'اكتب سبب الرفض'))
      return
    }

    const paidNum = verifyPaidAmount ? parseFloat(verifyPaidAmount) : undefined
    // S1314: the amount on the receipt is needed when the parent did not write one
    if (verifyAction === 'APPROVE' && !(paidNum && paidNum > 0) && !Number(invoice.proofDeclaredAmount ?? 0)) {
      notify.error(L('Write the amount on the receipt', 'اكتب المبلغ اللي في الإيصال'))
      return
    }

    setIsVerifying(true)
    try {
      await fetchApi(`/api/fees/${invoice.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          action: verifyAction,
          remarks: verifyRemarks || undefined,
          paidAmount: paidNum && paidNum > 0 ? paidNum : undefined,
          seenProofUrl: invoice.proofUrl ?? undefined,
        }),
      })
      notify.success(verifyAction === 'APPROVE' ? L('The receipt was approved', 'الإيصال اتوافق عليه') : L('The receipt was rejected', 'الإيصال اترفض'))
      setShowVerifyModal(false)
      setVerifyRemarks('')
      setVerifyPaidAmount('')
      queryClient.invalidateQueries({ queryKey: ['fee-invoice', id] })
      queryClient.invalidateQueries({ queryKey: ['fees'] })
    } catch (err: any) {
      notify.error(err.message || L('Failed to verify proof', 'مراجعة الإيصال مانفعتش'))
      if (err?.code === 'PROOF_CHANGED') { setShowVerifyModal(false); setVerifyPaidAmount(''); queryClient.invalidateQueries({ queryKey: ['fee-invoice', id] }) } // S1347
    } finally {
      setIsVerifying(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPdf = async () => {
    // the copies must be on screen to be captured (on a phone they are folded)
    if (!showCopies) {
      setShowCopies(true)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }
    // Capture each challan copy (Bank / Office / Student) as a separate A4
    // portrait page. Attempting to capture the 3-column grid in one shot
    // squashes all three copies into a ~300px-wide column — the root cause
    // of the distortion reported by users.
    const copies = Array.from(
      document.querySelectorAll<HTMLElement>('#challan-container > div[class]')
    )
    if (copies.length === 0) {
      notify.error(L('Could not find the invoice copies to make the PDF', 'مالقيناش نسخ الفاتورة علشان نعمل PDF'))
      return
    }

    setIsDownloadingPdf(true)
    try {
      const [{ default: jsPDF }, html2canvas] = await Promise.all([
        import('jspdf'),
        // test 16/12: the SAFE capture — raw html2canvas stopped on Tailwind's oklch colours, so «نزّل PDF» always failed
        import('@/lib/html2canvas-safe').then((m) => m.html2canvasSafe),
      ])

      // A4 portrait at 96 DPI → 794 × 1123 px
      const A4_W_PX = 794
      const A4_H_PX = 1123
      // jsPDF A4 points (72 DPI): 595.28 × 841.89
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
      const pdfW = pdf.internal.pageSize.getWidth()   // 595.28 pt
      const pdfH = pdf.internal.pageSize.getHeight()  // 841.89 pt

      for (let i = 0; i < copies.length; i++) {
        const copy = copies[i]

        // Temporarily fix size so html2canvas sees the correct viewport
        const savedWidth  = copy.style.width
        const savedMinW   = copy.style.minWidth
        const savedMaxW   = copy.style.maxWidth
        const savedHeight = copy.style.height
        const savedMinH   = copy.style.minHeight
        const savedMaxH   = copy.style.maxHeight
        const savedPos    = copy.style.position
        const savedZIdx   = copy.style.zIndex
        const savedLeft   = copy.style.left
        const savedTop    = copy.style.top
        const savedBR     = copy.style.borderRadius
        const savedShadow = copy.style.boxShadow

        copy.style.width     = `${A4_W_PX}px`
        copy.style.minWidth  = `${A4_W_PX}px`
        copy.style.maxWidth  = `${A4_W_PX}px`
        copy.style.minHeight = `${A4_H_PX}px`
        copy.style.position  = 'fixed'
        copy.style.left      = '-9999px'
        copy.style.top       = '0px'
        copy.style.zIndex    = '99999'
        copy.style.borderRadius = '0px'
        copy.style.boxShadow    = 'none'

        // Wait for layout recalc
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
        await new Promise<void>((r) => setTimeout(r, 80))

        // Arabic stays joined in the picture: html2canvasSafe fixes the copy it draws (never the invoice on screen)

        const renderHeight = Math.max(copy.scrollHeight, A4_H_PX)
        copy.style.height    = `${renderHeight}px`
        copy.style.maxHeight = `${renderHeight}px`

        const canvas = await html2canvas(copy, {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          width: A4_W_PX,
          height: renderHeight,
          windowWidth: A4_W_PX,
          windowHeight: renderHeight,
          scrollX: 0,
          scrollY: 0,
          logging: false,
        })

        // Restore original styles
        copy.style.width        = savedWidth
        copy.style.minWidth     = savedMinW
        copy.style.maxWidth     = savedMaxW
        copy.style.height       = savedHeight
        copy.style.minHeight    = savedMinH
        copy.style.maxHeight    = savedMaxH
        copy.style.position     = savedPos
        copy.style.zIndex       = savedZIdx
        copy.style.left         = savedLeft
        copy.style.top          = savedTop
        copy.style.borderRadius = savedBR
        copy.style.boxShadow    = savedShadow

        // Scale the captured canvas proportionally to fill the PDF page
        const canvasAspect = canvas.height / canvas.width
        const imgW = pdfW
        const imgH = Math.min(imgW * canvasAspect, pdfH)
        const imgData = canvas.toDataURL('image/jpeg', 0.95)

        if (i > 0) pdf.addPage()
        pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH)
      }

      const challanNo = invoice?.challanNumber?.replace(/[^A-Za-z0-9_-]/g, '_') || 'Challan'
      pdf.save(`Challan_${challanNo}.pdf`)
      setLastPdf({ blob: pdf.output('blob'), fileName: `Challan_${challanNo}`, text: invoice?.challanNumber ?? undefined })
      notify.success(L('Challan PDF downloaded successfully!', 'الفاتورة نزلت PDF!'))
    } catch (err) {
      console.error('[Challan PDF]', err)
      notify.error(L('Failed to generate PDF. Please try using the Print option instead.', 'الـ PDF ماتعملش. جرّب «اطبع» بدله.'))
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  // Double check if challan can be deleted (only if ISSUED/unpaid)
  const canDelete = invoice.status === 'ISSUED' && paid === 0
  
  // pay / edit / verify / cancel = fees:update, delete = fees:delete — the same permissions the APIs check
  const isAdmin = !['STUDENT', 'PARENT', 'GUARDIAN', 'TEACHER'].includes(role) && can('fees', 'update')
  const isStudentOrGuardian = ['STUDENT', 'PARENT', 'GUARDIAN'].includes(role)
  const isFamily = role === 'PARENT' || role === 'GUARDIAN' // S663: a parent pays through the wallet
  const canEdit = isAdmin && paid === 0 && ['ISSUED', 'OVERDUE'].includes(invoice.status)
  const openEditDialog = () => {
    setEditMonth(invoice.month)
    setEditAcademicYear(invoice.academicYear)
    setEditDueDate(invoice.dueDate.slice(0, 10))
    setEditDiscount(String(discount))
    setEditLateFee(String(lateFee))
    setEditNotes(invoice.notes || '')
    setEditItems(invoice.items.map((item) => ({ description: item.description, amount: String(item.amount) })))
    setShowEditDialog(true)
  }

  return (
    <div className="space-y-6">
      {/* Administrative Buttons (Hidden during printing) */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 p-4 bg-white rounded-xl border shadow-sm no-print">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/fees">
            <Button aria-label={L('Back', 'رجوع')} variant="outline" size="icon">
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-black text-gray-900 flex items-center gap-2">
              {L('Invoice:', 'الفاتورة:')} <span className="font-mono text-sm text-gray-500">{invoice.challanNumber}</span>
            </h1>
            <p className="text-xs text-gray-500">{isStudentOrGuardian ? L('Pay it and print it.', 'ادفعها واطبعها.') : !isAdmin ? L('See it and print it.', 'شوف الفاتورة واطبعها.') : L('Manage, record payments, and print this student fee invoice form.', 'سجّل الدفع واطبع الفاتورة.')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Collect Payment (Admin Only) */}
          {isAdmin && invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && (
            <Button onClick={() => { setPayAmount(String(balance)); setShowPayModal(true) }} className="bg-green-600 hover:bg-green-700 text-white font-bold gap-2 text-xs h-9">
              <DollarSign className="w-3.5 h-3.5" />
              {L('Collect Payment', 'تحصيل')}
            </Button>
          )}

          {isStudentOrGuardian && invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && <PayOnlineButton invoiceId={invoice.id} />}

          <InvoiceMoneyActions
            invoiceId={invoice.id}
            studentId={invoice.studentId}
            status={invoice.status}
            paidAmount={paid}
            refundedAmount={Number(invoice.refundedAmount ?? 0)}
          />

          {canEdit && (
            <Button onClick={openEditDialog} variant="outline" className="text-indigo-700 border-indigo-300 hover:bg-indigo-50 font-bold gap-2 text-xs h-9">
              <FileText className="w-3.5 h-3.5" />
              {L('Edit & Republish', 'عدّل')}
            </Button>
          )}

          {/* Verify Proof (Admin Only) */}
          {isAdmin && invoice.proofStatus === 'PENDING' && (
            <Button onClick={() => setShowVerifyModal(true)} className="bg-amber-500 hover:bg-amber-600 text-white font-bold gap-2 text-xs h-9">
              <CheckCircle className="w-3.5 h-3.5" />
              {L('Verify Uploaded Proof', 'راجع الإيصال المرفوع')}
            </Button>
          )}

          {/* Upload Proof (Student/Guardian Only) */}
          {isStudentOrGuardian && invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && invoice.proofStatus !== 'PENDING' && (
            <Button onClick={() => setShowUploadModal(true)} className="bg-blue-600 hover:bg-blue-700 text-white font-bold gap-2 text-xs h-9" data-testid="invoice-pay">
              {isFamily ? <DollarSign className="w-3.5 h-3.5" /> : <UploadCloud className="w-3.5 h-3.5" />}
              {isFamily ? L('Pay', 'ادفع') : L('Upload Receipt', 'ارفع الإيصال')}
            </Button>
          )}
          
          {isStudentOrGuardian && invoice.proofStatus === 'PENDING' && (
            <Button variant="outline" disabled className="text-amber-600 border-amber-300 font-bold gap-2 text-xs h-9">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {L('Verification Pending', 'الإيصال بيتراجع')}
            </Button>
          )}

          {/* S1050: after «نزّل PDF» a phone can send the same file on WhatsApp */}
          <SharePdfButton pdf={lastPdf} className="text-xs h-9" />

          {/* owner 21/11: the main money action stays in sight; print / download / cancel / delete go in one menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="text-slate-700 border-slate-300 font-bold gap-2 text-xs h-9">
                <MoreHorizontal className="w-3.5 h-3.5" /> {L('Print & more', 'طباعة والمزيد')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handlePrint}><Printer className="w-3.5 h-3.5 me-2" />{L('Print', 'اطبع')}</DropdownMenuItem>
              <DropdownMenuItem disabled={isDownloadingPdf} onClick={handleDownloadPdf}><Download className="w-3.5 h-3.5 me-2" />{L('Download PDF', 'نزّل PDF')}</DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={`/dashboard/fees/${id}/download`}><FileText className="w-3.5 h-3.5 me-2" />{L('Other download layouts', 'أشكال تنزيل تانية')}</Link></DropdownMenuItem>
              {isAdmin && invoice.status !== 'CANCELLED' && invoice.status !== 'PAID' && (
                <DropdownMenuItem
                  className="text-amber-700"
                  disabled={cancelMutation.isPending}
                  onClick={async () => { if ((await ask(L('Are you sure you want to cancel this fee invoice?', 'متأكد إنك عايز تلغي الفاتورة دي؟')))) cancelMutation.mutate() }}
                >
                  <Ban className="w-3.5 h-3.5 me-2" />{L('Cancel invoice', 'إلغاء الفاتورة')}
                </DropdownMenuItem>
              )}
              {can('fees', 'delete') && canDelete && (
                <DropdownMenuItem
                  className="text-red-600"
                  disabled={deleteMutation.isPending}
                  onClick={async () => { if ((await ask(L('Are you sure you want to permanently delete this unpaid fee invoice?', 'متأكد إنك عايز تمسح الفاتورة دي نهائي؟')))) deleteMutation.mutate() }}
                >
                  <Trash2 className="w-3.5 h-3.5 me-2" />{L('Delete invoice', 'امسح الفاتورة')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Batch B (owner 5/12): the instalment parts (only invoices of groups that allow instalments have them) */}
      <InstallmentsPanel invoiceId={invoice.id} canEdit={can('fees', 'update') && !isStudentOrGuardian} />

      {/* Payment Proof Status Card (visible when proof has been uploaded) */}
      {(invoice.proofUrl || invoice.proofStatus) && (
        <div className="no-print bg-white rounded-2xl border shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UploadCloud className="w-4 h-4 text-blue-500" />
              {L('Payment Proof Status', 'حالة الإيصال')}
            </h2>
            <span className={`inline-flex items-center text-xs px-2.5 py-1 rounded-full font-bold border ${
              invoice.proofStatus === 'APPROVED'
                ? 'bg-green-100 text-green-700 border-green-200'
                : invoice.proofStatus === 'REJECTED'
                  ? 'bg-red-100 text-red-700 border-red-200'
                  : 'bg-amber-100 text-amber-700 border-amber-200'
            }`}>
              {invoice.proofStatus === 'APPROVED' && <CheckCircle className="w-3 h-3 mr-1" />}
              {invoice.proofStatus === 'REJECTED' && <AlertTriangle className="w-3 h-3 mr-1" />}
              {invoice.proofStatus === 'PENDING' && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}
              {invoice.proofStatus ?? 'UNKNOWN'}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-[300px_1fr]">
            {/* Proof Image */}
            {invoice.proofUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={invoice.proofUrl}
                  alt={L('Payment proof', 'إيصال الدفع')}
                  className="w-full h-48 object-contain cursor-pointer hover:scale-105 transition-transform"
                  onClick={() => window.open(invoice.proofUrl!, '_blank')}
                />
                <div className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => window.open(invoice.proofUrl!, '_blank')}
                    className="text-xs text-blue-600 hover:underline font-medium"
                  >
                    {L('Click to view full size →', 'دوس علشان تشوفه كبير ←')}
                  </button>
                </div>
              </div>
            )}

            {/* Proof Details */}
            <div className="space-y-3">
              {invoice.proofRemarks && (
                <div className={`rounded-xl p-3 border text-sm ${
                  invoice.proofStatus === 'REJECTED'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <p className="font-semibold text-xs uppercase tracking-wide mb-1">
                    {invoice.proofStatus === 'REJECTED' ? L('Rejection Reason', 'سبب الرفض') : L('Remarks', 'ملاحظات')}
                  </p>
                  <p>{invoice.proofRemarks}</p>
                </div>
              )}

              {invoice.proofStatus === 'APPROVED' && (
                <div className="rounded-xl bg-green-50 border border-green-200 p-3 text-sm text-green-800">
                  <p className="font-semibold">{L('✓ This payment proof has been verified and accepted by the accounts team.', '✓ الإيصال ده اتراجع واتقبل من الحسابات.')}</p>
                </div>
              )}

              {invoice.proofStatus === 'PENDING' && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
                  <p className="font-semibold">{L('⏳ Your proof is under review by the accounts team. You will be notified once verified.', '⏳ إيصالك بيتراجع من الحسابات، وهيوصلك إشعار أول ما يتراجع.')}</p>
                </div>
              )}

              {invoice.proofStatus === 'REJECTED' && isStudentOrGuardian && invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && (
                <Button
                  onClick={() => setShowUploadModal(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white gap-2 mt-2"
                >
                  <UploadCloud className="w-4 h-4" />
                  {L('Re-upload Corrected Receipt', 'ارفع الإيصال الصح تاني')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {(invoice.payments?.length ?? 0) > 0 && (
        <div className="print:hidden rounded-xl border border-slate-200 bg-white p-4">
          <p className="mb-2 text-sm font-semibold text-slate-800">{L('Payments & receipts', 'المدفوعات والإيصالات')}</p>
          <div className="space-y-1">
            {invoice.payments!.map((pm) => (
              <div key={pm.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 px-3 py-2 text-sm">
                <span>
                  {new Date(pm.paymentDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo' })} · {egp(pm.amount)} · {walletNote(pm.paymentMethod)}
                  {pm.status !== 'COMPLETED' && <span className="ml-1 text-xs text-red-600">({statusName(pm.status)})</span>}
                </span>
                <Link href={`/receipts/${pm.id}`} className="text-sm font-medium text-blue-600 hover:underline">
                  {L('Receipt', 'إيصال')} {pm.receiptNumber ?? ''}
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* S67 (29/11): on a phone the key facts first (the printable copies stay below, each fitting the screen) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 md:hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-slate-900">{invoice.student.firstName} {invoice.student.lastName}</p>
            <p className="text-xs text-slate-500">{invoice.student.registrationNumber}{invoice.month ? ` · ${L(invoice.month, cycleLabel(invoice.month, 'ar'))}` : ''}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${invoice.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : invoice.status === 'CANCELLED' ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'}`}>{invoiceStatusText(invoice.status, locale === 'ar' ? 'ar' : 'en')}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 p-2"><p className="text-[11px] text-slate-500">{L('Total', 'المطلوب')}</p><p className="text-sm font-bold text-slate-900">{total.toLocaleString('en-US')}</p></div>
          <div className="rounded-xl bg-slate-50 p-2"><p className="text-[11px] text-slate-500">{L('Paid', 'اتدفع')}</p><p className="text-sm font-bold text-emerald-700">{paid.toLocaleString('en-US')}</p></div>
          <div className={`rounded-xl p-2 ${balance > 0 ? 'bg-rose-50' : 'bg-slate-50'}`}><p className="text-[11px] text-slate-500">{L('Left', 'الباقي')}</p><p className={`text-sm font-bold ${balance > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{balance.toLocaleString('en-US')}</p></div>
        </div>
        {nextPart && nextPart.left + 0.009 < balance ? <p className="mt-2 text-xs text-slate-500" data-testid="next-part">{L('Next instalment', 'القسط الجاي')}: <b className="text-slate-900">{egp(nextPart.left)}</b> {L('by', 'لحد')} {fmtDate(nextPart.dueDate)}</p>
        : invoice.dueDate && <p className="mt-2 text-xs text-slate-500">{L('Pay by', 'آخر ميعاد للدفع')}: {new Date(invoice.dueDate).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>}
        <button type="button" onClick={() => setShowCopies((v) => !v)} className="mt-3 h-10 w-full rounded-xl border border-slate-200 text-sm font-medium text-slate-700 transition active:scale-[0.98]">
          {showCopies ? L('Hide the printable copies', 'اقفل نسخ الطباعة') : L('Show the printable copies', 'اعرض نسخ الطباعة')}
        </button>
      </div>

      {/* Main printable slip container */}
      {/* We display a triplicate challan: 1. Bank Copy, 2. Office Copy, 3. Student Copy */}
      {/* 7-ج (29/11): on a phone each copy fits the screen like a receipt (no 900 px minimum); the PDF sets its own width */}
      <div id="challan-container" className={`triplicate-container ${showCopies ? 'grid' : 'max-md:hidden md:grid'} print:!grid grid-cols-1 xl:grid-cols-3 gap-6 p-1 bg-white rounded-xl min-w-0 md:min-w-[900px] xl:min-w-0`} style={{ padding: '20px' }}>
        
        {/* Render Bank, Office, and Student copies */}
        {(['BANK COPY', 'OFFICE COPY', 'STUDENT COPY'] as const).map((copyType) => (
          <div key={copyType} className="bg-white p-5 border border-gray-300 rounded-lg shadow-sm font-sans relative flex flex-col justify-between min-h-[600px] w-full text-black">
            
            {/* Slip Header */}
            <div className="space-y-2 pb-3 border-b-2 border-dashed border-gray-400">
              <div className="text-center">
                <h2 className="text-sm font-black uppercase tracking-wider text-blue-900">TechNova</h2>
                <p className="text-[9px] text-gray-500 tracking-tight">{invoice.classSection?.campus?.address || invoice.student.campus.address || invoice.classSection?.campus?.name || invoice.student.campus.name}</p>
                <div className="mt-1 inline-block bg-blue-100 border border-blue-300 text-blue-800 text-[8px] font-black px-2 py-0.5 rounded">
                  {copyType === 'BANK COPY' ? L('BANK COPY', 'نسخة البنك') : copyType === 'OFFICE COPY' ? L('OFFICE COPY', 'نسخة المكتب') : L('STUDENT COPY', 'نسخة الطالب')}
                </div>
              </div>
            </div>

            {/* Challan Meta Info */}
            <div className="grid grid-cols-2 gap-2 text-[10px] py-3 border-b">
              <div className="space-y-0.5">
                <p className="text-gray-500">{L('Challan Number:', 'رقم الفاتورة:')}</p>
                <p className="font-mono font-bold text-gray-900">{invoice.challanNumber}</p>
              </div>
              <div className="space-y-0.5 text-right">
                <p className="text-gray-500">{L('Period/Month:', 'عن:')}</p>
                <p className="font-bold text-gray-900">{L(invoice.month, cycleLabel(invoice.month, 'ar'))}</p>
              </div>
              <div className="space-y-0.5">
                <p className="text-gray-500">{L('Issue Date:', 'تاريخ الفاتورة:')}</p>
                <p className="font-bold text-gray-900">{new Date(invoice.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
              </div>
              <div className="space-y-0.5 text-right">
                <p className="text-red-600 font-bold text-[9px]">{L('Due Date:', 'ميعاد الدفع:')}</p>
                <p className="font-bold text-red-600">{dueDateDisplay}</p>
              </div>
            </div>

            {/* Student Info Box */}
            <div className="bg-gray-50 border p-2.5 rounded-md text-[10px] space-y-1 my-3">
              <div className="grid grid-cols-2">
                <p className="text-gray-500">{L('Reg Number:', 'رقم القيد:')}</p>
                <p className="font-bold text-right">{invoice.student.registrationNumber}</p>
              </div>
              <div className="grid grid-cols-2">
                <p className="text-gray-500">{L('Student Name:', 'اسم الطالب:')}</p>
                <p className="font-bold text-right break-words min-w-0">{invoice.student.firstName} {invoice.student.lastName}</p>
              </div>
              <div className="grid grid-cols-2">
                <p className="text-gray-500">{L('Campus:', 'الفرع:')}</p>
                <p className="font-medium text-right break-words min-w-0">{invoice.student.campus.name}</p>
              </div>
              <div className="grid grid-cols-2">
                <p className="text-gray-500">{L('Class / Section:', 'الجروب:')}</p>
                <p className="font-medium text-right break-words min-w-0">{classSectionDisplay}</p>
              </div>
              {enrolledShiftName && (
                <div className="grid grid-cols-2">
                  <p className="text-gray-500">{L('Shift:', 'الفترة:')}</p>
                  <p className="font-medium text-right truncate">{enrolledShiftName}</p>
                </div>
              )}
            </div>

            {(admissionFee > 0 || courseFee > 0) && (
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-[10px] mb-3 space-y-2">
                <div className="font-semibold uppercase tracking-[0.08em] text-slate-700 text-[10px]">{L('Academic Fee Breakdown', 'تفاصيل الرسوم')}</div>
                {admissionFee > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>{L('Admission Fee', 'رسوم التسجيل')}</span>
                    <span className="font-mono">{egp(admissionFee)}</span>
                  </div>
                )}
                {courseFee > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>{L('Course Fee', 'رسوم الكورس')}</span>
                    <span className="font-mono">{egp(courseFee)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <span>{L('Total Academic Fee', 'إجمالي الرسوم')}</span>
                  <span className="font-mono">{egp(academicFeeTotal)}</span>
                </div>
              </div>
            )}

            {/* Fees Items list */}
            <div className="flex-grow space-y-2">
              <div className="border-b pb-1 text-[9px] font-bold text-gray-500 flex justify-between">
                <span>{L('Fee Description', 'البيان')}</span>
                <span>{L('Amount (EGP)', 'المبلغ (ج.م)')}</span>
              </div>
              <div className="space-y-1 text-[10px]">
                {!invoice.items.length && (
                  <div className="flex justify-between text-gray-700">
                    <span className="truncate pe-2">{L(invoice.month, cycleLabel(invoice.month, 'ar'))}</span>
                    <span className="font-mono">{egp(subtotal)}</span>
                  </div>
                )}
                {invoice.items.map((item) => (
                  <div key={item.id} className="flex justify-between text-gray-700">
                    <span className="truncate pr-2">{item.description}</span>
                    <span className="font-mono">{egp(Number(item.amount))}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Totals Summary */}
            <div className="border-t pt-2 mt-4 space-y-1 text-[10px]">
              <div className="flex justify-between text-gray-500 text-[9px]">
                <span>{L('Subtotal:', 'الإجمالي قبل الخصم:')}</span>
                <span className="font-mono">{egp(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-green-700 text-[9px]">
                  <span>{L('Discount:', 'الخصم:')}</span>
                  <span className="font-mono">- {egp(discount)}</span>
                </div>
              )}
              {discount > 0 && (invoice.discountLines?.length ?? 0) > 1 && (
                <div className="pl-2 text-green-700 text-[8px]">
                  {invoice.discountLines!.map((l) => (
                    <div key={l.label} className="flex justify-between"><span>· {l.label}</span><span className="font-mono">- {l.amount.toLocaleString('en-US')}</span></div>
                  ))}
                </div>
              )}
              {lateFee > 0 && (
                <div className="flex justify-between text-red-600 text-[9px] font-bold">
                  <span>{L('⚠ Late Fee / Penalty:', '⚠ غرامة تأخير:')}</span>
                  <span className="font-mono">+ {egp(lateFee)}</span>
                </div>
              )}
              <div className="flex justify-between font-extrabold text-[11px] text-blue-900 border-t-2 border-blue-200 pt-1.5 mt-1 bg-blue-50 px-1 py-0.5 rounded">
                <span>{L('Grand Total:', 'الإجمالي:')}</span>
                <span className="font-mono">{egp(total)}</span>
              </div>
              <div className="flex justify-between text-[9px] text-green-800 font-medium">
                <span>{L('Paid Amount:', 'المدفوع:')}</span>
                <span className="font-mono">{egp(paid)}</span>
              </div>
              {balance > 0 && (
                <div className="flex justify-between text-[9px] text-red-700 font-extrabold bg-red-50 px-1 py-0.5 rounded mt-0.5">
                  <span>{L('Outstanding Balance:', 'الباقي:')}</span>
                  <span className="font-mono">{egp(balance)}</span>
                </div>
              )}
            </div>

            {/* Note & Policy terms */}
            <div className="mt-4 pt-3 border-t text-[8px] text-gray-500 leading-tight space-y-1">
              <p className="font-bold text-gray-700 mb-2">{L('Deposit Instructions:', 'طريقة الدفع:')}</p>
              {renderBankAccountsTable(invoice.bankAccounts || '')}
              {/* 2026-10-24: the template's late fine (100/day) and "non-refundable" lines were removed — TechNova has no
                  late fines and refunds follow each group's rules. */}
              <p>{L('1. Please verify details before deposit and write the student\'s name in the transfer note.', '1. راجع البيانات قبل التحويل واكتب اسم الطالب في الملاحظة.')}</p>
              <p>{L('2. Refunds follow the group rules and TechNova\'s refund policy.', '2. الاسترداد حسب قواعد الجروب وسياسة الاسترداد.')}</p>
            </div>

            {/* Signature Area */}
            <div className="pt-6 mt-4 border-t border-dashed flex justify-between items-end text-[9px] text-gray-400">
              <div className="w-24 text-center">
                <div className="h-6 border-b border-gray-300"></div>
                <span className="mt-1 block">{L('Depositor Sign', 'توقيع الدافع')}</span>
              </div>
              <div className="w-24 text-center">
                <div className="h-6 border-b border-gray-300"></div>
                <span className="mt-1 block">{L('Officer / Cashier', 'الموظف')}</span>
              </div>
            </div>

          </div>
        ))}
      </div>

      {/* Collect Payment Dialog */}
      <Dialog open={showPayModal} onOpenChange={setShowPayModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-green-600" />
              {L('Collect Invoice Payment', 'تحصيل الفاتورة')}
            </DialogTitle>
            <DialogDescription>
              {L('Challan:', 'الفاتورة:')} <span className="font-mono font-bold">{invoice.challanNumber}</span>
              <br />
              {L('Student:', 'الطالب:')} <span className="font-medium">{invoice.student.firstName} {invoice.student.lastName}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-2">
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="p-3">
                <p className="text-xs text-blue-600 font-medium">{L('Total Balance', 'الإجمالي')}</p>
                <p className="text-lg font-bold text-blue-800">{egp(balance)}</p>
              </CardContent>
            </Card>
            <Card className="bg-green-50 border-green-200">
              <CardContent className="p-3">
                <p className="text-xs text-green-600 font-medium">{L('Paid Amount', 'المدفوع')}</p>
                <p className="text-lg font-bold text-green-800">{egp(paid)}</p>
              </CardContent>
            </Card>
          </div>

          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="space-y-1.5">
              <Label>{L('Payment Amount (EGP)', 'المبلغ (ج.م)')}</Label>
              <Input
                type="number"
                placeholder={L(`Outstanding: ${balance}`, `المتبقي: ${balance}`)}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                min={1}
                max={balance}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>{L('Payment Method', 'طريقة الدفع')}</Label>
              <PaymentMethodSelect value={payMethod} onValueChange={setPayMethod} />
            </div>
            {payMethod !== 'Cash' && (
              <div className="space-y-1.5">
                <Label>{L('Transaction / Reference ID', 'رقم العملية')}</Label>
                <Input
                  placeholder={L('Bank reference number', 'رقم العملية')}
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                />
                <ReceiptRepeat invoiceId={invoice.id} typed={transactionId} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>{L('Remarks (optional)', 'ملاحظات (اختياري)')}</Label>
              <Input
                placeholder={L('Remarks...', 'ملاحظات…')}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)} maxLength={500}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowPayModal(false)} disabled={isRecording}>
                {L('Cancel', 'إلغاء')}
              </Button>
              <Button type="submit" disabled={isRecording} className="bg-green-600 hover:bg-green-700 text-white font-bold">
                {isRecording ? L('Processing...', 'بيتعمل…') : L('Record payment (top up & pay)', 'سجّل الدفع')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Safe correction flow: only issued/overdue invoices with no payment can
          be edited. The server revalidates this rule and recalculates totals. */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{L('Edit & Republish Challan', 'عدّل الفاتورة')}</DialogTitle>
            <DialogDescription>
              {L('Correct the period, line items, or notes before any payment is recorded. Official payment instructions remain unchanged.', 'صلّح الشهر أو البنود أو الملاحظات قبل أي دفع. طريقة الدفع الرسمية بتفضل زي ما هي.')}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); editMutation.mutate() }} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label>{L('Month', 'الشهر')}</Label><Input value={editMonth} onChange={(e) => setEditMonth(e.target.value)} required /></div>
              <div className="hidden"><Label>{L('Academic Year', 'السنة الدراسية')}</Label><Input value={editAcademicYear} onChange={(e) => setEditAcademicYear(e.target.value)} required /></div>
              <div className="space-y-1.5"><Label>{L('Due Date', 'ميعاد الدفع')}</Label><DateInput value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} required /></div>
            </div>
            <div className="space-y-2">
              <Label>{L('Fee Items', 'البنود')}</Label>
              {editItems.map((item, index) => (
                <div key={index} className="grid grid-cols-[1fr_140px_auto] gap-2">
                  <Input value={item.description} onChange={(e) => setEditItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, description: e.target.value } : row))} required />
                  <Input type="number" min="0.01" step="0.01" value={item.amount} onChange={(e) => setEditItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, amount: e.target.value } : row))} required />
                  <Button aria-label={L('Delete', 'امسح')} type="button" variant="outline" size="icon" disabled={editItems.length === 1} onClick={() => setEditItems((current) => current.filter((_, rowIndex) => rowIndex !== index))}><Trash2 className="w-4 h-4" /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setEditItems((current) => [...current, { description: '', amount: '' }])}>{L('Add fee item', 'ضيف بند')}</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>{L('Discount (EGP)', 'الخصم (ج.م)')}</Label><Input type="number" min="0" step="0.01" value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>{L('Late Fee (EGP)', 'غرامة تأخير (ج.م)')}</Label><Input type="number" min="0" step="0.01" value={editLateFee} onChange={(e) => setEditLateFee(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>{L('Notes', 'ملاحظات')}</Label><Input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} maxLength={500} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowEditDialog(false)} disabled={editMutation.isPending}>{L('Cancel', 'إلغاء')}</Button>
              <Button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white" disabled={editMutation.isPending || editItems.some((item) => !item.description.trim() || Number(item.amount) <= 0)}>{editMutation.isPending ? L('Saving…', 'بيحفظ…') : L('Save & Republish', 'احفظ')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PayInvoiceSheet open={showUploadModal && isFamily} onOpenChange={setShowUploadModal}
        invoice={{ id: invoice.id, challanNumber: invoice.challanNumber, totalAmount: invoice.totalAmount, paidAmount: invoice.paidAmount, studentId: invoice.studentId }} />
      <PaymentProofUploadModal
        open={showUploadModal && !isFamily}
        onOpenChange={setShowUploadModal}
        invoice={invoice}
        uploadEndpoint={`/api/fees/${invoice.id}/proof`}
        successMessage="Payment proof submitted successfully!"
        successQueryKeys={[['fee-invoice', id], ['fees']]}
      />

      {/* Verify Proof Dialog */}
      <Dialog open={showVerifyModal} onOpenChange={setShowVerifyModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-amber-500" />
              {L('Verify Uploaded Proof', 'راجع الإيصال المرفوع')}
            </DialogTitle>
            <DialogDescription>
              {L('Review the student\'s payment receipt before approving.', 'راجع إيصال الدفع قبل ما توافق.')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="bg-gray-100 p-2 rounded-lg border flex justify-center max-h-[300px] overflow-hidden">
              {invoice.proofUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={invoice.proofUrl} alt={L('Payment Proof', 'إيصال الدفع')} className="object-contain w-full h-full" />
              ) : (
                <div className="p-8 text-gray-400 flex flex-col items-center">
                  <Ban className="w-8 h-8 mb-2 opacity-50" />
                  <p>{L('No valid image provided', 'مفيش صورة')}</p>
                </div>
              )}
            </div>
            {invoice.proofUrl && <ReceiptRepeat invoiceId={invoice.id} />}
            {invoice.proofRemarks && (
              <div className="bg-amber-50 border border-amber-100 p-3 rounded-lg text-sm text-amber-900">
                <strong>{L('Student Note:', 'ملاحظة ولي الأمر:')}</strong> {invoice.proofRemarks}
              </div>
            )}
            
            <form onSubmit={handleVerifyProof} className="space-y-4">
              <div className="space-y-1.5">
                <Label>{L('Action', 'القرار')}</Label>
                <Select value={verifyAction} onValueChange={(val: 'APPROVE'|'REJECT') => setVerifyAction(val)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="APPROVE">{L('Approve & Mark Paid', 'وافق وسجّل الدفع')}</SelectItem>
                    <SelectItem value="REJECT">{L('Reject Upload', 'ارفض الإيصال')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {verifyAction === 'APPROVE' && (
                <div className="space-y-1.5">
                  <Label>{L('Verified Paid Amount (EGP)', 'المبلغ اللي وصل فعلًا (ج.م)')}</Label>
                  <Input
                    type="number"
                    placeholder={L(`Remaining: ${balance}`, `المتبقي: ${balance}`)}
                    value={verifyPaidAmount}
                    onChange={(e) => setVerifyPaidAmount(e.target.value)}
                    min={1}
                    max={balance}
                  />
                  <p className="text-[11px] text-slate-500">{Number(invoice.proofDeclaredAmount ?? 0) > 0 ? L(`The parent wrote ${Number(invoice.proofDeclaredAmount)} EGP — leave it blank to use it.`, `ولي الأمر كتب ${Number(invoice.proofDeclaredAmount)} ج.م — سيبه فاضي ويتاخد.`) : L('Required: the parent wrote no amount — write what is on the receipt.', 'لازم: ولي الأمر ماكتبش مبلغ — اكتب اللي في الإيصال.')}</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>{L('Admin Remarks', 'ملاحظات الموظف')} {verifyAction === 'REJECT' && <span className="text-red-500">*</span>}</Label>
                <Input
                  placeholder={verifyAction === 'REJECT' ? L('Reason for rejection (Required)', 'سبب الرفض (لازم)') : L('Optional notes...', 'ملاحظات (اختياري)…')}
                  value={verifyRemarks}
                  onChange={(e) => setVerifyRemarks(e.target.value)} maxLength={500}
                  required={verifyAction === 'REJECT'}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setShowVerifyModal(false)} disabled={isVerifying}>{L('Cancel', 'إلغاء')}</Button>
                <Button 
                  type="submit" 
                  disabled={isVerifying} 
                  className={verifyAction === 'APPROVE' ? 'bg-green-600 hover:bg-green-700 text-white font-bold' : 'bg-red-600 hover:bg-red-700 text-white font-bold'}
                >
                  {isVerifying ? L('Processing...', 'بيتعمل…') : verifyAction === 'APPROVE' ? L('Confirm Approval', 'أكّد الموافقة') : L('Confirm Rejection', 'أكّد الرفض')}
                </Button>
              </DialogFooter>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Global CSS to style printing layouts */}
      <style jsx global>{`
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
          .triplicate-container {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            background: transparent !important;
            padding: 0 !important;
            gap: 15px !important;
            min-width: 100% !important;
            box-shadow: none !important;
          }
          .triplicate-container > div {
            border: 1px solid #000 !important;
            box-shadow: none !important;
            padding: 10px !important;
            border-radius: 4px !important;
            font-size: 9px !important;
          }
        }
      `}</style>
    </div>
  )
}
