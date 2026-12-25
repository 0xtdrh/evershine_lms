'use client'

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { notify } from '@/lib/notify'
import { Wallet, FileText, Send, Calendar, Clock, CheckCircle, XCircle, UserCheck, Loader2, AlertTriangle, ShieldCheck, ShieldAlert, Timer, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { SessionShift } from '@/lib/validation/shift'
import { useSession } from 'next-auth/react'
import { shiftName, statusName } from '@/lib/i18n/status'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'

interface SalarySlip { id: string; month: string; netSalary: number; status: string; createdAt: string }
interface Application { id: string; title: string; description: string; type: string; status: string; createdAt: string; adminReply: string | null }

type ShiftInfo = {
  code: SessionShift; label: string; startTime: string; endTime: string; lateGraceMinutes: number
  today: { id: string; checkInTime: string | null; status: string; hrStatus: string | null; lateMinutes: number; penaltyAmount: number } | null
}
type MonthlyStats = { present: number; late: number; absent: number; leave: number; totalPenalty: number; gracePassesUsed: number; gracePassesAllowed: number }
type CheckInData = {
  teacher: { id: string; name: string }; defaultShift: string; shifts: ShiftInfo[]; monthlyStats: MonthlyStats
  history: Array<{ id: string; date: string; shift: string; status: string; hrStatus: string | null; lateMinutes: number; penaltyAmount: number; checkInTime: string | null; remarks: string | null }>
}
type HrTab = 'checkin' | 'salary' | 'applications'
const HR_TABS: Array<readonly [HrTab, typeof UserCheck, string]> = [
  ['checkin', UserCheck, 'My Attendance Record'],
  ['salary', Wallet, 'Salary Slips'],
  ['applications', FileText, 'My Applications'],
]

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function LiveClock() {
  const [time, setTime] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setTime(new Date()), 1000); return () => clearInterval(t) }, [])
  return (
    <div className="text-center">
      <p className="text-4xl font-mono font-bold tracking-wider text-slate-900">
        {time.toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
      </p>
      <p className="text-sm text-slate-500 mt-1">
        {time.toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
    </div>
  )
}

function detectActiveShift(shifts: ShiftInfo[]): ShiftInfo | null {
  const now = new Date()
  const mins = now.getHours() * 60 + now.getMinutes()
  for (const s of shifts) {
    const [sh, sm] = s.startTime.split(':').map(Number)
    const [eh, em] = s.endTime.split(':').map(Number)
    const start = sh * 60 + sm
    const end = eh * 60 + em
    // Active if within shift window (± 60 min buffer before start)
    if (mins >= start - 60 && mins <= end) return s
  }
  // Fallback: next upcoming shift
  for (const s of shifts) {
    const [sh, sm] = s.startTime.split(':').map(Number)
    if (mins < sh * 60 + sm) return s
  }
  return shifts[0] ?? null
}

function hrStatusMeta(status?: string | null) {
  switch (status) {
    case 'LATE':
      return { label: L('Marked late', 'متسجّل متأخر'), className: 'bg-amber-50 text-amber-800 border border-amber-200', Icon: AlertTriangle }
    case 'ABSENT':
      return { label: L('Marked absent', 'متسجّل غايب'), className: 'bg-red-50 text-red-800 border border-red-200', Icon: XCircle }
    case 'LEAVE':
      return { label: L('Marked leave', 'متسجّل إجازة'), className: 'bg-blue-50 text-blue-800 border border-blue-200', Icon: ShieldCheck }
    default:
      return { label: L('Marked present', 'متسجّل حاضر'), className: 'bg-emerald-50 text-emerald-800 border border-emerald-200', Icon: CheckCircle }
  }
}

function formatCheckInTime(value?: string | null) {
  return value ? new Date(value).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: '2-digit', minute: '2-digit', hour12: true }) : null
}

function hrStatusStripeClass(status?: string | null) {
  switch (status) {
    case 'LATE': return 'bg-amber-500'
    case 'ABSENT': return 'bg-red-500'
    case 'LEAVE': return 'bg-blue-500'
    case 'PRESENT': return 'bg-emerald-500'
    default: return 'bg-indigo-500'
  }
}

