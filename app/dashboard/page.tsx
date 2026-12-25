'use client'
import { collectionHref } from '@/lib/navigation/collection'
import { PasskeyCard } from '@/components/security/Passkey'

import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { SpotlightCards } from '@/components/spotlight/SpotlightView'
import { FoldSection } from '@/components/ui/fold-section'
import { useEffect, useState } from 'react'
import { FollowUpsWidget } from '@/components/dashboard/FollowUpsWidget'
import { StudentPortalWalletCard } from '@/components/portal/StudentPortalWalletCard'
import { CourseRatingAsk } from '@/components/ratings/CourseRatingAsk'
import { StudentRatingCard } from '@/components/portal/StudentRatingCard'
import { RoleInsights } from '@/components/dashboard/RoleInsights'
import { TodayTasks } from '@/components/dashboard/TodayTasks'
import { PayReceivedCard } from '@/components/dashboard/PayReceivedCard'
import { QuickActions } from '@/components/dashboard/QuickActions'
import { AppCard } from '@/components/pwa/AppCard'
import { AnnouncementFeed } from '@/components/announcements/AnnouncementFeed'
import { BirthdayBanner } from '@/components/birthdays/BirthdayBanner'
import { AttendanceTimeline } from '@/components/attendance/AttendanceTimeline'
import { StudentReportsList } from '@/components/reports/StudentReportsList'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi, PaginatedResult } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Users, GraduationCap, DollarSign, AlertCircle,
  TrendingUp, CheckCircle, Calendar, UserPlus,
  CreditCard, ClipboardCheck, BookOpen, Award,
  MapPin, School, Wallet, ReceiptText, Banknote, BarChart2, AlertOctagon
} from 'lucide-react'
import { TodaySessions } from '@/components/dashboard/TodaySessions'
import { WaitingNeedsCard } from '@/components/dashboard/WaitingNeedsCard'
import { HomeNumbersCard } from '@/components/dashboard/HomeNumbersCard'
import { HomeArranger, useHomeCards } from '@/components/dashboard/HomeArranger'
import { EnglishNameCard } from '@/components/dashboard/EnglishNameCard'
import type { HomeCard } from '@/lib/home/cards'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Skeleton } from '@/components/ui/skeleton'
import { egp } from '@/lib/i18n/money'
import { L, useI18n } from '@/lib/i18n/client'
import { designationLabel } from '@/lib/i18n/designations'

// Shape returned by GET /api/dashboard
interface DashboardData {
  scope?: string[] | null
  students: {
    total: number
    active: number
    feePending: number
    feeOverdue: number
  }
  teachers: { total: number }
  finance: {
    totalCollected: number
    totalPending: number
    reserveFundBalance: number
    metricSource?: string
    latestReserveContribution: {
      amount: number
      periodLabel: string
      transactionDate: string
    } | null
  }
  attendance: {
    todayPresent: number
    todayTotal: number
    attendanceRate: number
    metricSource?: string
  }
  upcomingExams: Array<{
    id: string
    name: string
    startDate: string
    endDate: string
    class: { name: string }
  }>
  recentAdmissions: Array<{
    id: string
    firstName: string
    lastName: string
    registrationNumber: string
    admissionDate: string
    campus: { name: string }
    batch: { name: string }
  }>
}

function StatCard({
  title, value, sub, icon: Icon, color, href
}: {
  title: string
  value: string | number
  sub?: string
  icon: React.ComponentType<{ className?: string }>
  color: string
  href?: string
}) {
  const content = (
    <Card className="group hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-500 mb-1">{title}</p>
            <p className={`text-3xl font-bold ${color}`}>{value}</p>
            {sub && <p className="text-xs text-gray-400 mt-1.5">{sub}</p>}
          </div>
          <div className={`p-3 rounded-xl ${color.replace('text-', 'bg-').replace('-600', '-50').replace('-700', '-50')} transition-transform duration-200 group-hover:scale-110`}>
            <Icon className={`w-6 h-6 ${color}`} />
          </div>
        </div>
      </CardContent>
    </Card>
  )
  return href ? <Link href={href}>{content}</Link> : content
}

function SkeletonCard() {
  return (
    <Card>
      <CardContent className="p-6">
        <Skeleton className="h-4 w-24 mb-2" />
        <Skeleton className="h-8 w-16 mb-1" />
        <Skeleton className="h-3 w-32" />
      </CardContent>
    </Card>
  )
}

