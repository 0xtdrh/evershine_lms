'use client'

import { StillNeeded } from '@/components/ui/still-needed'
import { methodLabel } from '@/lib/fees/method-label'
import { walletNote } from '@/components/wallet/WalletLedger'
import { FilterBar } from '@/components/ui/filter-bar'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { formatMoneyL as formatCurrency, formatDateL as formatDate } from '@/lib/i18n/money'
import { AccessDenied } from '@/components/AccessDenied'
import Modal from '@/components/Modal'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { Download, Edit3, Plus, Receipt, Trash2, TrendingUp } from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'
import { campusLabel } from '@/lib/places/label'
import { cairoToday } from '@/lib/dates/cairo'
import { ApiError } from '@/lib/api-client'
import { ExpenseLimitsCard } from '@/components/expenses/ExpenseLimitsCard'

interface ExpenseRecord {
  id: string
  title: string
  description?: string | null
  amount: string | number
  category: string
  categoryId?: string | null
  date: string
  paymentSource?: string | null
  paymentReference?: string | null
  isApproved: boolean
  notes?: string | null
  accountant?: { firstName?: string; lastName?: string } | null
  recordedByUser?: { email?: string | null; displayName?: string | null } | null
  recordedByUserId?: string | null
  waitKind?: string | null
  overReason?: string | null
  /** S2614: an edit of an approved expense that waits — the approved values */
  beforeEdit?: { title?: string; amount?: number; date?: string; paymentSource?: string | null; byId?: string } | null
}

/** FIN-1: categories come from Settings (ExpenseCategoryDef) — the owner adds, renames and hides them. */
interface CategoryDef { id: string; key: string; nameEn: string; nameAr: string; isActive: boolean }

/** S2614: only what changed, «was → now». */
function EditDiff({ before: b, now }: { before: NonNullable<ExpenseRecord['beforeEdit']>; now: ExpenseRecord }) {
  const rows = [
    [L('Name', 'الاسم'), b.title, now.title], [L('Amount', 'المبلغ'), b.amount, Number(now.amount)],
    [L('Date', 'التاريخ'), b.date, now.date.slice(0, 10)], [L('Paid from', 'اتدفع منين'), b.paymentSource ?? '—', now.paymentSource ?? '—'],
  ].filter(([, x, y]) => x !== undefined && x !== y)
  return (
    <div className="mt-1 space-y-0.5 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">
      {rows.map(([k, x, y]) => <p key={String(k)}>{k}: <s>{x}</s> ← <b>{y}</b></p>)}
      {!rows.length && <p>{L('The description, item or reference changed.', 'الوصف أو البند أو رقم العملية اتغيّر.')}</p>}
    </div>
  )
}

const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Cheque', 'Petty Cash', 'Online']