function hrStatusCardClass(status?: string | null) {
  switch (status) {
    case 'LATE': return 'bg-amber-50 border-amber-200'
    case 'ABSENT': return 'bg-red-50 border-red-200'
    case 'LEAVE': return 'bg-blue-50 border-blue-200'
    case 'PRESENT': return 'bg-emerald-50 border-emerald-200'
    default: return 'bg-slate-50 border-slate-200'
  }
}

export default function TeacherHRPage() {
  useI18n() // re-render on a language switch
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const isTeacher = session?.user?.role === 'TEACHER'
  const [activeTab, setActiveTab] = useState<HrTab>('checkin')
  // 2026-10-24 (owner): when instructors may not see their slips, the salary tab does not exist at all
  const { data: salarySettings } = useQuery({ queryKey: ['salary-settings'], queryFn: () => fetchApi<{ teacherSeesOwnSlips: boolean }>('/api/accountant/salary-slips/settings'), enabled: isTeacher })
  const showSalary = !!salarySettings?.teacherSeesOwnSlips
  const [isApplying, setIsApplying] = useState(false)
  const [formData, setFormData] = useState({ type: 'LEAVE', title: '', description: '' })

  const { data: checkInData, isLoading: isLoadingCheckIn } = useQuery({
    queryKey: ['teacher-check-in'],
    queryFn: () => fetchApi<CheckInData>('/api/teacher-portal/check-in'),
    enabled: isTeacher && activeTab === 'checkin',
  })

  const { data: salarySlips, isLoading: isLoadingSalary, isError: salaryHidden } = useQuery({
    queryKey: ['teacher-salary'],
    queryFn: () => fetchApi<SalarySlip[]>('/api/teacher-portal/salary'),
    enabled: isTeacher && activeTab === 'salary' && showSalary,
  })

  const { data: applications, isLoading: isLoadingApps } = useQuery({
    queryKey: ['teacher-applications'],
    queryFn: () => fetchApi<Application[]>('/api/teacher-portal/applications'),
    enabled: isTeacher && activeTab === 'applications',
  })

  const applyMutation = useMutation({
    mutationFn: (data: typeof formData) => fetchApi('/api/teacher-portal/applications', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => { notify.success(L('Application submitted successfully', 'الطلب اتبعت')); queryClient.invalidateQueries({ queryKey: ['teacher-applications'] }); setIsApplying(false); setFormData({ type: 'LEAVE', title: '', description: '' }) },
    onError: (err: unknown) => notify.error(getErrorMessage(err, L('Failed to submit application', 'الطلب ماتبعتش'))),
  })

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); applyMutation.mutate(formData) }

  if (!isTeacher) return <div className="p-8 text-center text-gray-500">{L('Access Restricted', 'الدخول مقفول')}</div>

  const activeShift = checkInData ? detectActiveShift(checkInData.shifts) : null
  const stats = checkInData?.monthlyStats
  const graceRemaining = stats ? Math.max(0, stats.gracePassesAllowed - stats.gracePassesUsed) : 1
  const activeTodayMeta = activeShift?.today ? hrStatusMeta(activeShift.today.hrStatus) : null

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">{L('My HR Portal', 'شؤون الموظفين')}</h1>
        <p className="text-gray-500">{L('View your attendance records, salary slips, and applications.', 'حضورك، وقسايم مرتبك، وطلباتك.')}</p>
      </div>

      <div className="flex border-b border-gray-200 flex-wrap">
        {HR_TABS.filter(([key]) => key !== 'salary' || showSalary).map(([key, Icon, label]) => (
          <button key={key} className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${activeTab === key ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`} onClick={() => setActiveTab(key)}>
            <span className="flex items-center gap-2"><Icon className="w-4 h-4" /> {({ checkin: L('My attendance', 'حضوري'), salary: L('Salary slips', 'قسايم المرتب'), applications: L('My requests', 'طلباتي') } as Record<string, string>)[key] ?? label}</span>
          </button>
        ))}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          ATTENDANCE TAB — Read-only HR record maintained by administration
          ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'checkin' && (
        <div className="space-y-5">
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-sm text-indigo-850 dark:text-indigo-900 flex items-start gap-3 shadow-sm">
            <Info className="w-5 h-5 mt-0.5 text-indigo-600 flex-shrink-0" />
            <div>
              <p className="font-bold text-indigo-905">{L('Official HR Attendance Log', 'سجل الحضور الرسمي')}</p>
              <p className="text-xs mt-0.5 opacity-90 leading-relaxed">
                {L('Your attendance and check-in times are officially managed by the campus administration. Discrepancies, leaves, or corrections must be processed through your campus administrator or by submitting an application.', 'حضورك ومواعيد وصولك بتسجّلها إدارة الفرع. أي تصحيح أو إجازة بيتم عن طريق إدارة الفرع أو بطلب.')}
              </p>
            </div>
          </div>

          {isLoadingCheckIn ? (
            <div className="flex items-center gap-2 text-gray-500 py-16 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> {L('Loading attendance data…', 'بيحمّل الحضور…')}</div>
          ) : (
            <>
              {/* ── Main Attendance Card ───────────────────────────────── */}
              <Card className="border-slate-200 shadow-md overflow-hidden">
                <div className={`h-1.5 ${hrStatusStripeClass(activeShift?.today?.hrStatus)}`} />
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Timer className="w-5 h-5 text-indigo-600" />
                        {L("Today's attendance", 'حضور النهارده')}
                      </CardTitle>
                      <CardDescription className="mt-1">
                        {new Date().toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' })}
                      </CardDescription>
                    </div>
                    {activeShift && (
                      <Badge variant="outline" className="text-sm px-3 py-1 font-medium">
                        {shiftName(activeShift.code)} · {activeShift.startTime} – {activeShift.endTime}
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-6">
                  {/* Live Clock + Check-in Button */}
                  <div className="bg-gradient-to-b from-slate-50 to-white border border-slate-100 rounded-xl p-6 text-center space-y-5">
                    <LiveClock />

                    {activeShift?.today && activeTodayMeta ? (
                      <div className="space-y-2">
                        <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold ${activeTodayMeta.className}`}>
                          <activeTodayMeta.Icon className="w-4 h-4" />
                          {activeTodayMeta.label}
                          {formatCheckInTime(activeShift.today.checkInTime) ? ` · ${formatCheckInTime(activeShift.today.checkInTime)}` : ''}
                        </div>
                        <p className="text-xs text-slate-500">
                          {activeShift.today.lateMinutes > 0 ? L(`${activeShift.today.lateMinutes} min late`, `متأخر ${arCount(activeShift.today.lateMinutes, AR_NOUN.minute)}`) : L('Recorded by campus administration', 'سجّلته إدارة الفرع')}
                          {activeShift.today.penaltyAmount > 0 ? L(` · Penalty: EGP ${activeShift.today.penaltyAmount}`, ` · جزاء: ${activeShift.today.penaltyAmount} ج.م`) : ''}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-sm text-slate-500">
                          {L('Attendance is recorded by campus administration.', 'الحضور بتسجّله إدارة الفرع.')}
                          {activeShift ? L(` Grace period: ${activeShift.lateGraceMinutes} minutes after shift start.`, ` السماح: ${arCount(activeShift.lateGraceMinutes, AR_NOUN.minute)} بعد بداية الوردية.`) : ''}
                        </p>
                        <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-200">
                          {L('Not marked yet', 'لسه ماتسجلش')}
                        </Badge>
                      </div>
                    )}
                  </div>

                  {/* All shifts quick view */}
                  <div className="grid sm:grid-cols-3 gap-3">
                    {(checkInData?.shifts ?? []).map((s) => {
                      const meta = hrStatusMeta(s.today?.hrStatus)
                      return (
                        <div key={s.code} className={`flex items-center justify-between p-3 rounded-lg border text-sm ${hrStatusCardClass(s.today?.hrStatus)}`}>
                          <div>
                            <p className="font-medium text-slate-800">{shiftName(s.code)}</p>
                            <p className="text-xs text-slate-500">{s.startTime} – {s.endTime}</p>
                          </div>
                          {s.today ? (
                            <Badge variant="outline" className={`text-xs ${meta.className}`}>
                              {formatCheckInTime(s.today.checkInTime) ?? statusName(s.today.status)}
                            </Badge>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* ── Monthly Summary Strip ─────────────────────────────── */}
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-emerald-700">{stats.present}</p>
                    <p className="text-xs text-emerald-600 font-medium mt-1">{L('Present', 'حاضر')}</p>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-amber-700">{stats.late}</p>
                    <p className="text-xs text-amber-600 font-medium mt-1">{L('Late', 'متأخر')}</p>
                  </div>
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-red-700">{stats.absent}</p>
                    <p className="text-xs text-red-600 font-medium mt-1">{L('Absent', 'غايب')}</p>
                  </div>
                  {!!stats.gracePassesAllowed && <div className={`border rounded-xl p-4 text-center ${graceRemaining > 0 ? 'bg-blue-50 border-blue-200' : 'bg-orange-50 border-orange-200'}`}>
                    <p className="text-2xl font-bold flex items-center justify-center gap-1">
                      {graceRemaining > 0 ? <ShieldCheck className="w-5 h-5 text-blue-600" /> : <ShieldAlert className="w-5 h-5 text-orange-600" />}
                      <span className={graceRemaining > 0 ? 'text-blue-700' : 'text-orange-700'}>{graceRemaining}</span>
                    </p>
                    <p className={`text-xs font-medium mt-1 ${graceRemaining > 0 ? 'text-blue-600' : 'text-orange-600'}`}>{L('Grace Left', 'السماح الباقي')}</p>
                  </div>}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-slate-700">{egp(stats.totalPenalty)}</p>
                    <p className="text-xs text-slate-500 font-medium mt-1">{L('Total Penalty', 'إجمالي الجزاءات')}</p>
                  </div>
                </div>
              )}

              {/* S2569: with no free late day in the policy, a new instructor with no late day read «your monthly grace pass has been used» */}
              {/* ── Grace Policy Notice ───────────────────────────────── */}
              {!!stats?.gracePassesAllowed && <div className={`flex items-start gap-3 p-4 rounded-lg border text-sm ${graceRemaining > 0 ? 'bg-blue-50/50 border-blue-100 text-blue-800' : 'bg-orange-50/50 border-orange-100 text-orange-800'}`}>
                {graceRemaining > 0 ? <ShieldCheck className="w-5 h-5 mt-0.5 flex-shrink-0" /> : <ShieldAlert className="w-5 h-5 mt-0.5 flex-shrink-0" />}
                <div>
                  <p className="font-semibold">{graceRemaining > 0 ? L('Grace pass available', 'عندك سماح تأخير') : L('Grace pass used', 'سماح التأخير اتستخدم')}</p>
                  <p className="text-xs mt-0.5 opacity-80">
                    {graceRemaining > 0
                      ? L('You have 1 penalty-free late arrival allowed this month. Arrivals beyond 30 minutes after shift start are considered late.', 'مسموحلك تتأخر مرة واحدة الشهر ده من غير خصم. الوصول بعد بداية الشيفت بـ 30 دقيقة بيتحسب تأخير.')
                      : L('Your monthly grace pass has been used. Any further late arrivals will incur penalty deductions from your salary.', 'سماح التأخير بتاع الشهر اتستخدم. أي تأخير تاني هيتخصم من المرتب.')}
                  </p>
                </div>
              </div>}

              {/* ── Monthly History Table ─────────────────────────────── */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg">{L("This month's log", 'سجل الشهر')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {(checkInData?.history ?? []).length === 0 ? (
                    <p className="text-sm text-gray-500 py-4 text-center">{L('No attendance records this month.', 'مفيش حضور متسجل الشهر ده.')}</p>
                  ) : (
                    <div className="border rounded-lg overflow-hidden">
                      <Table>
                        <TableHeader className="bg-slate-50">
                          <TableRow>
                            <TableHead>{L('Date', 'التاريخ')}</TableHead>
                            <TableHead>{L('Shift', 'الوردية')}</TableHead>
                            <TableHead>{L('Status', 'الحالة')}</TableHead>
                            <TableHead>{L('Check-in', 'الوصول')}</TableHead>
                            <TableHead>{L('Late', 'متأخر')}</TableHead>
                            <TableHead className="text-right">{L('Penalty', 'الجزاء')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {checkInData!.history.map((r) => (
                            <TableRow key={r.id}>
                              <TableCell className="font-medium">{new Date(r.date).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: '2-digit', month: 'short' })}</TableCell>
                              <TableCell>{shiftName(r.shift)}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={
                                  r.hrStatus === 'PRESENT' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                  r.hrStatus === 'LATE' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                  r.hrStatus === 'ABSENT' ? 'bg-red-50 text-red-700 border-red-200' :
                                  'bg-blue-50 text-blue-700 border-blue-200'
                                }>
                                  {({ PRESENT: L('Present', 'حاضر'), LATE: L('Late', 'متأخر'), ABSENT: L('Absent', 'غايب'), LEAVE: L('Leave', 'إجازة'), EXCUSED: L('Excused', 'بعذر') } as Record<string, string>)[r.hrStatus ?? r.status] ?? (r.hrStatus ?? r.status)}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: '2-digit', minute: '2-digit', hour12: true }) : r.remarks ?? '—'}
                              </TableCell>
                              <TableCell>{r.lateMinutes > 0 ? L(`${r.lateMinutes} min`, `${arCount(r.lateMinutes, AR_NOUN.minute)}`) : '—'}</TableCell>
                              <TableCell className="text-right">{r.penaltyAmount > 0 ? egp(r.penaltyAmount) : '—'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ═══════ SALARY TAB ═══════ */}
      {activeTab === 'salary' && showSalary && (
        <Card className="border-gray-200 shadow-sm">
          <CardHeader className="pb-4"><CardTitle className="text-lg">{L('Salary History', 'سجل المرتبات')}</CardTitle><CardDescription>{L('View your monthly processed salary slips.', 'قسايم مرتبك الشهرية.')}</CardDescription>
            {/* 2026-10-26: his pay statement (session by session) — only shown while slips are visible to instructors */}
            {session?.user?.id && <a href={`/reports/teacher-pay/${session.user.id}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex w-fit items-center rounded-md border px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50">{L('My pay statement (session by session)', 'كشف أجري (حصة بحصة)')}</a>}
          </CardHeader>
          <CardContent>
            {isLoadingSalary ? (<div className="text-center py-8 text-gray-500">{L('Loading salary data...', 'بيحمّل المرتبات...')}</div>
            ) : salaryHidden ? (
              <div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed"><Wallet className="w-8 h-8 text-gray-400 mx-auto mb-3" /><p className="text-sm text-gray-600">{L('Salary slips are not shown here. Ask the accounts office.', 'قسايم المرتب مش ظاهرة هنا. اسأل الحسابات.')}</p></div>
            ) : !salarySlips?.length ? (
              <div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed"><Wallet className="w-8 h-8 text-gray-400 mx-auto mb-3" /><h3 className="text-sm font-medium text-gray-900">{L('No salary slips generated', 'مفيش قسايم')}</h3><p className="text-sm text-gray-500 mt-1">{L('Your salary slips will appear here once processed by the accountant.', 'القسايم هتظهر هنا لما المحاسب يطلعها.')}</p></div>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-gray-50"><TableRow><TableHead>{L('Month', 'الشهر')}</TableHead><TableHead>{L('Generated On', 'اتعملت يوم')}</TableHead><TableHead>{L('Status', 'الحالة')}</TableHead><TableHead className="text-right">{L('Net Salary', 'صافي المرتب')}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {salarySlips?.map((slip) => (
                      <TableRow key={slip.id}>
                        <TableCell className="font-medium text-gray-900">{L(slip.month, (() => { const d = new Date(`1 ${slip.month} UTC`); return isNaN(d.getTime()) ? slip.month : d.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' }) })())}</TableCell>
                        <TableCell className="text-sm text-gray-500">{new Date(slip.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}</TableCell>
                        <TableCell><span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${slip.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>{({ PAID: L('Paid', 'اتصرف'), ISSUED: L('Issued', 'اتطلعت'), CANCELLED: L('Cancelled', 'اتلغت') } as Record<string, string>)[slip.status] ?? slip.status}</span></TableCell>
                        <TableCell className="text-right font-medium text-gray-900">{egp(Number(slip.netSalary))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ═══════ APPLICATIONS TAB ═══════ */}
      {activeTab === 'applications' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <Button onClick={() => setIsApplying(!isApplying)} className="gap-2">
              {isApplying ? L('Cancel', 'إلغاء') : <><Send className="w-4 h-4" /> {L('New Application', 'طلب جديد')}</>}
            </Button>
          </div>
          {isApplying && (
            <Card className="border-indigo-100 shadow-sm">
              <CardHeader className="bg-indigo-50/50 pb-4"><CardTitle className="text-lg">{L('Submit New Application', 'ابعت طلب جديد')}</CardTitle><CardDescription>{L('Submit leave requests, advance salary requests, or general applications to HR.', 'ابعت طلب إجازة، أو سلفة، أو أي طلب لشؤون الموظفين.')}</CardDescription></CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>{L('Application Type', 'نوع الطلب')}</Label>
                      <Select value={formData.type} onValueChange={(val) => setFormData(prev => ({ ...prev, type: val }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LEAVE">{L('Leave Request', 'طلب إجازة')}</SelectItem>
                          <SelectItem value="ADVANCE_SALARY">{L('Advance Salary Request', 'طلب سلفة')}</SelectItem>
                          <SelectItem value="PROGRESS_UPDATE">{L('Course Progress Update', 'تحديث سير الكورس')}</SelectItem>
                          <SelectItem value="OTHER">{L('Other Query', 'استفسار تاني')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2"><Label>{L('Subject / Title *', 'العنوان *')}</Label><Input required placeholder={L('e.g. Sick leave for 2 days', 'مثلاً: إجازة مرضي يومين')} value={formData.title} onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))} /></div>
                  </div>
                  <div className="space-y-2"><Label>{L('Details / Reason *', 'التفاصيل / السبب *')}</Label><Textarea required rows={4} placeholder={L('Provide detailed reasons for your application...', 'اكتب السبب بالتفصيل...')} value={formData.description} onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))} /></div>
                  <div className="flex justify-end pt-2"><Button type="submit" disabled={applyMutation.isPending}>{applyMutation.isPending ? L('Sending…', 'بيتبعت…') : L('Send to the office', 'ابعت للإدارة')}</Button></div>
                </form>
              </CardContent>
            </Card>
          )}
          <Card className="border-gray-200 shadow-sm">
            <CardHeader className="pb-4"><CardTitle className="text-lg">{L('Previous Applications', 'الطلبات السابقة')}</CardTitle></CardHeader>
            <CardContent>
              {isLoadingApps ? (<div className="text-center py-8 text-gray-500">{L('Loading applications...', 'بيحمّل الطلبات...')}</div>
              ) : !applications?.length ? (<div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed text-sm text-gray-500">{L('No applications found.', 'مفيش طلبات.')}</div>
              ) : (
                <div className="space-y-4">
                  {applications?.map((app) => (
                    <div key={app.id} className="p-4 border rounded-lg bg-white shadow-sm flex flex-col md:flex-row gap-4 justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-700">{statusName(app.type)}</span>
                          <span className={`text-xs font-medium flex items-center gap-1 ${app.status === 'APPROVED' ? 'text-green-600' : app.status === 'REJECTED' ? 'text-red-600' : 'text-yellow-600'}`}>
                            {app.status === 'APPROVED' ? <CheckCircle className="w-3.5 h-3.5" /> : app.status === 'REJECTED' ? <XCircle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                            {statusName(app.status)}
                          </span>
                        </div>
                        <h3 className="font-semibold text-gray-900">{app.title}</h3>
                        <p className="text-sm text-gray-600 mt-1 whitespace-pre-line">{app.description}</p>
                        {app.adminReply && (<div className="mt-3 p-3 bg-gray-50 rounded-md border text-sm text-gray-800"><strong>{L('Admin Reply:', 'رد الإدارة:')}</strong> {app.adminReply}</div>)}
                      </div>
                      <div className="text-xs text-gray-400 md:text-right flex items-start gap-1 justify-end"><Calendar className="w-3.5 h-3.5" />{new Date(app.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}</div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