export default function DashboardPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const router = useRouter()
  const [renderedAt] = useState(() => Date.now())
  const role = session?.user?.role as string | undefined
  const isAdminOrAbove = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const isAccountant = role === 'ACCOUNTANT'
  const roleHomePath =
    role === 'TEACHER'
      ? '/dashboard/teacher'
      : role === 'PARENT' || role === 'GUARDIAN'
        ? '/dashboard/parent-home' // phase 2 (28/11): the new mobile home
        : null

  // WHY: Role-specific workspaces must not render the generic dashboard first.
  // The generic page loads cross-module widgets; teachers/guardians have dedicated
  // portals and should be redirected before those widgets execute.
  useEffect(() => {
    if (roleHomePath) {
      router.replace(roleHomePath + window.location.search) // ?splash=1 and the like stay
    }
  }, [roleHomePath, router])
  const isFinanceStaff = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(role || '')
  const isTeacher = role === 'TEACHER'
  const { cards: homeCards } = useHomeCards(role ?? '')

  const { data, isLoading, error } = useQuery<DashboardData>({
    queryKey: ['dashboard-metrics'],
    queryFn: () => fetchApi<DashboardData>('/api/dashboard'),
    refetchInterval: 5 * 60 * 1000,
    staleTime: 2 * 60 * 1000,
    // training note 15 (16/12): the branch staff see the numbers too (they were 0 for a secretary: the query never ran);
    // money cards stay admin / accountant only below
    enabled: isAdminOrAbove || isAccountant || role === 'BRANCH_MANAGER' || role === 'SECRETARY' || role === 'MARKETING'
  })

  const { data: leaveSummary } = useQuery<PaginatedResult<{ id: string }>>({
    queryKey: ['dashboard-leaves-summary', 'pending'],
    queryFn: () => fetchPaginatedApi<{ id: string }>('/api/leaves?status=PENDING&limit=1'), // only the waiting ones
    enabled: isAdminOrAbove || isFinanceStaff,
  })

  const leaveCount = leaveSummary?.pagination.total ?? 0

  const [activityFeed, setActivityFeed] = useState<any[]>([])
  const [activityAll, setActivityAll] = useState(false) // training note 17: 5 lines, «show all» for the rest

  const { data: studentProfile, isLoading: isLoadingStudent } = useQuery<any>({
    queryKey: ['student-profile', session?.user?.id],
    queryFn: () => fetchApi<any>(`/api/students/profile`),
    enabled: role === 'STUDENT'
  })

  // 2026-10-24: the attendance tile showed "--"; it now shows the real attendance % of the student's groups
  const { data: myAttendance } = useQuery<{ overall: { pct: number | null; sessions: number } }>({
    queryKey: ['my-attendance', studentProfile?.id],
    queryFn: () => fetchApi(`/api/students/${studentProfile.id}/attendance-timeline`),
    enabled: role === 'STUDENT' && !!studentProfile?.id,
  })

  const { data: teacherProfileRaw, isLoading: isLoadingTeacher } = useQuery<any>({
    queryKey: ['teacher-profile', session?.user?.id],
    queryFn: () => fetchApi<any>(`/api/teachers/profile`),
    enabled: role === 'TEACHER' && !roleHomePath
  })
  const teacherProfile = teacherProfileRaw ?? null

  useEffect(() => {
    const loadActivity = async () => {
      if (!session?.user || roleHomePath) return

      try {
        const response = await fetch('/api/activity-log')
        const data = await response.json()
        if (data?.success) {
          setActivityFeed(Array.isArray(data.data) ? data.data : [])
        }
      } catch {
        setActivityFeed([])
      }
    }

    loadActivity()
  }, [session?.user, roleHomePath])

  const { data: teacherTimetable, isLoading: isLoadingTimetable } = useQuery<any>({
    queryKey: ['teacher-timetable', teacherProfile?.id],
    queryFn: () => fetchApi<any>(`/api/teachers/${teacherProfile?.id}/timetable`),
    enabled: !!teacherProfile?.id
  })

  const teacherTimetableSlots = Array.isArray(teacherTimetable)
    ? teacherTimetable
    : teacherTimetable?.data ?? []

  // Normalizing JS dayOfWeek to DB dayOfWeek (0=Monday, ..., 6=Sunday)
  const jsDay = new Date().getDay()
  const dbDay = jsDay === 0 ? 6 : jsDay - 1
  const todayClasses = teacherTimetableSlots.filter((slot: any) => slot.dayOfWeek === dbDay)

  // Quick actions vary by role
  const quickActions = [
    ...(isAdminOrAbove ? [
      { label: L('New Admission', 'تسجيل جديد'), href: '/dashboard/students/admission', icon: UserPlus, color: 'bg-blue-600 hover:bg-blue-700' },
      { label: L('Generate Challan', 'اعمل فاتورة'), href: '/dashboard/fees/generate', icon: CreditCard, color: 'bg-green-600 hover:bg-green-700' },
    ] : []),
    ...(isTeacher || isAdminOrAbove ? [
      { label: L('Mark Attendance', 'سجّل الحضور'), href: '/dashboard/attendance/sections', icon: ClipboardCheck, color: 'bg-purple-600 hover:bg-purple-700' },
    ] : []),
    ...(isAdminOrAbove ? [
      { label: L('Add Teacher', 'ضيف مدرب'), href: '/dashboard/teachers/new', icon: GraduationCap, color: 'bg-orange-600 hover:bg-orange-700' },
    ] : []),
    ...(isFinanceStaff ? [
      { label: L('Finance Hub', 'ملخص الحسابات'), href: '/dashboard/accountant', icon: Wallet, color: 'bg-teal-600 hover:bg-teal-700' },
      { label: L('Expense Ledger', 'المصاريف'), href: '/dashboard/accountant/expenses', icon: ReceiptText, color: 'bg-amber-600 hover:bg-amber-700' },
      { label: L('Financial Reports', 'التقارير المالية'), href: '/dashboard/accountant/reports', icon: BarChart2, color: 'bg-emerald-600 hover:bg-emerald-700' },
      { label: L('Payroll Ledger', 'المرتبات'), href: '/dashboard/salaries', icon: Banknote, color: 'bg-indigo-600 hover:bg-indigo-700' },
    ] : []),
    ...((isAdminOrAbove || isFinanceStaff) ? [
      { label: leaveCount > 0 ? `${L('Leave requests', 'طلبات الإجازة')} (${leaveCount} ${L('waiting', 'مستني')})` : L('Leave requests', 'طلبات الإجازة'), href: '/dashboard/leaves', icon: Calendar, color: 'bg-amber-600 hover:bg-amber-700' },
    ] : []),
  ]

  if (error) return (
    <div className="bg-destructive/10 border border-destructive/20 p-4 rounded-lg flex items-center gap-3 text-destructive">
      <AlertCircle className="w-5 h-5 flex-shrink-0" />
      <div>
        <p className="font-medium">{L('Failed to load dashboard', 'الصفحة الرئيسية ماحمّلتش')}</p>
        <p className="text-sm">{(error as Error).message}</p>
      </div>
    </div>
  )

  if (roleHomePath) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-sm text-slate-500">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <span>{L('Opening your workspace…', 'بنفتح صفحتك…')}</span>
        </div>
      </div>
    )
  }

  const isStaffHome = !!role && !['STUDENT', 'PARENT', 'GUARDIAN'].includes(role)
  // S329 + S330 (screens batch 3-ب): the staff home = the role's cards in the person's own order (CSS order keeps the JSX
  // where it is); a hidden card is not rendered at all. Students keep their page as it was.
  const show = (k: HomeCard) => !isStaffHome || homeCards.includes(k)
  const ord = (k: HomeCard, after = 0): React.CSSProperties | undefined => (isStaffHome ? { order: 10 + homeCards.indexOf(k) * 2 + after } : undefined)
  return (
    <div className="flex flex-col gap-6">
      <BirthdayBanner />
      {/* Header — S112/S113 (30/11): the title comes first on every home page */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          {role === 'STUDENT' && (
            <div className="bg-blue-100 text-blue-700 p-2 rounded-lg">
              <GraduationCap className="w-5 h-5" />
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900">
            {role === 'STUDENT' ? L('Student Portal', 'بوابة الطالب') : L('Welcome back', 'أهلاً بيك')}{session?.user?.name ? `${L(', ', '، ')}${session.user.name.split(' ')[0]}` : ''}
          </h1>
        </div>
        <p className="text-gray-500 mt-1">
          {new Date().toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Africa/Cairo' })}
        </p>
      </div>
      {isStaffHome && <div className="-mt-3 flex justify-end print:hidden"><HomeArranger role={role!} /></div>}
      {/* S1008 (owner 15/12): the English name until it is written (students, instructors, staff) */}
      {/* training note 18 (16/12): for the staff it sits under their work cards (order 200), not on top of «today» */}
      {(isStaffHome || role === 'STUDENT') && <div style={isStaffHome ? { order: 200 } : undefined}><EnglishNameCard student={role === 'STUDENT'} /></div>}
      {/* passkey (schools part ب piece 3): a student may turn the fingerprint sign-in on too */}
      {role === 'STUDENT' && <PasskeyCard offer />}
      {/* screens batch 1 (owner 4/12): for the staff the home page starts with «your work today», then their numbers */}
      {isStaffHome && show('quick') && <div style={ord('quick')}><QuickActions /></div>}
      {/* S2421: my paid salary waits for «received» (shows only when there is one) */}
      {isStaffHome && <div style={{ order: -1 }}><PayReceivedCard /></div>}
      {isStaffHome && show('tasks') && <div style={ord('tasks')}><TodayTasks /></div>}
      {isStaffHome && show('sessions') && <div style={ord('sessions')}><TodaySessions /></div>}
      {isStaffHome && show('money') && <div style={ord('money')}><HomeNumbersCard screen="collection" title={['Money today', 'فلوس النهارده']} href={collectionHref(role)} icon={Banknote} need={['fees', 'read']} /></div>}
      {isStaffHome && show('complaints') && <div style={ord('complaints')}><HomeNumbersCard screen="complaints" title={['Open complaints', 'الشكاوى المفتوحة']} href="/dashboard/complaints" icon={AlertOctagon} need={['complaints', 'read']} /></div>}
      {isStaffHome && show('needs') && <div className="empty:hidden" style={ord('needs')}><WaitingNeedsCard /></div>}
      {isStaffHome && show('insights') && <div style={ord('insights')}><RoleInsights /></div>}
      {/* 6-3: «needed from you» cards (students, staff) */}
      {role !== 'PARENT' && role !== 'GUARDIAN' && show('spotlight') && <div style={ord('spotlight')}><SpotlightCards /></div>}
      {role && show('announcements') && <div style={ord('announcements')}><AnnouncementFeed compact /></div>}
      {role && show('app') && <div style={ord('app')}><AppCard compact /></div>}
      {!isStaffHome && role !== 'STUDENT' && <RoleInsights />}
      {show('followups') && <div style={ord('followups')}><FollowUpsWidget /></div>}
      <StudentRatingCard />
      {role === 'STUDENT' && <CourseRatingAsk self />}
      {role === 'STUDENT' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 bg-gradient-to-br from-blue-600 to-indigo-700 text-white overflow-hidden relative">
            <div className="absolute right-0 bottom-0 opacity-10 translate-x-1/4 translate-y-1/4">
              <School className="w-64 h-64" />
            </div>
            <CardContent className="p-8 relative z-10">
              <h2 className="text-2xl font-bold mb-2">{L('Welcome to TechNova!', 'أهلاً بيك في TechNova!')}</h2>
              <p className="text-blue-100 mb-4 max-w-md">
                {L('We\'re glad to have you here. This is your central hub for classes, results, and fee management.', 'مبسوطين إنك معانا. دي صفحتك الرئيسية للحصص والنتايج والمدفوعات.')}
              </p>
              <div className="flex gap-4 mb-6">
                <Link
                  href="/dashboard/learning"
                  className="inline-flex items-center gap-2 rounded-lg bg-white/20 px-4 py-2 text-sm font-semibold text-white border border-white/30 hover:bg-white/30 transition-colors"
                >
                  <BookOpen className="w-4 h-4" /> {L('My Courses', 'كورساتي')}
                </Link>
                <Link
                  href="/dashboard/learning"
                  className="inline-flex items-center gap-2 rounded-lg bg-white/20 px-4 py-2 text-sm font-semibold text-white border border-white/30 hover:bg-white/30 transition-colors"
                >
                  <Award className="w-4 h-4" /> {L('My Results', 'نتايجي')}
                </Link>
                <Link
                  href="/dashboard/profile"
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-500/80 px-4 py-2 text-sm font-semibold text-white border border-indigo-400 hover:bg-indigo-500 transition-colors shadow-sm"
                >
                  <BookOpen className="w-4 h-4" /> {L('My profile', 'بروفايلي')}
                </Link>
              </div>
              <div className="flex flex-wrap gap-4">
                <div className="bg-white/10 backdrop-blur-md rounded-lg p-3 border border-white/20">
                  <p className="text-xs text-blue-100 uppercase font-bold tracking-wider mb-1">{L('Registration No', 'رقم القيد')}</p>
                  <p className="font-mono font-bold text-lg">{studentProfile?.registrationNumber || '—'}</p>
                </div>
                <div className="bg-white/10 backdrop-blur-md rounded-lg p-3 border border-white/20">
                  <p className="text-xs text-blue-100 uppercase font-bold tracking-wider mb-1">{L('Current Status', 'الحالة')}</p>
                  <p className="font-bold text-lg flex items-center gap-2">
                    <span className="inline-flex w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                    {L('Enrolled', 'مسجّل')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-600" /> {L('Academic Placement', 'التسكين')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center py-2 border-b border-gray-50">
                <span className="text-sm text-gray-500">{L('Campus', 'الفرع')}</span>
                <span className="text-sm font-semibold">{studentProfile?.campus?.name || '…'}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-gray-50">
                <span className="text-sm text-gray-500">{L('Group', 'الجروب')}</span>
                <span className="text-sm font-semibold text-end">
                  {(studentProfile?.groups ?? []).length
                    ? studentProfile.groups.map((g: { name: string; level: string | null }) => g.level ? `${g.name} · ${g.level}` : g.name).join('، ')
                    : L('Not in a group yet', 'لسه مش في جروب')}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* S112: the student's wallet, attendance and reports come after the welcome card */}
      <StudentPortalWalletCard />
      {role === 'STUDENT' && studentProfile?.id && (
        <div className="grid gap-4 lg:grid-cols-2">
          <AttendanceTimeline studentId={studentProfile.id} />
          <StudentReportsList studentId={studentProfile.id} />
        </div>
      )}

      {/* Teacher Welcome Banner & Quick Info */}
      {role === 'TEACHER' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 bg-gradient-to-br from-indigo-600 to-blue-700 text-white overflow-hidden relative shadow-md">
            <div className="absolute right-0 bottom-0 opacity-10 translate-x-1/4 translate-y-1/4">
              <School className="w-64 h-64" />
            </div>
            <CardContent className="p-8 relative z-10">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                {teacherProfile?.profilePicture ? (
                  <img 
                    src={teacherProfile.profilePicture} 
                    alt={teacherProfile.firstName} 
                    className="w-24 h-24 rounded-xl border-4 border-white/20 object-cover shadow-md flex-shrink-0"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-xl border-4 border-white/20 bg-white/10 backdrop-blur-md flex items-center justify-center text-white font-bold text-3xl shadow-md flex-shrink-0">
                    {teacherProfile?.firstName?.[0] || '?'}{teacherProfile?.lastName?.[0] || ''}
                  </div>
                )}
                <div className="text-center sm:text-left">
                  <h2 className="text-2xl font-black mb-1">{teacherProfile?.firstName} {teacherProfile?.lastName}</h2>
                  <p className="text-indigo-100 font-semibold text-sm">{[teacherProfile?.designation ? designationLabel(teacherProfile.designation) : '', teacherProfile?.specialization].filter(Boolean).join(' • ')}</p>
                  
                  <div className="flex flex-wrap justify-center sm:justify-start gap-4 mt-4">
                    <div className="bg-white/10 backdrop-blur-md rounded-lg py-1.5 px-3 border border-white/20 text-center sm:text-left">
                      <p className="text-[9px] text-indigo-100 uppercase font-bold tracking-wider">{L('Employee ID', 'الرقم الوظيفي')}</p>
                      <p className="font-mono font-bold text-sm">{teacherProfile?.employeeId || 'TN-TCH-...'}</p>
                    </div>
                    <div className="bg-white/10 backdrop-blur-md rounded-lg py-1.5 px-3 border border-white/20 text-center sm:text-left">
                      <p className="text-[9px] text-indigo-100 uppercase font-bold tracking-wider">{L('Joining Date', 'تاريخ التعيين')}</p>
                      <p className="font-bold text-sm">
                        {teacherProfile?.joiningDate ? new Date(teacherProfile.joiningDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-indigo-700">
                <MapPin className="w-4 h-4" /> {L('Academic Assignment', 'التكليف')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-xs text-gray-500 font-medium">{L('Primary Campus', 'الفرع الأساسي')}</span>
                <span className="text-xs font-bold text-gray-800">{teacherProfile?.campus?.name || '—'}</span>
              </div>
              <div className="flex flex-col gap-1.5 py-1">
                <span className="text-xs text-gray-500 font-medium">{L('Assigned Classes', 'الجروبات')}</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {teacherProfile?.classes && teacherProfile.classes.length > 0 ? (
                    teacherProfile.classes
                      .filter((c: any) => c?.class)
                      .map((c: any, index: number) => (
                        <span key={c.classId ?? c.class?.id ?? `teacher-class-${index}`} className="inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {c.class?.name ?? L('No group', 'من غير جروب')} {c.isClassTeacher ? '👑' : ''}
                        </span>
                      ))
                  ) : (
                    <span className="text-xs text-gray-400 font-medium italic">{L('No classes assigned', 'مفيش جروبات')}</span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Stat Cards - Show for Admin, Hide most for Student — S119: a section that folds on a phone */}
      {role !== 'STUDENT' && show('numbers') && (
        <div style={ord('numbers')}>
        <FoldSection id="home-numbers" title={L('The numbers', 'الأرقام')} hint={data?.scope?.length ? `${L('For', 'لـ')} ${data.scope.join(' · ')}` : L('Students, groups, money', 'الطلاب والجروبات والفلوس')}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
        ) : (
          <>
            <StatCard
              title={L('Total Students', 'عدد الطلاب')}
              value={data?.students.total.toLocaleString('en-US') ?? 0}
              sub={`${data?.students.active ?? 0} ${L('active now', 'شغالين دلوقتي')}`}
              icon={Users}
              color="text-blue-600"
              href="/dashboard/students"
            />
            <StatCard
              title={L('Teaching Staff', 'المدربين')}
              value={data?.teachers.total.toLocaleString('en-US') ?? 0}
              sub={L('In your places', 'في أماكنك')}
              icon={GraduationCap}
              color="text-indigo-600"
              href="/dashboard/teachers"
            />
            <StatCard
              title={L('Today\'s Attendance', 'حضور النهارده')}
              value={`${data?.attendance.attendanceRate ?? 0}%`}
              sub={`${data?.attendance.todayPresent ?? 0} / ${data?.attendance.todayTotal ?? 0} ${L('students present', 'طالب حاضر')}`}
              icon={CheckCircle}
              color={
                (data?.attendance.attendanceRate ?? 0) >= 85
                  ? 'text-green-600'
                  : (data?.attendance.attendanceRate ?? 0) >= 70
                  ? 'text-yellow-600'
                  : 'text-red-600'
              }
              href="/dashboard/attendance"
            />
            {(isAdminOrAbove || isAccountant) && (
              <>
                <StatCard
                  title={L('Fee Collected', 'المحصّل')}
                  value={`${(data?.finance.totalCollected ?? 0).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`}
                  sub={L('Payments received', 'المدفوعات اللي وصلت')}
                  icon={TrendingUp}
                  color="text-green-600"
                  href="/dashboard/fees"
                />
                <StatCard
                  title={L('Fee Pending', 'المتبقي')}
                  value={`${(data?.finance.totalPending ?? 0).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`}
                  sub={`${data?.students.feePending ?? 0} ${L('students with open invoices', 'طالب عنده فواتير مفتوحة')}`}
                  icon={DollarSign}
                  color="text-yellow-600"
                  href="/dashboard/fees"
                />
                <StatCard
                  title={L('Overdue Fees', 'المتأخر')}
                  value={data?.students.feeOverdue ?? 0}
                  sub={L('Students with overdue invoices', 'طلاب عندهم فواتير متأخرة')}
                  icon={AlertCircle}
                  color="text-red-600"
                  href="/dashboard/fees"
                />
                {role === 'SUPER_ADMIN' && (
                  <StatCard
                    title={L('Reserve Fund', 'الاحتياطي')}
                    value={`${(data?.finance.reserveFundBalance ?? 0).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`}
                    sub={data?.finance.latestReserveContribution
                      ? L(`Latest: ${egp(data.finance.latestReserveContribution.amount)} for ${data.finance.latestReserveContribution.periodLabel}`, `آخر إضافة: ${egp(data.finance.latestReserveContribution.amount)} عن ${data.finance.latestReserveContribution.periodLabel}`)
                      : L('No reserve allocations yet', 'لسه مفيش إضافات')}
                    icon={Wallet}
                    color="text-teal-700"
                    href="/dashboard/admin/reserve-fund"
                  />
                )}
              </>
            )}
          </>
        )}
        </div>
        </FoldSection>
        </div>
      )}

      {/* Student Specific Stats */}
      {role === 'STUDENT' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <StatCard
            title={L('Attendance', 'الحضور')}
            value={myAttendance?.overall.pct != null ? `${Math.round(myAttendance.overall.pct)}%` : '—'}
            sub={myAttendance?.overall.sessions ? L(`${myAttendance.overall.sessions} sessions`, arCount(myAttendance.overall.sessions, AR_NOUN.session)) : L('No sessions yet', 'لسه مفيش حصص')}
            icon={ClipboardCheck}
            color="text-purple-600"
            href="/dashboard/attendance"
          />
          <StatCard
            title={L('My quizzes', 'الكويزات')}
            value={L('Open →', 'افتح ←')}
            sub={L('Quizzes of my lessons', 'كويزات الدروس')}
            icon={BookOpen}
            color="text-amber-600"
            href="/dashboard/my-quizzes"
          />
          <StatCard
            title={L('My Results', 'نتايجي')}
            value={L('View →', 'افتح ←')}
            sub={L('On my learning journey', 'على رحلة التعلّم')}
            icon={Award}
            color="text-indigo-600"
            href="/dashboard/profile"
          />
          <StatCard
            title={L('Fee Status', 'حالة الدفع')}
            value={studentProfile?.dueAmount > 0 ? `${studentProfile.dueAmount.toLocaleString('en-US')} ${L('EGP', 'ج.م')}` : L('Paid', 'مدفوع')}
            sub={studentProfile?.dueAmount > 0 ? L('Payment pending', 'فيه مبلغ مستني') : L('Nothing due', 'مفيش حاجة مستحقة')}
            icon={CreditCard}
            color={studentProfile?.dueAmount > 0 ? 'text-red-600' : 'text-green-600'}
            href="/dashboard/fees"
          />
        </div>
      )}

      {/* Quick Actions */}
      {quickActions.length > 0 && show('shortcuts') && (
        <div style={ord('shortcuts')}>
        <FoldSection id="home-shortcuts" title={L('Quick Actions', 'اختصارات')} openOnPhone={role === 'STUDENT'}>
        <div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {quickActions.map((action) => (
              <Link key={action.href} href={action.href}>
                <div className="group flex flex-col items-center gap-2.5 p-4 rounded-xl bg-white border border-gray-200 hover:border-blue-200 hover:shadow-md transition-all duration-200 cursor-pointer text-center">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center bg-gray-50 transition-transform duration-200 group-hover:scale-110`}>
                    <action.icon className={`w-5 h-5 ${action.color.split(' ')[0].replace('bg-', 'text-')}`} />
                  </div>
                  <span className="text-xs font-semibold text-gray-700 leading-tight">{action.label}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
        </FoldSection>
        </div>
      )}

      {/* Lower panels */}
      {show('numbers') && <div className="grid grid-cols-1 gap-6" style={ord('numbers', 1)}>
        {/* Today's Schedule (Teachers only) */}
        {role === 'TEACHER' ? (
          <Card className="shadow-md">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-gray-50">
              <CardTitle className="text-base font-bold text-indigo-800 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600" /> {L('Today\'s Schedule', 'جدول النهارده')}
              </CardTitle>
              <Link href="/dashboard/schedule">
                <Button variant="ghost" size="sm" className="text-xs text-indigo-700 hover:text-indigo-800 font-bold">
                  {L('View Full Timetable →', 'الجدول كامل ←')}
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {isLoadingTimetable ? (
                <div className="p-4 space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : todayClasses.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">
                  <ClipboardCheck className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  {L('No classes scheduled for today.', 'مفيش حصص النهارده.')}
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {todayClasses.map((slot: any) => (
                    <div key={slot.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50/50 transition-colors">
                      <div className="w-24 text-xs font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-md text-center">
                        {slot.startTime} - {slot.endTime}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-gray-900 truncate">
                          {slot.subjectName}
                        </p>
                        <p className="text-xs text-gray-500 font-semibold mt-0.5">
                          {slot.class.name}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : role !== 'STUDENT' ? (
          /* Recent Admissions */
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base font-semibold">{L('Recent Admissions', 'آخر التسجيلات')}</CardTitle>
              <Link href="/dashboard/students">
                <Button variant="ghost" size="sm" className="text-xs text-gray-500">
                  {L('View all →', 'عرض الكل ←')}
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Skeleton className="w-8 h-8 rounded-full" />
                      <div className="flex-1">
                        <Skeleton className="h-3.5 w-32 mb-1" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                      <Skeleton className="h-3 w-16" />
                    </div>
                  ))}
                </div>
              ) : (data?.recentAdmissions ?? []).length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">{L('No recent admissions', 'مفيش تسجيلات جديدة')}</div>
              ) : (
                <div className="divide-y">
                  {(data?.recentAdmissions ?? []).map((s) => (
                    <Link
                      key={s.id}
                      href={`/dashboard/students/${s.id}`}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors"
                    >
                      <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm flex-shrink-0">
                        {s.firstName[0]}{s.lastName[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm text-gray-900 truncate">
                          {s.firstName} {s.lastName}
                        </p>
                        <p className="text-xs text-gray-500">{s.registrationNumber} · {s.campus.name}</p>
                      </div>
                      <div className="text-xs text-gray-400 flex-shrink-0">
                        {new Date(s.admissionDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { month: 'short', day: 'numeric' })}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* 2026-10-24: the template "Upcoming Exams" card (legacy exams) was removed — quizzes live in the LMS */}
      </div>}

      {/* Recent Activity Panel - Positioned at the End (staff only — 2026-10-24: students / parents saw technical names) */}
      {role && !['STUDENT', 'PARENT', 'GUARDIAN'].includes(role) && show('activity') && (
      <div style={ord('activity')}>
      <FoldSection id="home-activity" title={L('Your recent activity', 'آخر حاجات عملتها')}>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">{L('System Activity', 'نشاط السيستم')}</p>
            <h2 className="text-lg font-black text-slate-900">{L('Latest cross-module activity', 'آخر الحركات')}</h2>
          </div>
        </div>
        <div className="space-y-2">
          {activityFeed.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">{L('No recent activity yet.', 'لسه مفيش نشاط.')}</p>
          ) : (
            (activityAll ? activityFeed : activityFeed.slice(0, 5)).map((item) => (
              <div key={item.id} className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-700 hover:bg-slate-100 transition-colors duration-200">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-slate-900">{activityThing(item.entityType)}</span>
                    <span className="text-slate-500 mx-2">·</span>
                    <span className="text-slate-700">{activityVerb(item.action)}</span>
                    {item.label ? (item.href
                      ? <Link href={item.href} className="mt-0.5 block truncate font-medium text-indigo-700 hover:underline">{item.label}</Link>
                      : <span className="mt-0.5 block truncate text-slate-600">{item.label}</span>) : null}
                  </div>
                  <span className="text-xs text-slate-400 flex-shrink-0">
                    {item.timestamp ? new Date(item.timestamp).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { 
                      year: 'numeric', 
                      month: 'short', 
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit'
                    }) : '—'}
                  </span>
                </div>
              </div>
            ))
          )}
          {activityFeed.length > 5 && (
            <button type="button" onClick={() => setActivityAll(!activityAll)} className="min-h-10 text-sm font-semibold text-indigo-700">
              {activityAll ? L('Show less', 'اعرض أقل') : L(`Show all (${activityFeed.length})`, `عرض الكل (${activityFeed.length})`)}
            </button>
          )}
        </div>
      </div>
      </FoldSection>
      </div>
      )}
    </div>
  )
}

/** Readable names for the own-activity list (the change log keeps the technical ones). */
const ACTIVITY_THINGS: Record<string, [string, string]> = {
  Student: ['Student', 'طالب'], Guardian: ['Parent', 'ولي أمر'], User: ['Account', 'حساب'], UserPassword: ['Password', 'باسورد'], UserCredentials: ['Portal password', 'باسورد البوابة'],
  FeeInvoice: ['Invoice', 'فاتورة'], FeePayment: ['Payment', 'دفعة'], WalletTopUp: ['Wallet top-up', 'شحن محفظة'], Refund: ['Refund', 'استرداد'], Expense: ['Expense', 'مصروف'],
  ExpenseCategoryDef: ['Expense category', 'بند مصاريف'], MoneyTransfer: ['Transfer', 'تحويل'], CashCount: ['Cash count', 'جرد خزنة'], SalarySlip: ['Salary slip', 'قسيمة مرتب'],
  ClassSection: ['Group', 'جروب'], StudentEnrollment: ['Group membership', 'تسجيل في جروب'], Admission: ['Application', 'طلب تسجيل'], Teacher: ['Instructor', 'مدرب'],
  TeacherAbsence: ['Instructor absence', 'غياب مدرب'], DiscountAssignment: ['Discount', 'خصم'], Announcement: ['Announcement', 'إعلان'], Complaint: ['Complaint', 'شكوى'],
  // live check 16/12: the other common ones were shown in English (Certificate, StudentPaper…)
  Certificate: ['Certificate', 'شهادة'], StudentPaper: ['Student paper', 'ورقة طالب'], EnrollmentAttendance: ['Attendance', 'حضور'], AppSetting: ['Setting', 'إعداد'],
  Partner: ['Partner', 'جهة شريكة'], Campus: ['Place', 'فرع / مكان'], PartnerStatement: ['Partner statement', 'كشف حساب جهة'], SubjectOffering: ['Group instructor', 'مدرب الجروب'],
  CurriculumEdition: ['Curriculum', 'منهج'], DiscountType: ['Discount type', 'نوع خصم'], Holiday: ['Holiday', 'إجازة'], PartnerDeal: ['Partner deal', 'اتفاق جهة'],
  GroupEntry: ['Group entry', 'دخول جروب'], Level: ['Level', 'مستوى'], Track: ['Track', 'مسار'], AcademicSubject: ['Course', 'كورس'], CourseBooking: ['Booking', 'حجز'],
  FamilyMember: ['Child', 'طفل'], FamilyInvite: ['Family code', 'كود عيلة'], ContactLog: ['Call', 'مكالمة'], CrmContact: ['Customer', 'عميل'], WaitingListEntry: ['Waiting list', 'قايمة الانتظار'],
  MoneyAccount: ['Money account', 'حساب فلوس'], FeeRule: ['Fee rule', 'قاعدة رسوم'], JobTitle: ['Job title', 'مسمّى وظيفي'], WorkTask: ['Task', 'مهمة'],
}
const activityThing = (t: string) => { const v = ACTIVITY_THINGS[t]; return v ? L(v[0], v[1]) : t }
const activityVerb = (a: string) => (a.startsWith('CREATE') ? L('added', 'اتضاف') : a.startsWith('DELETE') ? L('deleted', 'اتمسح') : a.startsWith('UPDATE') ? L('changed', 'اتعدّل') : a)
