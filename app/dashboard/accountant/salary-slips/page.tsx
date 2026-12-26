'use client'

import { useState, useMemo, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import type { Payable } from '@/lib/salaries/people'
import { roleName } from '@/lib/i18n/roles'
import { formatCurrency } from '@/lib/utils'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Banknote, Plus, Search, X, Download, ChevronDown, ChevronUp, Loader2, FileText } from 'lucide-react'
import { notify } from '@/lib/notify'
import { motion, AnimatePresence } from 'framer-motion'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { DateInput } from '@/components/ui/date-input'
import { walletNote } from '@/components/wallet/WalletLedger'
import { slipLinesFromStatement, monthBounds } from '@/lib/teachers/pay-statement-calc'
import type { PayStatement } from '@/lib/teachers/pay-statement'

// ─── Types ────────────────────────────────────────────────────────────────────

interface SalarySlip {
  id: string
  employeeId: string
  employeeName: string
  employeeRole: string
  employeeNumber: string | null
  designation: string | null
  month: string
  salaryPeriodStart: string
  salaryPeriodEnd: string
  basicSalary: number
  overtimeAmount: number
  lunchDues: number
  totalAdditions: number
  totalDeductions: number
  netSalary: number
  bankName: string | null
  accountNumber: string | null
  paymentSource: string
  customFields: Array<{ label: string; value: number; isDeduction: boolean }> | null
  notes: string | null
  status: string
  approvalStatus?: string
  paidFrom?: string | null
  receivedAt?: string | null
  issuedById?: string | null
  approvedById?: string | null
  createdAt: string
}

interface CustomField {
  label: string
  value: number
  isDeduction: boolean
}

// ─── Issue Slip Form ──────────────────────────────────────────────────────────

