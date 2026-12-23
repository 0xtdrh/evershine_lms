'use client'

import { cycleLabel } from '@/lib/i18n/labels'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CreditCard, Info, Lock, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { TURN, useDialogTurn } from '@/hooks/use-dialog-turn'

interface OverdueData {
  /** S961: children whose lessons are closed for an unpaid platform fee */
  lessonsLocked?: string[]
  hasOverdue: boolean
  totalOverdue: number
  overdueCount: number
  invoices: Array<{
    id: string
    challanNumber: string
    month: string
    studentName: string
    outstandingAmount: number
  }>
}

export function FeeOverdueModal() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const role = session?.user?.role
  const viewerKey = session?.user?.id ? `${role}:${session.user.id}` : ''
  // final test 22/11: closing was kept in memory only, so every page refresh / opened link brought it back.
  // It is remembered for this sign-in in the tab (sessionStorage): a new sign-in (a new tab session) shows it again.
  const [isDismissed, setIsDismissedState] = useState(false)
  const setIsDismissed = (v: boolean) => {
    setIsDismissedState(v)
    try { if (viewerKey && session?.user?.loginAt) { v ? sessionStorage.setItem(`tn_fee_reminder_closed:${viewerKey}:${session?.user?.loginAt ?? ''}`, '1') : sessionStorage.removeItem(`tn_fee_reminder_closed:${viewerKey}:${session?.user?.loginAt ?? ''}`) } } catch { /* private window: memory only */ }
  }
  useEffect(() => {
    try { if (viewerKey && session?.user?.loginAt && sessionStorage.getItem(`tn_fee_reminder_closed:${viewerKey}:${session?.user?.loginAt ?? ''}`) === '1') setIsDismissedState(true) } catch { /* ignore */ }
  }, [viewerKey])
  const previousViewerKey = useRef(viewerKey)

  const { data, refetch } = useQuery<OverdueData>({
    queryKey: ['fee-overdue-reminder', viewerKey],
    enabled: Boolean(viewerKey && ['STUDENT', 'PARENT', 'GUARDIAN'].includes(role ?? '')),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    retry: false,
    queryFn: async () => {
      const response = await fetch('/api/student/fees/overdue', { cache: 'no-store' })
      if (!response.ok) throw new Error(L('The fees did not load', 'المصاريف ماجاتش'))
      return response.json() as Promise<OverdueData>
    },
  })

  // A dismissal belongs to the current login only. A new login (including the
  // same user logging in again) starts with a fresh reminder state.
  useEffect(() => {
    if (previousViewerKey.current !== viewerKey) {
      setIsDismissedState(false)
      previousViewerKey.current = viewerKey
    }
  }, [viewerKey])

  // Re-check after route changes so a payment completed on the fee page clears
  // the reminder without requiring a full browser refresh.
  useEffect(() => {
    if (viewerKey) void refetch()
  }, [pathname, refetch, viewerKey])

  useEffect(() => {
    if (isDismissed || !data?.hasOverdue || pathname?.startsWith('/dashboard/fees')) return

    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDismissed(true)
    }

    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [data?.hasOverdue, isDismissed, pathname])

  const handleClose = () => {
    setIsDismissed(true)
  }

  const firstInvoice = data?.invoices?.[0]
  const locked = data?.lessonsLocked ?? []
  const isGuardian = role === 'PARENT' || role === 'GUARDIAN'
  const destination = isGuardian ? (data?.overdueCount === 1 && firstInvoice ? `/dashboard/fees?pay=${firstInvoice.id}` : '/dashboard/fees') : firstInvoice ? `/dashboard/fees/${firstInvoice.id}` : '/dashboard/fees'
  // S961: the learning screens have the lock card itself (FeeLockCard) — never two messages on top of each other
  const onLearning = ['/dashboard/learning', '/dashboard/my-lessons', '/dashboard/my-quizzes', '/dashboard/my-assignments'].some((x) => pathname?.startsWith(x))
  const shouldShowModal = Boolean(data?.hasOverdue && !(locked.length && onLearning) && !pathname?.startsWith('/dashboard/fees') && !isDismissed)

  const myTurn = useDialogTurn(TURN.FEES, shouldShowModal)
  if (!shouldShowModal || !myTurn) return null

  return (
    <div
      data-turn={TURN.FEES}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm animate-in fade-in duration-300 sm:items-center sm:p-6"
      role="status"
      aria-live="polite"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl ring-1 ring-red-200 animate-in zoom-in-95 duration-300 sm:max-h-[calc(100vh-3rem)] sm:rounded-3xl sm:pb-0">
        <div className="relative bg-gradient-to-br from-red-600 to-rose-700 p-8 flex flex-col items-center justify-center text-white overflow-hidden">
          <button
            type="button"
            onClick={handleClose}
            className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30"
            aria-label={L('Close overdue reminder', 'اقفل التذكير')}
          >
            <X className="w-4 h-4" />
          </button>
          <div className="pointer-events-none absolute inset-0 opacity-5" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")" }} />
          <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mb-5 backdrop-blur shadow-inner ring-4 ring-white/30">
            {locked.length ? <Lock className="w-10 h-10 text-white" /> : <AlertTriangle className="w-10 h-10 text-white" />}
          </div>
          <h2 className="text-2xl font-black text-center mb-1 tracking-tight">{locked.length ? L('Lessons are closed', 'الدروس مقفولة') : L('Fee Overdue Reminder', 'تذكير بفلوس متأخرة')}</h2>
          <p className="text-red-100 text-sm font-medium text-center max-w-xs leading-relaxed">
            {locked.length ? L('The platform fee is not paid. The lessons open again as soon as it is paid.', 'رسوم المنصة لسه مااتدفعتش. الدروس بتفتح تاني أول ما تتدفع.') : L('You have an overdue fee reminder. Close this notice to continue using your portal, or open your fee details when convenient.', 'عندك فلوس متأخرة. اقفل التنبيه ده وكمّل، أو افتح الفواتير لما يناسبك.')}
          </p>
        </div>

        <div className="p-6">
          <div className="bg-red-50 border border-red-100 rounded-2xl p-5 mb-6">
            <div className="flex justify-between items-center mb-3">
              <span className="text-sm font-bold text-red-800">{L('Pending Invoices', 'فواتير مستنية')}</span>
              <span className="text-sm font-black text-red-600 bg-red-100 px-2.5 py-1 rounded-full">
                {data.overdueCount} {L('overdue', 'متأخرة')}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm font-bold text-red-800">{L('Total Amount Due', 'إجمالي المطلوب')}</span>
              <span className="text-2xl font-black text-red-600">{egp(data.totalOverdue)}</span>
            </div>
            {isGuardian && data.invoices.slice(0, 2).map((invoice) => (
              <div key={invoice.id} className="mt-3 flex items-center justify-between gap-3 border-t border-red-100 pt-3 text-xs text-red-700">
                <span className="truncate">{invoice.studentName || L('Student', 'الطالب')} · {L(invoice.month, cycleLabel(invoice.month, 'ar'))}</span>
                <span className="shrink-0 font-bold">{egp(invoice.outstandingAmount)}</span>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 mb-6">
            <Info className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-800 font-medium leading-relaxed">
              {locked.length ? L(`Closed now: the lessons, homework and quizzes${isGuardian ? ` of ${locked.join(', ')}` : ''}. Sessions at the branch, live classes and everything already done stay as they are.`, `المقفول دلوقتي: الدروس والواجبات والكويزات${isGuardian ? ` بتاعة ${locked.join(' و')}` : ''}. الحصص في الفرع والأونلاين وكل اللي اتعمل قبل كده زي ما هو.`) : L('This is a reminder only. Your portal access is not blocked. You can close it now and return to it on your next login if the balance remains unpaid.', 'ده تذكير بس، والبوابة مش مقفولة. تقدر تقفله دلوقتي، وهيظهر تاني في الدخول الجاي لو لسه مادفعتش.')}
            </p>
          </div>

          <Link href={destination} className="w-full block" onClick={handleClose}>
            <Button className="w-full bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-bold h-13 text-base shadow-lg shadow-red-200 gap-2.5 rounded-xl transition-all">
              <CreditCard className="w-5 h-5" />
              {isGuardian ? L('Open the invoices', 'افتح الفواتير') : L('Open my invoices', 'افتح فواتيري')}
            </Button>
          </Link>

          <p className="text-center text-[11px] text-gray-400 font-medium mt-4">
            {L('For help, contact Accounts Office support.', 'للمساعدة كلّم الحسابات.')}
          </p>
        </div>
      </div>
    </div>
  )
}