export default function AccountantExpensesPage() {
  const { data: session, status } = useSession()
  const ar = useI18n().locale === 'ar'
  const { data: categoryDefs = [] } = useQuery({ queryKey: ['expense-categories'], queryFn: () => fetchApi<CategoryDef[]>('/api/expense-categories?all=1') })
  const activeCategories = categoryDefs.filter((c) => c.isActive)
  /** an id, or an old built-in key → the category id */
  const catId = (v: string | null | undefined) => categoryDefs.find((c) => c.id === v || c.key === v)?.id ?? v ?? ''
  const catName = (e: { categoryId?: string | null; category: string }) => { const c = categoryDefs.find((d) => d.id === e.categoryId) ?? categoryDefs.find((d) => d.key === e.category); return c ? (ar ? c.nameAr : c.nameEn) : e.category }
  const role = (session?.user?.role as string) || ''
  // the page and its buttons follow the expense permissions (Permissions page / overrides), like the APIs
  const { can, ready: permsReady } = useMyPermissions()
  const canAccess = !['STUDENT', 'PARENT', 'GUARDIAN', 'TEACHER'].includes(role) && can('expenses', 'read')
  const canCreate = can('expenses', 'create'), canUpdate = can('expenses', 'update'), canDelete = can('expenses', 'delete'), canExport = can('expenses', 'export')
  // owner 7/12: a big expense waits for a second person (never the one who recorded it, except Super Admin)
  const canApprove = can('expenses', 'approve')
  const myId = (session?.user as { id?: string } | undefined)?.id
  const canDecide = (e: ExpenseRecord) => canApprove && !e.isApproved && (role === 'SUPER_ADMIN' || (e.recordedByUserId !== myId && e.beforeEdit?.byId !== myId))
  const [waitingOnly, setWaitingOnly] = useState(false)
  useEffect(() => { try { if (new URLSearchParams(window.location.search).get('waiting') === '1') setWaitingOnly(true) } catch { /* ignore */ } }, [])

  const queryClient = useQueryClient()
  const userCampusId = (session?.user as any)?.campusId
  const isGlobalAccountant = !userCampusId && canAccess

  const { data: campusData } = useQuery({
    queryKey: ['campuses', 'paged'],
    queryFn: () => fetchPaginatedApi<{id: string, name: string}>('/api/campuses?limit=100'),
    enabled: isGlobalAccountant,
  })
  const campuses = campusData?.data ?? []

  const [form, setForm] = useState({
    title: '',
    description: '',
    amount: '',
    category: 'UTILITIES',
    date: cairoToday(),
    paymentSource: '',
    paymentReference: '',
    notes: '',
    campusId: '',
  })
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null)
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    amount: '',
    category: 'UTILITIES',
    date: cairoToday(),
    paymentSource: '',
    paymentReference: '',
    notes: '',
  })
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [filterCampusId, setFilterCampusId] = useState('ALL')

  const queryString = useMemo(() => {
    const params = new URLSearchParams({ limit: '20' })
    if (categoryFilter && categoryFilter !== 'ALL') params.set('categoryId', categoryFilter)
    if (startDate) params.set('startDate', startDate)
    if (endDate) params.set('endDate', endDate)
    if (filterCampusId && filterCampusId !== 'ALL') params.set('campusId', filterCampusId)
    if (waitingOnly) params.set('waiting', '1')
    return params.toString()
  }, [categoryFilter, startDate, endDate, filterCampusId, waitingOnly])

  const exportQueryString = useMemo(() => {
    const params = new URLSearchParams()
    if (categoryFilter && categoryFilter !== 'ALL') params.set('categoryId', categoryFilter)
    if (startDate) params.set('startDate', startDate)
    if (endDate) params.set('endDate', endDate)
    if (filterCampusId && filterCampusId !== 'ALL') params.set('campusId', filterCampusId)
    return params.toString()
  }, [categoryFilter, startDate, endDate, filterCampusId])

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['accountant-expenses', queryString],
    queryFn: () => fetchPaginatedApi<ExpenseRecord>(`/api/accountant/expenses?${queryString}`),
    enabled: canAccess,
  })

  const expenses = useMemo(() => data?.data ?? [], [data?.data])
  const getRecorderName = (item: ExpenseRecord) => {
    const accountantName = [item.accountant?.firstName, item.accountant?.lastName].filter(Boolean).join(' ').trim()
    return accountantName || item.recordedByUser?.displayName || L('Admin', 'الإدارة') // never an e-mail (owner: names only)
  }
  // the total of EVERY expense matching the filters, added up on the server (not only the 20 rows shown)
  const { data: summary } = useQuery({
    queryKey: ['accountant-expenses', 'summary', queryString],
    queryFn: () => fetchApi<{ total: number; count: number }>(`/api/accountant/expenses?${queryString}&summary=1`),
    enabled: canAccess,
  })
  const total = summary?.total ?? 0

  const { data: expenseColumnSupport, isLoading: isLoadingExpenseColumns, isError: expenseColumnSupportError } = useQuery({
    queryKey: ['expense-column-support'],
    queryFn: () => fetchApi<{ paymentSource: boolean; paymentReference: boolean }>('/api/accountant/expenses/columns'),
    enabled: canAccess,
    staleTime: 60_000,
    gcTime: 300_000,
  })

  const { mutateAsync: updateExpenseAsync, isPending: isUpdatingExpense } = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      fetchApi<void>(`/api/accountant/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accountant-expenses'] })
      notify.success(L('Expense updated successfully', 'المصروف اتعدّل'))
      setEditingExpense(null)
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : L('The expense was not saved.', 'المصروف ماتحفظش.')
      notify.error(L('Update failed', 'التعديل ماتمّش'), { description: message })
    },
  })

  const { mutateAsync: deleteExpenseAsync, isPending: isDeletingExpense } = useMutation({
    mutationFn: async (id: string) =>
      fetchApi<void>(`/api/accountant/expenses/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accountant-expenses'] })
      notify.success(L('Expense deleted successfully', 'المصروف اتمسح'))
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : L('The expense was not deleted.', 'المصروف ماتمسحش.')
      notify.error(L('Deletion failed', 'المسح ماتمّش'), { description: message })
    },
  })

  const { mutate: decide, isPending: isDeciding } = useMutation({
    mutationFn: (v: { id: string; approve: boolean; reason?: string }) => fetchApi(`/api/accountant/expenses/${v.id}/decision`, { method: 'POST', body: JSON.stringify({ approve: v.approve, reason: v.reason }) }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ['accountant-expenses'] })
      queryClient.invalidateQueries({ queryKey: ['today-tasks'] })
      notify.success(v.approve ? L('Approved', 'اتوافق عليه') : L('Rejected', 'اترفض'))
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const rejectExpense = async (id: string, edit: boolean) => {
    const reason = (await askText(edit ? L('Why is the edit refused? The expense goes back to what was approved.', 'سبب رفض التعديل؟ المصروف هيرجع زي ما كان متوافق عليه.') : L('Why is it rejected? The expense is removed and the person who recorded it is told.', 'سبب الرفض؟ المصروف هيتشال واللي سجّله هيوصله إشعار.'), { danger: true, yes: L('Reject', 'رفض'), min: 3 }))?.trim()
    if (reason) decide({ id, approve: false, reason })
  }

  const openEditModal = (expense: ExpenseRecord) => {
    setEditingExpense(expense)
    setEditForm({
      title: expense.title,
      description: expense.description ?? '',
      amount: String(expense.amount),
      category: catId(expense.categoryId ?? expense.category),
      date: expense.date,
      paymentSource: expense.paymentSource ?? '',
      paymentReference: expense.paymentReference ?? '',
      notes: expense.notes ?? '',
    })
  }

  const closeEditModal = () => {
    setEditingExpense(null)
  }

  const handleEditSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editingExpense) return

    const payload: Record<string, unknown> = {
      title: editForm.title,
      description: editForm.description || undefined,
      amount: Number(editForm.amount),
      categoryId: catId(editForm.category),
      date: editForm.date,
      notes: editForm.notes || undefined,
    }

    if (expenseColumnSupport?.paymentSource) {
      payload.paymentSource = editForm.paymentSource || undefined
    }
    if (expenseColumnSupport?.paymentReference) {
      payload.paymentReference = editForm.paymentReference || undefined
    }

    await updateExpenseAsync({ id: editingExpense.id, payload })
  }

  const handleDelete = async (id: string) => {
    if ((await ask(L('Are you sure you want to delete this expense record?', 'متأكد إنك عايز تمسح المصروف ده؟')))) {
      deleteExpenseAsync(id)
    }
  }

  const paymentFieldsSupported = Boolean(
    !isLoadingExpenseColumns && !expenseColumnSupportError && expenseColumnSupport,
  )

  const showEditModal = Boolean(editingExpense)

  const showPaymentFields = paymentFieldsSupported
    ? expenseColumnSupport?.paymentSource || expenseColumnSupport?.paymentReference
    : false

  const exportExpenses = async () => {
    try {
      const exportUrl = `/api/accountant/expenses/export${exportQueryString ? `?${exportQueryString}` : ''}`
      const response = await fetch(exportUrl, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(L('The export could not be made.', 'ملف التصدير ماتعملش.'))

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `expenses-${cairoToday()}.xlsx`
      link.click()
      window.URL.revokeObjectURL(url)
      notify.success(L('Expense export downloaded', 'ملف المصاريف نزل'))
    } catch (error) {
      const message = error instanceof Error ? error.message : L('The export could not be made.', 'ملف التصدير ماتعملش.')
      notify.error(L('Unable to export expenses', 'التصدير ماتمّش'), { description: message })
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        title: form.title,
        description: form.description || undefined,
        amount: Number(form.amount),
        categoryId: catId(form.category),
        date: form.date,
        notes: form.notes || undefined,
        campusId: form.campusId || undefined,
      }

      if (expenseColumnSupport?.paymentSource && form.paymentSource) {
        payload.paymentSource = form.paymentSource
      }
      if (expenseColumnSupport?.paymentReference && form.paymentReference) {
        payload.paymentReference = form.paymentReference
      }

      try {
        await fetchApi('/api/accountant/expenses', { method: 'POST', body: JSON.stringify(payload) })
      } catch (e) {
        // owner 8/12: over a limit → say why; it then waits for approval
        if (!(e instanceof ApiError) || e.code !== 'NEEDS_REASON') throw e
        const overReason = (await askText(e.message, { yes: L('Send for approval', 'ابعته للموافقة'), min: 3, placeholder: L('Why is it needed?', 'محتاجينه ليه؟') }))?.trim()
        if (!overReason) throw new Error(L('Not recorded — the reason is needed', 'ماتسجلش — لازم السبب'))
        await fetchApi('/api/accountant/expenses', { method: 'POST', body: JSON.stringify({ ...payload, overReason }) })
      }
    },
    onSuccess: () => {
      notify.success(L('Expense recorded successfully', 'المصروف اتسجل'))
      queryClient.invalidateQueries({ queryKey: ['accountant-expenses'] })
      queryClient.invalidateQueries({ queryKey: ['accountant-expenses-dashboard'] })
      setForm({ title: '', description: '', amount: '', category: 'UTILITIES', date: cairoToday(), paymentSource: '', paymentReference: '', notes: '', campusId: '' })
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : L('Please check what you typed and try again.', 'راجع اللي كتبته وجرّب تاني.')
      notify.error(message) // no «not recorded» title: after a cut nobody knows yet
    },
  })

  if (status === 'loading') return null
  if (!permsReady && !!role) return null
  if (!canAccess) {
    return (
      <AccessDenied
        title={L('Finance Workspace Access', 'المصاريف')}
        message="Only finance staff and admins can create and review expense records in this accounting workspace."
      />
    )
  }

  return (
    <>
      <Modal open={showEditModal} onClose={closeEditModal} title={L('Edit expense record', 'عدّل المصروف')} size="lg">
        {editingExpense && (
          <form className="space-y-4" onSubmit={handleEditSubmit}>
            {/* S29: say what else changes; the change log keeps the old and the new amount */}
            <p className="rounded-xl border border-sky-200 bg-sky-50 p-2.5 text-xs text-sky-900">ℹ️ {L('Changing the amount or date also changes the cash box / account movement of this expense. The old and new values stay in the change log.', 'تغيير المبلغ أو التاريخ بيعدّل حركة الخزنة / الحساب بتاعة المصروف ده كمان. القديم والجديد بيفضلوا في سجل التعديلات.')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-title">{L('Title', 'البيان')}</Label>
                <Input id="edit-title" value={editForm.title} onChange={(e) => setEditForm((prev) => ({ ...prev, title: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-category">{L('Category', 'البند')}</Label>
                <Select value={catId(editForm.category)} onValueChange={(value) => setEditForm((prev) => ({ ...prev, category: value }))}>
                  <SelectTrigger id="edit-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {activeCategories.map((c) => <SelectItem key={c.id} value={c.id}>{ar ? c.nameAr : c.nameEn}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-amount">{L('Amount (EGP)', 'المبلغ (ج.م)')}</Label>
                <Input id="edit-amount" type="number" min="0.01" step="0.01" value={editForm.amount} onChange={(e) => setEditForm((prev) => ({ ...prev, amount: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-date">{L('Date', 'التاريخ')}</Label>
                <DateInput id="edit-date" value={editForm.date} onChange={(e) => setEditForm((prev) => ({ ...prev, date: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">{L('Description', 'الوصف')}</Label>
              <Textarea id="edit-description" value={editForm.description} onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))} />
            </div>
            {showPaymentFields ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-paymentSource">{L('Payment method', 'طريقة الدفع')}</Label>
                  <Select value={editForm.paymentSource} onValueChange={(value) => setEditForm((prev) => ({ ...prev, paymentSource: value }))}>
                    <SelectTrigger id="edit-paymentSource"><SelectValue placeholder={L('Select payment method', 'اختار طريقة الدفع')} /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((method) => <SelectItem key={method} value={method}>{methodLabel(method, L('en', 'ar'))}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-paymentReference">{L('Payment reference', 'رقم العملية')}</Label>
                  <Input id="edit-paymentReference" value={editForm.paymentReference} onChange={(e) => setEditForm((prev) => ({ ...prev, paymentReference: e.target.value }))} />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                {isLoadingExpenseColumns
                  ? L('Checking the payment fields…', 'بيتأكد من خانات الدفع…')
                  : expenseColumnSupportError
                  ? L('Payment fields could not be checked; they will not be saved.', 'ماقدرناش نتأكد من خانات الدفع، فمش هتتحفظ.')
                  : L('Payment fields are not available; they will not be saved.', 'خانات الدفع مش متاحة، فمش هتتحفظ.')}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="edit-notes">{L('Notes', 'ملاحظات')}</Label>
              <Textarea id="edit-notes" maxLength={500} value={editForm.notes} onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={closeEditModal} type="button">{L('Cancel', 'إلغاء')}</Button>
              <Button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white" disabled={isUpdatingExpense}>
                {isUpdatingExpense ? L('Saving…', 'بيحفظ…') : L('Save changes', 'احفظ')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <PageFrame phoneBar={canCreate}>
      <PageHeader
        icon={ICONS.expense}
        title={L('Expenses', 'المصاريف')}
        help={L('An expense you record shows in the finance reports at once — unless it is over the limits, then it waits for a second person.', 'المصروف اللي بتسجله بيظهر على طول في التقارير المالية، إلا لو عدّى الحد: ساعتها بيستنى موافقة شخص تاني.')}
        primary={{ label: L('New expense', 'مصروف جديد'), icon: Plus, hidden: !canCreate, onClick: () => { const el = document.getElementById('title'); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus() } }}
        more={[{ label: L('Financial Reports', 'التقارير المالية'), href: '/dashboard/accountant/reports', icon: TrendingUp }, { label: L('Accounts & cash', 'الحسابات والخزنة'), href: '/dashboard/treasury' }]}
      />
      <ScreenNumbers screen="expenses" />
      <AttentionLine screen="expenses" />
      {(canApprove || can('treasury', 'update')) && <ExpenseLimitsCard canChange={can('treasury', 'update')} />}
      <div className="print:hidden"><DataExchangeButtons dataset="expenses" /></div>

      <div className={`grid gap-6 ${canCreate ? 'lg:grid-cols-[420px_1fr]' : ''}`}>
        {canCreate && <Card>
          <CardHeader>
            <CardTitle>{L('New expense', 'مصروف جديد')}</CardTitle>
            <CardDescription>{L('Record a campus cost directly to the finance ledger.', 'سجّل مصروف للفرع.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title">{L('Title', 'البيان')}</Label>
              <Input id="title" value={form.title} onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))} placeholder={L('Utilities bill / stationery purchase', 'مثلاً: فاتورة كهربا / أدوات مكتبية')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">{L('Description', 'الوصف')}</Label>
              <Textarea id="description" value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} placeholder={L('Optional context for the finance report', 'تفاصيل اختيارية للتقرير')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="amount">{L('Amount (EGP)', 'المبلغ (ج.م)')}</Label>
                <Input id="amount" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))} placeholder="5000" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="date">{L('Date', 'التاريخ')}</Label>
                <DateInput id="date" value={form.date} onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="category">{L('Category', 'البند')}</Label>
                <Select value={catId(form.category)} onValueChange={(value) => setForm((prev) => ({ ...prev, category: value }))}>
                  <SelectTrigger id="category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {activeCategories.map((c) => <SelectItem key={c.id} value={c.id}>{ar ? c.nameAr : c.nameEn}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {isGlobalAccountant && (
                <div className="space-y-2">
                  <Label htmlFor="campusId">{L('Campus', 'الفرع')} <span className="text-red-500">*</span></Label>
                  <Select value={form.campusId} onValueChange={(value) => setForm((prev) => ({ ...prev, campusId: value }))}>
                    <SelectTrigger id="campusId"><SelectValue placeholder={L('Select a campus', 'اختار الفرع')} /></SelectTrigger>
                    <SelectContent>
                      {campuses.map((c) => <SelectItem key={c.id} value={c.id}>{campusLabel(c)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {showPaymentFields ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="paymentSource">{L('Payment method', 'طريقة الدفع')}</Label>
                  <Select value={form.paymentSource} onValueChange={(value) => setForm((prev) => ({ ...prev, paymentSource: value }))}>
                    <SelectTrigger id="paymentSource"><SelectValue placeholder={L('Select payment method', 'اختار طريقة الدفع')} /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((method) => <SelectItem key={method} value={method}>{methodLabel(method, L('en', 'ar'))}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="paymentReference">{L('Payment reference', 'رقم العملية')}</Label>
                  <Input
                    id="paymentReference"
                    value={form.paymentReference}
                    onChange={(e) => setForm((prev) => ({ ...prev, paymentReference: e.target.value }))}
                    placeholder={L('Cheque number / transaction ID', 'رقم الشيك / العملية')}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                {isLoadingExpenseColumns
                  ? L('Checking the payment fields…', 'بيتأكد من خانات الدفع…')
                  : expenseColumnSupportError
                  ? L('Payment fields could not be checked; the expense is saved without them.', 'ماقدرناش نتأكد من خانات الدفع، والمصروف هيتسجل من غيرها.')
                  : L('Payment fields are not available; the expense is saved without method or reference.', 'خانات الدفع مش متاحة، والمصروف هيتسجل من غير الطريقة ورقم العملية.')}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="notes">{L('Notes', 'ملاحظات')}</Label>
              <Textarea id="notes" maxLength={500} value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} placeholder={L('Optional remarks for the finance team', 'ملاحظات اختيارية للحسابات')} />
            </div>
            <StillNeeded items={[!form.title && L('what it was for', 'البيان'), !form.amount && L('amount', 'المبلغ')]} />
            <Button
              onClick={() => mutation.mutate()}
              disabled={
                mutation.isPending ||
                !form.title ||
                !form.amount ||
                isLoadingExpenseColumns
              }
              className="w-full bg-teal-600 hover:bg-teal-700 text-white"
            >
              {mutation.isPending ? L('Saving…', 'بيحفظ…') : isLoadingExpenseColumns ? L('Checking…', 'بيتأكد…') : L('Record expense', 'سجّل المصروف')}
            </Button>
          </CardContent>
        </Card>}

        <Card>
          <CardHeader>
            <CardTitle>{L('Recent campus expenses', 'آخر مصاريف الفرع')}</CardTitle>
            <CardDescription>{L('Total for these filters:', 'إجمالي المصاريف حسب الفلتر:')} {summary ? formatCurrency(total) : '…'}{summary ? ` (${summary.count} ${L('expense(s)', 'مصروف')})` : ''}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 border-b border-slate-200 pb-4">
            {/* S319: the same filter bar as every list */}
            <FilterBar
              fields={[
                { key: 'category', label: L('Category', 'البند'), value: categoryFilter, onChange: setCategoryFilter, allValue: 'ALL', allLabel: L('All categories', 'كل البنود'), options: activeCategories.map((c) => ({ value: c.id, label: ar ? c.nameAr : c.nameEn })) },
                { key: 'start', kind: 'date', label: L('From', 'من'), value: startDate, onChange: setStartDate },
                { key: 'end', kind: 'date', label: L('To', 'إلى'), value: endDate, onChange: setEndDate },
              ]}
              active={(categoryFilter !== 'ALL' ? 1 : 0) + (startDate ? 1 : 0) + (endDate ? 1 : 0) + (waitingOnly ? 1 : 0)}
              onReset={() => { setCategoryFilter('ALL'); setStartDate(''); setEndDate(''); setWaitingOnly(false) }}
            />
            <label className="flex w-fit items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={waitingOnly} onChange={(e) => setWaitingOnly(e.target.checked)} />
              {L('Only expenses waiting for approval', 'المصاريف اللي مستنية موافقة بس')}
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{L('Export the current view to Excel for finance reporting.', 'صدّر اللي ظاهر قدامك لـ Excel.')}</p>
              {canExport && <Button variant="outline" onClick={exportExpenses} className="gap-2 border-teal-200 text-teal-700 hover:bg-teal-50">
                <Download className="h-4 w-4" /> {L('Export Excel', 'صدّر Excel')}
              </Button>}
            </div>
          </CardContent>
          <CardContent className="space-y-3">
            {isLoading ? (
              <p className="text-sm text-slate-500">{L('Loading expense ledger…', 'بيحمّل المصاريف…')}</p>
            ) : expenses.length === 0 ? (
              <ListEmpty failed={isError} onRetry={() => { void refetch() }} compact icon={ICONS.expense} title={L('No expenses recorded yet', 'لسه مفيش مصاريف متسجلة')} filtered={categoryFilter !== 'ALL' || !!startDate || !!endDate}
                onClear={() => { setCategoryFilter('ALL'); setStartDate(''); setEndDate('') }}
                hint={canCreate ? L('Record the first one in «New expense» above — rent, tools, transport…', 'سجّل أول مصروف من «مصروف جديد» اللي فوق — إيجار، أدوات، مواصلات…') : L('Expenses recorded by the branch show here.', 'المصاريف اللي الفرع بيسجّلها بتظهر هنا.')} />
            ) : (
              expenses.map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{item.title}</h3>
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] uppercase tracking-[0.18em] text-slate-600">{catName(item)}</span>
                        {item.isApproved
                          ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] uppercase tracking-[0.18em] text-emerald-700">{L('Approved', 'متوافق عليه')}</span>
                          : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{item.beforeEdit ? L('Edited — waiting for approval', 'اتعدّل — مستني موافقة') : L('Waiting for approval — not counted yet', 'مستني موافقة — لسه مش محسوب')}</span>}
                      </div>
                      <p className="text-sm text-slate-500">{item.description || item.notes || L('No further notes.', 'مفيش ملاحظات.')}</p>
                      {item.beforeEdit && <EditDiff before={item.beforeEdit} now={item} />}
                      {item.overReason && item.waitKind !== 'EDIT' && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">{item.waitKind === 'WEEKLY' ? L('Over the weekly limit', 'فوق الحد الأسبوعي') : L('Over the one-expense limit', 'فوق حد المصروف الواحد')} — {L('reason:', 'السبب:')} {item.overReason}</p>}
                      {(item.paymentSource || item.paymentReference) && (
                        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                          {item.paymentSource && <span className="rounded-full bg-slate-100 px-2 py-1">{L('Method:', 'الطريقة:')} {walletNote(item.paymentSource)}</span>}
                          {item.paymentReference && <span className="rounded-full bg-slate-100 px-2 py-1">{L('Ref:', 'رقم العملية:')} {item.paymentReference}</span>}
                        </div>
                      )}
                      <p className="text-xs text-slate-400">{L('Recorded on', 'اتسجل يوم')} {formatDate(item.date)} {L('by', 'بواسطة')} {getRecorderName(item)}</p>
                    </div>
                    <div className="flex flex-col items-start gap-3 text-right md:items-end">
                      <span className="text-sm font-semibold text-slate-900">{formatCurrency(item.amount)}</span>
                      <div className="flex flex-wrap gap-2">
                        {canDecide(item) && <>
                          <Button size="sm" disabled={isDeciding} className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => decide({ id: item.id, approve: true })}>{L('Approve', 'موافقة')}</Button>
                          <Button size="sm" variant="outline" disabled={isDeciding} className="border-rose-300 text-rose-700" onClick={() => void rejectExpense(item.id, !!item.beforeEdit)}>{item.beforeEdit ? L('Refuse the edit', 'ارفض التعديل') : L('Reject', 'رفض')}</Button>
                        </>}
                        {canUpdate && <Button
                          variant="outline"
                          size="sm"
                          className="gap-2 border-slate-300 text-slate-700"
                          onClick={() => openEditModal(item)}
                        >
                          <Edit3 className="h-4 w-4" /> {L('Edit', 'عدّل')}
                        </Button>}
                        {canDelete && <Button
                          variant="outline"
                          size="sm"
                          className="gap-2 border-red-200 text-red-700 hover:bg-red-50"
                          onClick={() => handleDelete(item.id)}
                          disabled={isDeletingExpense}
                        >
                          <Trash2 className="h-4 w-4" /> {L('Delete', 'امسح')}
                        </Button>}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageFrame>
    </>
  )
}