/** 2026-10-26: a slip filled from the instructor pay statement (?statementTeacher=&statementMonth=YYYY-MM&statementCampus=&statementGroup=) */
interface StatementPreset { teacher: string; month: string; campusId?: string | null; groupId?: string | null }
const monthText = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function IssueSlipModal({ onClose, onSuccess, preset }: { onClose: () => void; onSuccess: () => void; preset?: StatementPreset | null }) {
  const [search, setSearch] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null)
  const [basicSalary, setBasicSalary] = useState('')
  const [overtime, setOvertime] = useState('0')
  const [lunchDues, setLunchDues] = useState('0')
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return `${d.toLocaleString('default', { month: 'long' })} ${d.getFullYear()}`
  })
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  })
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date()
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`
  })
  const [paymentSource, setPaymentSource] = useState<'Cash' | 'Bank Transfer' | 'Cheque'>('Cash')
  const [bankName, setBankName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [customFields, setCustomFields] = useState<CustomField[]>([])
  const [submitting, setSubmitting] = useState(false)

  // S2676: every staff member, not only instructors (id = the instructor id when they teach, userId = the account)
  const { data: people, isLoading: empLoading } = useQuery({ queryKey: ['payable-people'], queryFn: () => fetchApi<Payable[]>('/api/salaries?getStaff=true') })
  const wanted = search.trim().toLowerCase()
  const employees = (people ?? [])
    .filter((e) => !wanted || `${e.name} ${e.designation ?? ''} ${e.employeeNumber ?? ''} ${roleName(e.role, 'ar')} ${roleName(e.role, 'en')}`.toLowerCase().includes(wanted))
    .map((e) => ({ id: e.teacherId ?? e.id, teacherId: e.teacherId, userId: e.id, firstName: e.name, lastName: '', designation: `${e.designation ?? roleName(e.role, L('en', 'ar') === 'ar' ? 'ar' : 'en')}${e.left ? L(' — left', ' — ساب الشغل') : ''}`, employeeId: e.employeeNumber ?? '', salary: e.salary }))

  const addCustomField = () => setCustomFields(f => [...f, { label: '', value: 0, isDeduction: false }])
  const removeCustomField = (i: number) => setCustomFields(f => f.filter((_, idx) => idx !== i))
  const updateCF = (i: number, key: keyof CustomField, val: any) =>
    setCustomFields(f => f.map((cf, idx) => idx === i ? { ...cf, [key]: val } : cf))

  const [isPullingGroupPay, setIsPullingGroupPay] = useState(false)
  // 2026-10-26: the group pay comes from the instructor pay statement of the slip's month (calendar month)
  const statementMonth = periodStart.slice(0, 7)
  const applyStatement = (st: PayStatement) => {
    const lines = slipLinesFromStatement(st.groups, st.general)
    if (!lines.length) { notify.error(L('Nothing to pay this instructor in this month', 'مفيش أجر للمدرب ده في الشهر ده')); return false }
    setCustomFields((f) => [...f.filter((x) => x.label.trim() || Number(x.value)), ...lines])
    notify.success(L(`Added ${lines.length} line(s) from the pay statement — review before saving`, `اتضاف ${lines.length} بند من كشف الأجر — راجعهم قبل الحفظ`))
    return true
  }
  const pullInGroupPay = async () => {
    const teacherId = selectedEmployee?.teacherId
    if (!teacherId) return
    setIsPullingGroupPay(true)
    try {
      applyStatement(await fetchApi<PayStatement>(`/api/teachers/${teacherId}/pay-statement?month=${statementMonth}`))
    } catch (err: any) {
      notify.error(err?.message ?? L('Failed to fetch group pay', 'حساب الجروبات ماجاش'))
    } finally {
      setIsPullingGroupPay(false)
    }
  }
  // opened from the statement page: pick the instructor, the month and fill the lines once
  const [presetDone, setPresetDone] = useState(false)
  useEffect(() => {
    if (!preset || presetDone) return
    setPresetDone(true)
    const b = monthBounds(preset.month)
    if (b) {
      setMonth(monthText(preset.month))
      setPeriodStart(b.from.toISOString().slice(0, 10))
      setPeriodEnd(new Date(b.to.getTime() - 86_400_000).toISOString().slice(0, 10))
    }
    if (!basicSalary) setBasicSalary('0')
    const q = `month=${preset.month}${preset.campusId ? `&campusId=${preset.campusId}` : ''}${preset.groupId ? `&groupId=${preset.groupId}` : ''}`
    fetchApi<PayStatement>(`/api/teachers/${preset.teacher}/pay-statement?${q}`)
      .then((st) => {
        setSelectedEmployee({ id: st.teacher.id, teacherId: st.teacher.id, userId: st.teacher.userId, firstName: st.teacher.name, lastName: '', employeeId: st.teacher.employeeId, designation: L('Instructor', 'مدرب') })
        applyStatement(st)
      })
      .catch((e: Error) => notify.error(e.message))
  }, [preset, presetDone]) // eslint-disable-line react-hooks/exhaustive-deps

  const additions = Number(basicSalary || 0) + Number(overtime || 0) +
    customFields.filter(cf => !cf.isDeduction).reduce((s, cf) => s + Number(cf.value), 0)
  const deductions = Number(lunchDues || 0) +
    customFields.filter(cf => cf.isDeduction).reduce((s, cf) => s + Number(cf.value), 0)
  const net = additions - deductions

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmployee) { notify.error(L('Select an employee first', 'اختار موظف الأول')); return }
    // basic salary may be 0 (instructors paid per session); the slip just must not be empty
    if (Number(basicSalary || 0) < 0) { notify.error(L('Basic salary cannot be negative', 'المرتب الأساسي مايبقاش بالسالب')); return }
    if (additions <= 0) { notify.error(L('The slip is empty: add a basic salary or the group pay', 'القسيمة فاضية: اكتب مرتب أساسي أو هات أجر الجروبات')); return }
    setSubmitting(true)
    try {
      await fetchApi('/api/accountant/salary-slips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: selectedEmployee.userId ?? selectedEmployee.id,
          month, salaryPeriodStart: `${periodStart}T00:00:00.000Z`,
          salaryPeriodEnd: `${periodEnd}T23:59:59.000Z`,
          basicSalary: Number(basicSalary), overtimeAmount: Number(overtime),
          lunchDues: Number(lunchDues), paymentSource,
          bankName: bankName || null, accountNumber: accountNumber || null,
          notes: notes || undefined,
          customFields: customFields.length > 0 ? customFields : null,
        }),
      })
      notify.success(L('Salary slip issued successfully', 'القسيمة اتطلعت'))
      onSuccess()
    } catch (err: any) {
      notify.error(err?.message ?? L('Failed to issue salary slip', 'قسيمة المرتب ماطلعتش'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm p-0 sm:items-center sm:p-4">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0">
        <div className="flex items-center justify-between px-6 py-4 border-b bg-gradient-to-r from-indigo-600 to-blue-600 text-white">
          <h2 className="font-black text-lg">{L('Issue Salary Slip', 'اطلع قسيمة مرتب')}</h2>
          <button aria-label={L('Close', 'اقفل')} onClick={onClose} className="hover:opacity-70"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-6 space-y-5">
          {/* Employee search */}
          <div>
            <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Employee', 'الموظف')}</label>
            {!selectedEmployee ? (
              <div className="space-y-2">
                <Input placeholder={L('Search by name…', 'دوّر بالاسم…')} value={search} onChange={e => setSearch(e.target.value)} className="h-9" />
                {empLoading && <p className="text-xs text-gray-400">{L('Searching…', 'بيدوّر…')}</p>}
                {employees.length > 0 && (
                  <div className="border rounded-xl divide-y max-h-36 overflow-y-auto">
                    {employees.map((emp: any) => (
                      <button key={emp.id} type="button" onClick={() => { setSelectedEmployee(emp); if (emp.salary > 0) setBasicSalary(String(emp.salary)); setSearch('') }}
                        className="w-full text-left px-3 py-2 hover:bg-indigo-50 transition-colors flex justify-between items-center">
                        <div>
                          <p className="text-sm font-bold">{emp.firstName} {emp.lastName}</p>
                          <p className="text-xs text-gray-400">{emp.designation} · {emp.employeeId}</p>
                        </div>
                        <span className="text-xs font-mono bg-gray-100 px-2 py-0.5 rounded">{emp.employeeId}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
                <div>
                  <p className="font-black text-sm text-indigo-900">{selectedEmployee.firstName} {selectedEmployee.lastName}</p>
                  <p className="text-xs text-indigo-600">{selectedEmployee.designation} · {selectedEmployee.employeeId}</p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedEmployee(null)}>{L('Change', 'تغيير')}</Button>
              </div>
            )}
          </div>

          {/* Month & Period */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Month', 'الشهر')}</label>
              <Input value={month} onChange={e => setMonth(e.target.value)} placeholder={L('June 2026', 'يونيو 2026')} className="h-9 text-sm" />
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Period Start', 'بداية الفترة')}</label>
              <DateInput value={periodStart} onChange={e => setPeriodStart(e.target.value)} className="h-9 text-sm" />
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Period End', 'نهاية الفترة')}</label>
              <DateInput value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} className="h-9 text-sm" />
            </div>
          </div>

          {/* Salary components */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Basic Salary (EGP)*', 'المرتب الأساسي (ج.م)*')}</label>
              <Input type="number" value={basicSalary} onChange={e => setBasicSalary(e.target.value)} min={0} placeholder="0" className="h-9 text-sm" />
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Overtime (EGP)', 'إضافي (ج.م)')}</label>
              <Input type="number" value={overtime} onChange={e => setOvertime(e.target.value)} min={0} className="h-9 text-sm" />
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Lunch Dues (EGP)', 'بدل غدا (ج.م)')}</label>
              <Input type="number" value={lunchDues} onChange={e => setLunchDues(e.target.value)} min={0} className="h-9 text-sm" />
            </div>
          </div>

          {/* Custom fields */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black uppercase text-gray-500">{L('Additions / Deductions', 'إضافات / خصومات')}</label>
              <div className="flex gap-2">
                {selectedEmployee?.teacherId && (
                  <Button type="button" variant="outline" size="sm" onClick={pullInGroupPay} disabled={isPullingGroupPay} className="h-7 text-xs gap-1">
                    {isPullingGroupPay ? <Loader2 className="w-3 h-3 animate-spin" /> : null} {L('Pull in group pay', 'هات أجر الجروبات')}
                  </Button>
                )}
                {selectedEmployee?.teacherId && (
                  <a href={`/reports/teacher-pay/${selectedEmployee.userId ?? selectedEmployee.id}?month=${statementMonth}`} target="_blank" rel="noopener noreferrer"
                    className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium hover:bg-gray-50">
                    <FileText className="w-3 h-3" /> {L('Pay statement', 'كشف الأجر')}
                  </a>
                )}
                <Button type="button" variant="outline" size="sm" onClick={addCustomField} className="h-7 text-xs gap-1">
                  <Plus className="w-3 h-3" /> {L('Add', 'ضيف')}
                </Button>
              </div>
            </div>
            {customFields.map((cf, i) => (
              <div key={i} className="flex gap-2 mb-2 items-center">
                <Input placeholder={L('Label', 'البند')} value={cf.label} onChange={e => updateCF(i, 'label', e.target.value)} className="h-8 text-xs flex-1" />
                <Input type="number" min={0} placeholder={L('Amount', 'المبلغ')} value={cf.value} onChange={e => updateCF(i, 'value', Math.abs(Number(e.target.value)))} className="h-8 text-xs w-28" />
                <select value={cf.isDeduction ? 'deduction' : 'addition'}
                  onChange={e => updateCF(i, 'isDeduction', e.target.value === 'deduction')}
                  className="h-8 text-xs border rounded-md px-2">
                  <option value="addition">{L('+ Addition', '+ إضافة')}</option>
                  <option value="deduction">{L('- Deduction', '- خصم')}</option>
                </select>
                <button aria-label={L('Close', 'اقفل')} type="button" onClick={() => removeCustomField(i)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>

          {/* Net summary */}
          <div className="bg-gradient-to-r from-indigo-50 to-blue-50 rounded-xl p-4 grid grid-cols-3 text-center border border-indigo-100">
            <div><p className="text-xs text-gray-500 font-bold uppercase">{L('Total Additions', 'إجمالي الإضافات')}</p><p className="text-lg font-black text-emerald-700">{egp(additions)}</p></div>
            <div><p className="text-xs text-gray-500 font-bold uppercase">{L('Total Deductions', 'إجمالي الخصومات')}</p><p className="text-lg font-black text-red-600">{egp(deductions)}</p></div>
            <div><p className="text-xs text-gray-500 font-bold uppercase">{L('Net Payable', 'الصافي')}</p><p className={`text-xl font-black ${net < 0 ? 'text-red-600' : 'text-indigo-900'}`}>{egp(net)}</p></div>
          </div>

          {/* Payment source */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Payment Source', 'طريقة الصرف')}</label>
              <select value={paymentSource} onChange={e => setPaymentSource(e.target.value as any)}
                className="w-full h-9 text-sm border border-gray-200 rounded-lg px-2">
                <option value="Cash">{L('Cash', 'كاش')}</option>
                <option value="Bank Transfer">{L('Bank Transfer', 'تحويل بنكي')}</option>
                <option value="Cheque">{L('Cheque', 'شيك')}</option>
              </select>
            </div>
            {paymentSource !== 'Cash' && (
              <div>
                <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Bank Name', 'اسم البنك')}</label>
                <Input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="e.g. HBL" className="h-9 text-sm" />
              </div>
            )}
          </div>
          {paymentSource !== 'Cash' && (
            <div>
              <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Account Number', 'رقم الحساب')}</label>
              <Input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} placeholder={L('IBAN or account no.', 'IBAN أو رقم الحساب')} className="h-9 text-sm" />
            </div>
          )}
          <div>
            <label className="text-xs font-black uppercase text-gray-500 block mb-1">{L('Notes', 'ملاحظات')}</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
              className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300" />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t">
            <Button type="button" variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
            <Button type="submit" disabled={submitting || net < 0} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {L('Issue Slip', 'اطلع القسيمة')}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}

// ─── Slip Row ─────────────────────────────────────────────────────────────────

/** 2026-10-25: role / approval words in the screen language (were English). */
const roleWord = (r: string) => ({ Teacher: L('Instructor', 'مدرب'), TEACHER: L('Instructor', 'مدرب'), Accountant: L('Accountant', 'محاسب'), ACCOUNTANT: L('Accountant', 'محاسب'), Administrator: L('Administrator', 'إداري'), ADMIN: L('Administrator', 'إداري'), SECRETARY: L('Secretary', 'سكرتارية'), BRANCH_MANAGER: L('Branch manager', 'مدير فرع') } as Record<string, string>)[r] ?? r
const approvalWord = (a: string) => ({ PENDING: L('Waiting for approval', 'مستنية الموافقة'), APPROVED: L('Approved', 'اتوافق عليها'), REJECTED: L('Rejected', 'اترفضت'), LEGACY: L('Old', 'قديمة') } as Record<string, string>)[a] ?? a

// «November 2026» → «نوفمبر 2026»
const arMonth = (m: string) => { const d = new Date(`1 ${m} UTC`); return isNaN(d.getTime()) ? m : d.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }

function SlipRow({ slip }: { slip: SalarySlip }) {
  const [expanded, setExpanded] = useState(false)
  const qc = useQueryClient()
  const decided = (slip.status === 'PAID' && slip.approvalStatus !== 'PENDING') || slip.status === 'CANCELLED' || slip.approvalStatus === 'APPROVED' || slip.approvalStatus === 'REJECTED'

  const statusColor = slip.status === 'ISSUED'
    ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
    : 'bg-gray-100 text-gray-600 border-gray-200'

  return (
    <div className="border border-gray-100 rounded-xl bg-white shadow-sm overflow-hidden">
      <button type="button" onClick={() => setExpanded(e => !e)}
        className="w-full flex flex-col sm:flex-row items-start sm:items-center justify-between px-5 py-4 gap-3 hover:bg-gray-50/50 transition-colors text-left">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-indigo-50 rounded-xl shrink-0">
            <Banknote className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="min-w-0">
            <p className="font-black text-gray-900 text-sm truncate">{slip.employeeName}</p>
            <p className="text-[11px] text-gray-400">{roleWord(slip.designation ?? slip.employeeRole)} · {L(slip.month, arMonth(slip.month))}</p>
            {slip.status === 'PAID' && <p className="text-[11px] text-emerald-700">{slip.paidFrom ? L(`Paid from ${slip.paidFrom}`, `اتصرف من ${slip.paidFrom}`) : L('Paid — no cash box set for its payment method yet', 'اتصرف — لسه مفيش خزنة متحددة لطريقة الدفع')}</p>}
            {/* S2421: the employee confirms «received» from his home screen */}
            {slip.status === 'PAID' && <p className={`text-[11px] ${slip.receivedAt ? 'text-emerald-700' : 'text-amber-700'}`}>{slip.receivedAt ? L('Received ✓ (confirmed by the employee)', 'استلم ✓ (الموظف أكّد)') : L('Not confirmed by the employee yet', 'الموظف لسه ماأكدش الاستلام')}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <Badge className={`text-xs font-bold border ${statusColor}`}>{slip.status === 'ISSUED' ? L('Issued', 'اتطلعت') : slip.status === 'CANCELLED' ? L('Cancelled', 'اتلغت') : slip.status === 'PAID' ? L('Paid', 'اتصرفت') : slip.status}</Badge>
          <Badge className="text-xs font-bold border border-amber-200 bg-amber-50 text-amber-700">{approvalWord(slip.approvalStatus ?? 'PENDING')}</Badge>
          <span className="text-sm font-black text-indigo-900">{egp(Number(slip.netSalary))}</span>
          {expanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
            className="overflow-hidden">
            <div className="px-5 pb-4 border-t border-gray-100 pt-4 space-y-4">
              {/* S853 (owner): print / PDF — the salaries screen has the printable slip */}
              {slip.status !== 'CANCELLED' && <a href={`/dashboard/salaries?slip=${slip.id}`} className="inline-flex min-h-9 items-center rounded-lg border border-indigo-200 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50" data-testid="slip-print">🖨️ {L('Print / PDF', 'اطبع / PDF')}</a>}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div><p className="text-[10px] text-gray-400 uppercase font-bold">{L('Basic Salary', 'المرتب الأساسي')}</p><p className="font-black">{egp(Number(slip.basicSalary))}</p></div>
                <div><p className="text-[10px] text-gray-400 uppercase font-bold">{L('Overtime', 'إضافي')}</p><p className="font-black text-emerald-700">{L('+ EGP', '+ ج.م')} {Number(slip.overtimeAmount).toLocaleString('en-US')}</p></div>
                <div><p className="text-[10px] text-gray-400 uppercase font-bold">{L('Lunch Dues', 'بدل غدا')}</p><p className="font-black text-red-600">{L('- EGP', '- ج.م')} {Number(slip.lunchDues).toLocaleString('en-US')}</p></div>
                <div><p className="text-[10px] text-gray-400 uppercase font-bold">{L('Payment', 'الصرف')}</p><p className="font-black">{walletNote(slip.paymentSource)}</p></div>
              </div>

              {slip.customFields && slip.customFields.length > 0 && (
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold mb-2">{L('Additions / Deductions', 'إضافات / خصومات')}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {slip.customFields.map((cf, i) => (
                      <div key={i} className="flex justify-between bg-gray-50 rounded-lg px-3 py-1.5 text-xs">
                        <span className="text-gray-500 font-bold">{cf.label}</span>
                        <span className={`font-black ${cf.isDeduction ? 'text-red-600' : 'text-emerald-700'}`}>
                          {cf.isDeduction ? '- ' : '+ '}{egp(Number(cf.value))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-2 border-t border-gray-100 gap-3">
                <div className="text-xs text-gray-400">
                  {slip.bankName && <span>{slip.bankName} · {slip.accountNumber}</span>}
                  {slip.notes && <span className="ml-3 italic">{slip.notes}</span>}
                </div>
                <div className="flex gap-2">
                  {!decided && <Button variant="outline" size="sm" className="gap-2 text-emerald-700 border-emerald-200 hover:bg-emerald-50 text-xs h-8" onClick={async () => {
                    try {
                      await fetchApi('/api/salaries/authorize', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ salarySlipId: slip.id, reason: 'Authorized from salary slips page' }),
                      })
                      notify.success(L('Salary authorized successfully', 'المرتب اتعتمد'))
                      qc.invalidateQueries({ queryKey: ['salary-slips'] })
                    } catch (err: any) {
                      notify.error(err?.message ?? L('Unable to authorize salary', 'المرتب ماتعتمدش'))
                    }
                  }}>
                    {L('Authorize', 'اعتمد')}
                  </Button>}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SalarySlipsPage() {
  useI18n() // re-render on a language switch
  const { data: session, status } = useSession()
  const role = session?.user?.role ?? ''
  const canAccess = ['ACCOUNTANT', 'ADMIN', 'SUPER_ADMIN'].includes(role)

  const [showModal, setShowModal] = useState(false)
  const [preset, setPreset] = useState<StatementPreset | null>(null)
  // opened from the pay statement page ("Issue a slip from this statement")
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      const t = sp.get('statementTeacher'), m = sp.get('statementMonth')
      if (t && m && /^\d{4}-\d{2}$/.test(m)) { setPreset({ teacher: t, month: m, campusId: sp.get('statementCampus'), groupId: sp.get('statementGroup') }); setShowModal(true) }
    } catch { /* ignore */ }
  }, [])
  const [filterMonth, setFilterMonth] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [page, setPage] = useState(1)
  const qc = useQueryClient()

  const params = new URLSearchParams({ limit: '20', page: String(page) })
  if (filterMonth) params.set('month', filterMonth)
  if (filterStatus) params.set('status', filterStatus)

  const { data, isLoading } = useQuery({
    queryKey: ['salary-slips', filterMonth, filterStatus, page],
    queryFn: () => fetchPaginatedApi<SalarySlip>(`/api/accountant/salary-slips?${params}`),
    enabled: canAccess,
  })

  const slips = data?.data ?? []
  const pagination = data?.pagination

  const totalNet = useMemo(() => slips.reduce((s, slip) => s + Number(slip.netSalary), 0), [slips])

  const onIssued = () => {
    setShowModal(false)
    qc.invalidateQueries({ queryKey: ['salary-slips'] })
  }

  if (status === 'loading') return null
  if (!canAccess) return <AccessDenied title={L('Payroll Access', 'المرتبات')} message="Only finance staff can access salary slips." />

  return (
    <div className="min-h-screen bg-slate-50/40 pb-16">
      {/* Header */}
      <div className="bg-gradient-to-br from-indigo-700 via-blue-700 to-blue-800 text-white px-4 sm:px-6 lg:px-8 pt-8 pb-16 relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-56 h-56 rounded-full bg-white/5" />
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
          <div>
            <p className="text-blue-200 text-xs font-bold uppercase tracking-widest mb-1">{L('Accountant · Payroll', 'المحاسبة · المرتبات')}</p>
            <h1 className="text-2xl sm:text-3xl font-black leading-tight text-white">{L('Salary Slips', 'قسايم المرتبات')}</h1>
            <p className="text-blue-200 text-sm mt-1">{L('Issue, track and export staff payroll records', 'اطلع وتابع وصدّر قسايم المرتبات')}</p>
          </div>
          <Button onClick={() => setShowModal(true)}
            className="bg-white text-indigo-700 hover:bg-indigo-50 font-black gap-2 shadow-lg">
            <Plus className="w-4 h-4" /> {L('Issue New Slip', 'قسيمة جديدة')}
          </Button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 relative z-20 space-y-5">
        {['SUPER_ADMIN', 'ADMIN'].includes(role) && <SalarySettingsCard />}
        {/* Summary stat */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Card className="shadow-sm">
            <CardContent className="pt-4">
              <p className="text-xs font-bold text-gray-400 uppercase mb-1">{L('Slips Listed', 'عدد القسايم')}</p>
              <p className="text-2xl font-black text-indigo-900">{pagination?.total ?? slips.length}</p>
            </CardContent>
          </Card>
          <Card className="shadow-sm">
            <CardContent className="pt-4">
              <p className="text-xs font-bold text-gray-400 uppercase mb-1">{L('Net Payable (page)', 'الصافي (الصفحة)')}</p>
              <p className="text-2xl font-black text-indigo-900">{egp(totalNet)}</p>
            </CardContent>
          </Card>
          <Card className="shadow-sm hidden sm:block">
            <CardContent className="pt-4">
              <p className="text-xs font-bold text-gray-400 uppercase mb-1">{L('Current Filter', 'الفلتر الحالي')}</p>
              <p className="text-sm font-black text-gray-700">{filterMonth || L('All months', 'كل الشهور')} · {filterStatus === 'ISSUED' ? L('Issued', 'اتطلعت') : filterStatus === 'CANCELLED' ? L('Cancelled', 'اتلغت') : filterStatus || L('All statuses', 'كل الحالات')}</p>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap gap-3 items-center">
          <p className="text-xs font-black uppercase text-gray-400 mr-1">{L('Filter', 'فلتر')}</p>
          <Input placeholder={L('Month (e.g. June 2026)', 'الشهر (مثلاً يونيو 2026)')} value={filterMonth}
            onChange={e => { setFilterMonth(e.target.value); setPage(1) }}
            className="h-9 text-sm w-48" />
          <select value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1) }}
            className="h-9 text-sm border border-gray-200 rounded-lg px-3">
            <option value="">{L('All Statuses', 'كل الحالات')}</option>
            <option value="ISSUED">{L('Issued', 'اتطلعت')}</option>
            <option value="CANCELLED">{L('Cancelled', 'اتلغت')}</option>
          </select>
          {(filterMonth || filterStatus) && (
            <Button variant="ghost" size="sm" className="h-9 gap-1 text-gray-500"
              onClick={() => { setFilterMonth(''); setFilterStatus(''); setPage(1) }}>
              <X className="w-3.5 h-3.5" /> {L('Clear', 'امسح')}
            </Button>
          )}
        </div>

        {/* Slip list */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
          </div>
        ) : slips.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-16 text-center">
            <Banknote className="w-12 h-12 text-gray-200 mx-auto mb-4" />
            <p className="font-black text-gray-700">{L('No salary slips found', 'مفيش قسايم')}</p>
            <p className="text-sm text-gray-400 mt-1">{L('Issue a new slip using the button above.', 'اطلع قسيمة جديدة من الزرار اللي فوق.')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {slips.map(slip => <SlipRow key={slip.id} slip={slip} />)}
          </div>
        )}

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="flex justify-center gap-3 pt-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{L('Previous', 'السابق')}</Button>
            <span className="text-sm font-bold text-gray-500 flex items-center px-2">{L('Page', 'صفحة')} {page} / {pagination.totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage(p => p + 1)}>{L('Next', 'التالي')}</Button>
          </div>
        )}
      </div>

      {showModal && <IssueSlipModal preset={preset} onClose={() => { setShowModal(false); setPreset(null) }} onSuccess={onIssued} />}
    </div>
  )
}

/** 2026-10-24 (owner): whether instructors see their own salary slips (portal "HR & Salary"). */
function SalarySettingsCard() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['salary-settings'], queryFn: () => fetchApi<{ teacherSeesOwnSlips: boolean }>('/api/accountant/salary-slips/settings') })
  const save = useMutation({
    mutationFn: (v: boolean) => fetchApi('/api/accountant/salary-slips/settings', { method: 'PUT', body: JSON.stringify({ teacherSeesOwnSlips: v }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['salary-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  return (
    <div id="settings" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
      <label className="flex items-center gap-2 font-medium text-slate-700">
        <input type="checkbox" checked={data.teacherSeesOwnSlips} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
        {L('Instructors see their own salary slips (portal → HR & Salary)', 'المدرب يشوف قسيمة مرتبه (بوابة المدرب ← المرتب)')}
      </label>
    </div>
  )
}
