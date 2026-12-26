'use client'

import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { FormEvent, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/lib/notify'
import { CalendarDays, FileText, CheckCircle, X, XCircle, Clock, User, UserCheck, ArrowRight, ShieldAlert, Inbox, Loader2, Trash2, Lock } from 'lucide-react'
import { motion } from 'framer-motion'
import { fadeUp, staggerContainer } from '@/lib/animations'
import { statusName } from '@/lib/i18n/status'
import { roleName } from '@/lib/i18n/roles'
import { L, useI18n } from '@/lib/i18n/client'
import { DateInput } from '@/components/ui/date-input'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { cairoToday } from '@/lib/dates/cairo'
import { LeaveFacts, MyBalance } from '@/components/staff/LeaveBalance'

interface LeaveRequest {
  id: string
  applicantId: string
  applicantName: string
  applicantRole: string
  leaveType: 'CASUAL' | 'SICK' | 'MATERNITY' | 'EMERGENCY' | 'OTHER'
  startDate: string
  endDate: string
  reason: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  remarks: string | null
  reviewedName: string | null
  createdAt: string
}

const STATUS_STYLES = {
  PENDING:  'bg-amber-50 text-amber-700 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
}
const STATUS_ICONS = { PENDING: Clock, APPROVED: CheckCircle, REJECTED: XCircle, CANCELLED: XCircle }

type LeaveApplicationPayload = {
  leaveType: LeaveRequest['leaveType']
  startDate: string
  endDate: string
  reason: string
}

type ReviewPayload = {
  id: string
  data: {
    status: 'APPROVED' | 'REJECTED'
    remarks: string
  }
}

const getApiMessage = (error: unknown) =>
  error instanceof Error ? error.message : L('An unexpected error occurred.', 'حصل خطأ مش متوقع.')

export default function LeavesPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const userRole = session?.user?.role ?? ''
  // reviewers = leaves:approve, applicants = leaves:create (Permissions page decides, like the API)
  const { can } = useMyPermissions()
  const isAdmin = can('leaves', 'approve')
  const canApply = can('leaves', 'create')

  // Form state (applicants only)
  const [leaveType, setLeaveType] = useState<LeaveRequest['leaveType']>('CASUAL')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reason, setReason] = useState('')

  // Review state (admins only)
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [remarks, setRemarks] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<string | null>(null)

  const { data: leavesData, isLoading } = useQuery({
    queryKey: ['leaves'],
    queryFn: () => fetchPaginatedApi<LeaveRequest>('/api/leaves?limit=100'),
    enabled: !!session && (isAdmin || canApply),
  })
  // the waiting queue is fetched on its own (the 100 newest of ALL requests could push old waiting ones out)
  const { data: pendingData } = useQuery({
    queryKey: ['leaves', 'pending'],
    queryFn: () => fetchPaginatedApi<LeaveRequest>('/api/leaves?status=PENDING&limit=100'),
    enabled: !!session && (isAdmin || canApply),
  })
  // the numbers per status = the server's total of each status (not a count of the rows on screen)
  const { data: statusCounts } = useQuery({
    queryKey: ['leaves', 'counts'],
    queryFn: async () => {
      const [p, a, r] = await Promise.all(
        (['PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => fetchPaginatedApi<LeaveRequest>(`/api/leaves?status=${st}&limit=1`)),
      )
      return { pending: p.pagination.total, approved: a.pagination.total, rejected: r.pagination.total }
    },
    enabled: !!session && (isAdmin || canApply),
  })
  const leaves = leavesData?.data ?? []
  const totalCount = leavesData?.pagination.total ?? leaves.length
  const pending = pendingData?.data ?? []
  const reviewed = leaves.filter(l => l.status !== 'PENDING')
  const isApplicant = !isAdmin && canApply
  const myLeaves = isApplicant ? leaves : reviewed
  const sortedMyLeaves = [...myLeaves].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  const myPendingCount = statusCounts?.pending ?? pending.length
  const myApprovedCount = statusCounts?.approved ?? 0
  const myRejectedCount = statusCounts?.rejected ?? 0
  const historyCount = isApplicant ? totalCount : Math.max(0, totalCount - myPendingCount)

  const submitMutation = useMutation<unknown, unknown, LeaveApplicationPayload>({
    mutationFn: (d) => fetchApi('/api/leaves', { method: 'POST', body: JSON.stringify(d) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] })
      notify.success(L('Application Submitted', 'الطلب اتبعت'), { description: L('Your request is awaiting admin review.', 'طلبك مستني مراجعة الإدارة.') })
      setStartDate(''); setEndDate(''); setReason('')
    },
    onError: (e: unknown) => notify.error(L('Submission Failed', 'الإرسال فشل'), { description: getApiMessage(e) }),
  })

  const reviewMutation = useMutation<LeaveRequest & { needSubstitute?: { days: number; sessions: number } }, unknown, ReviewPayload>({
    mutationFn: ({ id, data }) =>
      fetchApi(`/api/leaves/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: (done, vars) => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] })
      const ok = vars.data.status === 'APPROVED'
      const cover = done?.needSubstitute?.sessions ?? 0
      const told = ok && cover > 0
        ? L(`Approved. ${cover} session(s) now need a substitute (Absence requests).`, `اتوافق على الإجازة. ${arCount(cover, AR_NOUN.session)} محتاجة بديل دلوقتي (طلبات الغياب).`)
        : ok
        ? L('Approved. The person was told, and the decision is final.', 'اتوافق على الإجازة، وصاحبها اتبلّغ، والقرار نهائي.')
        : L('Rejected. The person was told, and can ask again with other details.', 'الإجازة اترفضت، وصاحبها اتبلّغ ويقدر يطلب تاني بتفاصيل تانية.')
      notify.success(told)
      setActionFeedback(told)
      setReviewId(null); setRemarks('')
    },
    onError: (e: unknown) => notify.error(L('Review Failed', 'المراجعة فشلت'), { description: getApiMessage(e) }),
  })

  const deleteMutation = useMutation<unknown, unknown, string>({
    mutationFn: (id: string) => fetchApi(`/api/leaves/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] })
      notify.success(L('Request Removed', 'الطلب اتشال'), { description: L('The request has been deleted successfully.', 'الطلب اتمسح.') })
      setActionFeedback(L('The request was withdrawn.', 'الطلب اتسحب واتشال.'))
    },
    onError: (e: unknown) => notify.error(L('Delete Failed', 'المسح فشل'), { description: getApiMessage(e) }),
  })

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!startDate || !endDate || !reason.trim()) {
      notify.error(L('Missing Fields', 'في خانات ناقصة'), { description: L('Fill in all required fields.', 'املا الخانات المطلوبة.') }); return
    }
    if (new Date(endDate) < new Date(startDate)) {
      notify.error(L('Invalid Dates', 'التواريخ غلط'), { description: L('End date must be after start date.', 'تاريخ النهاية لازم يبقى بعد البداية.') }); return
    }
    setIsSubmitting(true)
    try { await submitMutation.mutateAsync({ leaveType, startDate, endDate, reason }) }
    finally { setIsSubmitting(false) }
  }

  const handleReview = async (status: 'APPROVED' | 'REJECTED') => {
    if (!reviewId) return
    setIsReviewing(true)
    try { await reviewMutation.mutateAsync({ id: reviewId, data: { status, remarks } }) }
    finally { setIsReviewing(false) }
  }

  // Block roles that neither apply nor review
  if (!isAdmin && !canApply) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-md mx-auto text-center p-6 space-y-4">
        <div className="p-4 bg-rose-50 rounded-full border border-rose-200 text-rose-600"><Lock className="w-10 h-10" /></div>
        <h2 className="text-2xl font-bold text-slate-800">{L('Access Restricted', 'الدخول مقفول')}</h2>
        <p className="text-slate-500 text-sm">{L('You have no permission for leaves.', 'إدارة الإجازات متاحة للي ليهم صلاحية الإجازات بس.')}</p>
      </div>
    )
  }

  const reviewTarget = pending.find(l => l.id === reviewId) ?? leaves.find(l => l.id === reviewId)

  return (
    // same frame as every list screen (PageFrame classes; the motion wrapper keeps the entry animation)
    <motion.div initial="initial" animate="animate" variants={staggerContainer} data-testid="page-frame" className="mx-auto max-w-7xl space-y-4 p-3.5 sm:p-6">
      <PageHeader
        icon={ICONS.leave}
        title={isAdmin ? L('Staff leaves', 'إجازات الموظفين') : L('My leaves', 'إجازاتي')}
        help={isAdmin
          ? L('Approve or reject the leave requests of the team. The person is told about your decision at once.', 'وافق أو ارفض طلبات إجازة الفريق. صاحب الطلب بيوصله القرار على طول.')
          : L('Ask for a leave here. The management reviews it and you are told about the decision.', 'اطلب إجازتك من هنا. الإدارة بتراجعها وبيوصلك القرار.')}
        more={isAdmin ? [{ label: L('Instructor absences', 'غياب المدربين'), href: '/dashboard/absence-requests' }, { label: L('Staff', 'الموظفين'), href: '/dashboard/staff' }] : []}
      />
      {isAdmin && <ScreenNumbers screen="leaves" />}
      {isAdmin && <AttentionLine screen="leaves" />}

      {actionFeedback && (
        <Card className="border-l-4 border-emerald-500 bg-emerald-50/80 p-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm text-emerald-800 leading-6">{actionFeedback}</p>
            <Button aria-label={L('Close', 'اقفل')} size="sm" variant="ghost" className="text-emerald-700 hover:text-emerald-900" onClick={() => setActionFeedback(null)}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column */}
        <motion.div variants={fadeUp(0.2)} className="lg:col-span-5 space-y-6">

          {/* Admin: Review Panel */}
          {isAdmin && reviewId && reviewTarget && (
            <Card className="border-[2px] border-amber-500/40 bg-amber-50/60 shadow-md animate-in fade-in duration-200">
              <CardHeader>
                <CardTitle className="text-amber-800 flex items-center gap-2 text-lg">
                  <UserCheck className="w-5 h-5 text-amber-600" /> {L('Evaluate Request', 'راجع الطلب')}
                </CardTitle>
                <CardDescription className="text-amber-700/80">
                  {L('Set your decision and add optional feedback for the applicant.', 'حدد قرارك وضيف ملاحظة لصاحب الطلب لو حابب.')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="bg-white border border-amber-200/50 p-4 rounded-xl text-sm space-y-1.5">
                  <p className="font-bold text-slate-800">{reviewTarget.applicantName} <span className="text-xs font-normal text-slate-500">({roleName(reviewTarget.applicantRole, L('en', 'ar') === 'ar' ? 'ar' : 'en')})</span></p>
                  <p className="text-xs text-slate-500">{L('Type:', 'النوع:')} <strong>{statusName(reviewTarget.leaveType)}</strong> &nbsp;|&nbsp; {new Date(reviewTarget.startDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))} → {new Date(reviewTarget.endDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}</p>
                  <p className="text-slate-600 italic text-xs mt-1">&ldquo;{reviewTarget.reason}&rdquo;</p>
                  <LeaveFacts id={reviewTarget.id} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">{L('Feedback Remarks (optional)', 'ملاحظات (اختياري)')}</label>
                  <Input placeholder={L('e.g. Approved as per HR policy', 'مثلاً: موافقة حسب لايحة الموظفين')} value={remarks} onChange={e => setRemarks(e.target.value)} />
                </div>
                <div className="flex gap-3">
                  <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold" disabled={isReviewing} onClick={() => handleReview('APPROVED')}>
                    {isReviewing ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Approve', 'وافق')}
                  </Button>
                  <Button className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold" disabled={isReviewing} onClick={() => handleReview('REJECTED')}>
                    {isReviewing ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Reject', 'ارفض')}
                  </Button>
                  <Button variant="outline" onClick={() => { setReviewId(null); setRemarks('') }}>{L('Cancel', 'إلغاء')}</Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Admin: placeholder when no review active */}
          {isAdmin && !reviewId && (
            // phones: hidden until a request is picked, so the waiting list comes first
            <Card className="hidden border border-slate-200 bg-slate-50/50 p-8 text-center shadow-sm lg:block">
              <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="font-bold text-slate-700">{L('Select a Request', 'اختار طلب')}</h3>
              <p className="text-xs text-slate-500 mt-1">{L('Press «Evaluate» on a waiting request to review it here.', 'دوس «راجع» على أي طلب مستني علشان تراجعه هنا.')}</p>
            </Card>
          )}

          {/* Staff: Application Form */}
          {canApply && (
            <Card className="border border-slate-200/80 shadow-md">
              <CardHeader>
                <CardTitle className="text-xl font-bold flex items-center gap-2">
                  <FileText className="w-5 h-5 text-indigo-600" /> {L('Apply for Leave', 'اطلب إجازة')}
                </CardTitle>
                <CardDescription className="text-slate-500">{L('Submit a formal absence request to the administration.', 'ابعت طلب إجازة رسمي للإدارة.')}</CardDescription>
              </CardHeader>
              <CardContent>
                <MyBalance />
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{L('Leave Type', 'نوع الإجازة')}</label>
                    <Select value={leaveType} onValueChange={(v: LeaveRequest['leaveType']) => setLeaveType(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CASUAL">{L('Casual Leave', 'إجازة عارضة')}</SelectItem>
                        <SelectItem value="SICK">{L('Sick Leave', 'إجازة مرضي')}</SelectItem>
                        <SelectItem value="MATERNITY">{L('Maternity Leave', 'إجازة وضع')}</SelectItem>
                        <SelectItem value="EMERGENCY">{L('Emergency Leave', 'إجازة طارئة')}</SelectItem>
                        <SelectItem value="OTHER">{L('Other / Special', 'أخرى / خاصة')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{L('Start Date', 'من تاريخ')}</label>
                      <DateInput value={startDate} onChange={e => setStartDate(e.target.value)} required />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{L('End Date', 'لحد تاريخ')}</label>
                      <DateInput value={endDate} onChange={e => setEndDate(e.target.value)} required />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{L('Reason', 'السبب')}</label>
                    <textarea rows={4} value={reason} onChange={e => setReason(e.target.value)}
                      placeholder={L('Provide a detailed explanation...', 'اكتب السبب بالتفصيل...')} required
                      className="w-full text-sm rounded-lg border border-slate-300/80 p-3 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
                  </div>
                  <Button type="submit" disabled={isSubmitting} className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-2.5 flex items-center justify-center gap-2">
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><span>{L('Submit Application', 'ابعت الطلب')}</span><ArrowRight className="w-4 h-4 rtl:rotate-180" /></>}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </motion.div>

        {/* Right Column: Request List */}
        <motion.div variants={fadeUp(0.3)} className="lg:col-span-7 space-y-6">
          {/* Pending Queue (admin) */}
          {isAdmin && (
            <Card className="border-[2px] border-indigo-500/30 shadow-md">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-lg font-bold text-indigo-700 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5" /> {L('Pending Approvals', 'مستني موافقة')}
                  {myPendingCount > 0 && <span className="ml-1 bg-indigo-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">{myPendingCount}</span>}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {isLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-slate-400"><Loader2 className="animate-spin w-5 h-5" /><span className="text-sm">{L('Loading...', 'بيحمّل...')}</span></div>
                ) : pending.length === 0 ? (
                  <div className="py-12 text-center text-slate-400"><Inbox className="w-10 h-10 mx-auto mb-2 text-slate-300" /><p className="text-sm">{L('No pending requests', 'مفيش طلبات مستنية')}</p></div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {pending.map(r => (
                      <div key={r.id} className="p-4 hover:bg-slate-50 transition-all flex justify-between items-start gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-800 text-sm">{r.applicantName}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-500">{roleName(r.applicantRole, L('en', 'ar') === 'ar' ? 'ar' : 'en')}</span>
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-[10px] font-bold text-indigo-600">{statusName(r.leaveType)}</span>
                          </div>
                          <p className="text-xs text-slate-500">{new Date(r.startDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })} – {new Date(r.endDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
                          <p className="text-xs text-slate-600 italic">&ldquo;{r.reason}&rdquo;</p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                            onClick={() => { setReviewId(r.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                            {L('Evaluate', 'راجع')}
                          </Button>
                          <Button aria-label={L('Delete', 'امسح')} disabled={deleteMutation.isPending} size="sm" variant="ghost" className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 h-auto"
                            onClick={async () => { if ((await ask(L('Remove this request and notify the applicant?', 'تشيل الطلب ده وتبلّغ صاحبه؟')))) deleteMutation.mutate(r.id) }}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {!isAdmin && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-3xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{L('Total Requests', 'كل الطلبات')}</p>
              <p className="mt-3 text-3xl font-semibold text-slate-900">{totalCount}</p>
              <p className="mt-2 text-xs text-slate-500">{L('Your leave requests', 'طلبات إجازتك')}</p>
            </div>
            <div className="rounded-3xl border border-amber-200/80 bg-amber-50/80 p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.24em] text-amber-700">{L('Pending', 'مستني')}</p>
              <p className="mt-3 text-3xl font-semibold text-amber-900">{myPendingCount}</p>
              <p className="mt-2 text-xs text-amber-700">{L('Requests awaiting review', 'طلبات مستنية مراجعة')}</p>
            </div>
            <div className="rounded-3xl border border-emerald-200/80 bg-emerald-50/80 p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.24em] text-emerald-700">{L('Approved', 'اتوافق')}</p>
              <p className="mt-3 text-3xl font-semibold text-emerald-900">{myApprovedCount}</p>
              <p className="mt-2 text-xs text-emerald-700">{L('Requests approved so far', 'طلبات اتوافق عليها')}</p>
            </div>
            <div className="rounded-3xl border border-rose-200/80 bg-rose-50/80 p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.24em] text-rose-700">{L('Rejected', 'اترفض')}</p>
              <p className="mt-3 text-3xl font-semibold text-rose-900">{myRejectedCount}</p>
              <p className="mt-2 text-xs text-rose-700">{L('Requests declined or withdrawn', 'طلبات اترفضت أو اتسحبت')}</p>
            </div>
          </div>}

          {/* History / Own Requests */}
          <Card className="border border-slate-200/80 shadow-md">
            <CardHeader className="border-b border-slate-100 pb-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                {isAdmin ? L('Decided requests', 'طلبات اتقرّر فيها') : L('My leave history', 'سجل إجازاتي')}
              </CardTitle>
              <p className="text-sm text-slate-500 mt-1">
                {isAdmin
                  ? `${historyCount} ${L('request(s)', 'طلب')}`
                  : `${historyCount} ${L('request(s)', 'طلب')} — ${myPendingCount} ${L('waiting', 'مستني')}، ${myApprovedCount} ${L('approved', 'اتوافق')}، ${myRejectedCount} ${L('rejected', 'اترفض')}`}
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-slate-400"><Loader2 className="animate-spin w-5 h-5" /></div>
              ) : sortedMyLeaves.length === 0 ? (
                <div className="py-14 text-center text-slate-400"><Inbox className="w-10 h-10 mx-auto mb-2 text-slate-300" /><p className="text-sm">{isAdmin ? L('Nothing yet', 'لسه مفيش') : L('You have not asked for a leave yet.', 'لسه ماطلبتش إجازة.')}</p></div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sortedMyLeaves.map(r => {
                    const Icon = STATUS_ICONS[r.status]
                    return (
                      <div key={r.id} className="p-4 hover:bg-slate-50/50 transition-all space-y-2">
                        <div className="flex justify-between items-start gap-4">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-800 text-sm">{r.applicantName}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-500">{roleName(r.applicantRole, L('en', 'ar') === 'ar' ? 'ar' : 'en')}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">{statusName(r.leaveType)}</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{new Date(r.startDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })} – {new Date(r.endDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
                            <p className="text-xs text-slate-500">{L('Submitted on', 'اتبعت يوم')} {new Date(r.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
                          </div>
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_STYLES[r.status]}`}>
                            <Icon className="w-3.5 h-3.5" />{statusName(r.status)}
                          </span>
                        </div>
                        <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs">
                          <p className="text-slate-600">{L('Reason:', 'السبب:')} &ldquo;{r.reason}&rdquo;</p>
                          <p className="mt-2 text-[11px] text-slate-500">
                            {r.status === 'PENDING'
                              ? isAdmin
                                ? L('Awaiting your review.', 'مستني مراجعتك.')
                                : L('Awaiting administrative decision.', 'مستني قرار الإدارة.')
                              : r.status === 'APPROVED'
                                ? L('This request has been approved.', 'الطلب اتوافق عليه.')
                                : r.status === 'CANCELLED'
                                  ? L('The management cancelled this leave.', 'الإدارة لغت الإجازة دي.')
                                  : L('This request has been rejected.', 'الطلب اترفض.')}
                          </p>
                          {r.reviewedName && (
                            <p className="mt-1.5 text-indigo-700 flex items-center gap-1 border-t border-slate-200/50 pt-1.5">
                              <User className="w-3 h-3" /> {r.reviewedName}: &ldquo;{r.remarks || L('No remarks', 'من غير ملاحظات')}&rdquo;
                            </p>
                          )}
                          {isAdmin && r.status === 'APPROVED' && r.endDate.slice(0, 10) >= cairoToday() && (
                            <div className="mt-3 flex justify-end">
                              <Button size="sm" variant="ghost" className="min-h-11 text-rose-600 hover:bg-rose-50 hover:text-rose-800" disabled={deleteMutation.isPending} data-testid="leave-cancel"
                                onClick={async () => { if (await ask(L(`Cancel ${r.applicantName}'s leave? The coming days are theirs again and any substitute is told.`, `تلغي إجازة ${r.applicantName}؟ الأيام الجاية هترجع عليه، ولو فيه بديل هيتبلّغ.`))) deleteMutation.mutate(r.id) }}>
                                {L('Cancel the leave', 'الغي الإجازة')}
                              </Button>
                            </div>
                          )}
                          {!isAdmin && r.status === 'PENDING' && (
                            <div className="mt-3 flex justify-end">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-rose-600 hover:text-rose-800 hover:bg-rose-50"
                                disabled={deleteMutation.isPending}
                                onClick={async () => {
                                  if ((await ask(L('Withdraw this pending leave request?', 'تسحب طلب الإجازة ده؟')))) {
                                    deleteMutation.mutate(r.id)
                                  }
                                }}
                              >
                                {L('Withdraw Request', 'اسحب الطلب')}
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </motion.div>
  )
}
