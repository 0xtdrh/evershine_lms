'use client'

import { SchoolPicker } from '@/components/schools/SchoolPicker'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { ask } from '@/components/ui/confirm-dialog'
import { use, useState, type ReactNode } from 'react'
import { notify } from '@/lib/notify'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ArrowLeft, UserCircle, Phone, MapPin, GraduationCap,
  CreditCard, CalendarCheck, FileText, AlertCircle, Pencil, MoreHorizontal, Receipt
} from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { StudentEnrollmentsPanel } from '@/components/students/StudentEnrollmentsPanel'
import type { StudentEnrollmentRow } from '@/components/students/StudentEnrollmentsPanel'
import { StudentGuardianPanel } from '@/components/students/StudentGuardianPanel'
import { StudentStopBanner, StudentStopCard } from '@/components/students/StudentStopCard'
import { GuardianAccessPanel } from '@/components/students/GuardianAccessPanel'
import { StudentCertificatesPanel } from '@/components/students/StudentCertificatesPanel'
import { StudentNow } from '@/components/students/StudentNow'
import { StudentTimelineCard } from '@/components/students/StudentTimelineCard'
import { StudentAdminToolbar } from '@/components/students/StudentAdminToolbar'
import { SensitivePhone } from '@/components/students/SensitivePhone'
import { MedicalNoteCard } from '@/components/students/MedicalNoteCard'
import { StudentPortalAccessCard } from '@/components/students/StudentPortalAccessCard'
import { StudentDiscountsCard } from '@/components/students/StudentDiscountsCard'
import { StudentWalletCard } from '@/components/students/StudentWalletCard'
import { MakeupCard } from '@/components/makeup/MakeupCard'
import { StudentPackageCard } from '@/components/family-packages/StudentPackageCard'
import { StudentFeesCard } from '@/components/students/StudentFeesCard'
import { StudentTransferCard } from '@/components/students/StudentTransferCard'
import { StudyDays } from '@/components/study/StudyDays'
import { ChildLinkCard } from '@/components/study/ChildLinkCard'
import { StudentContactLogCard } from '@/components/students/StudentContactLogCard'
import { StudentPapersCard } from '@/components/students/StudentPapersCard'
import { GuardianBirthdaysCard } from '@/components/birthdays/DateOfBirthCards'
import { StudentReportsList } from '@/components/reports/StudentReportsList'
import { StudentReferralCard } from '@/components/students/StudentReferralCard'
import { StudentMarketingFlag } from '@/components/students/StudentMarketingFlag'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StudentConsentCard } from '@/components/albums/StudentConsentCard'
import { StudentIncidentsCard } from '@/components/incidents/bits'
import { useUrlTab } from '@/hooks/use-url-tab'
import { invoiceStatusText } from '@/lib/i18n/labels'
import { QuickTaskButton } from '@/components/work/QuickTaskButton'

interface StudentDetail {
  id: string
  firstName: string
  lastName: string
  fullNameAr: string
  fullNameEn?: string
  fatherName: string
  hasMedical?: boolean
  registrationNumber: string
  admissionNumber?: string
  dateOfBirth: string
  gender: string
  bloodGroup?: string
  nationality: string
  address: string
  city: string
  phoneNumber: string
  emergencyContact: string
  email?: string
  schoolName?: string
  regularSchoolGrade?: string
  section?: string
  rollNumber?: string
  academicYear: string
  admissionDate: string
  enrollmentStatus: string
  feeStatus: string
  totalFeeAmount: number
  paidAmount: number
  dueAmount: number
  profilePicture?: string
  idCardQRCode?: string
  campus: { id: string; name: string; code: string }
  batch: { id: string; name: string; code?: string }
  class?: { id: string; name: string; grade: number }
  house?: { id: string; name: string; color: string }
  campusId?: string
  batchId?: string
  guardians?: Array<{
    id: string
    firstName: string
    lastName: string
    phoneNumber: string
    email?: string
    relationship: string
    cnic: string
  }>
  enrollments?: StudentEnrollmentRow[]
  user?: { id: string; email: string }
}

interface AttendanceRecord {
  id: string
  date: string
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  remarks?: string
}

interface FeeInvoice {
  id: string
  challanNumber: string
  month: string
  totalAmount: number
  paidAmount: number
  status: string
  dueDate: string
}

const ENROLLMENT_BADGE: Record<string, string> = {
  ACTIVE: 'bg-green-100 text-green-800',
  SUSPENDED: 'bg-red-100 text-red-800',
  GRADUATED: 'bg-gray-100 text-gray-700',
  WITHDRAWN: 'bg-gray-100 text-gray-500',
  ON_LEAVE: 'bg-orange-100 text-orange-800',
}

const FEE_BADGE: Record<string, string> = {
  PAID: 'bg-green-100 text-green-800',
  PENDING: 'bg-yellow-100 text-yellow-800',
  PARTIALLY_PAID: 'bg-blue-100 text-blue-800',
  OVERDUE: 'bg-red-100 text-red-800',
}

const ATTENDANCE_BADGE: Record<string, string> = {
  PRESENT: 'text-green-700',
  ABSENT: 'text-red-700',
  LATE: 'text-yellow-700',
  EXCUSED: 'text-blue-700',
}

const ENROLLMENT_TEXT: Record<string, [string, string]> = {
  ACTIVE: ['Active', 'شغال'], COMPLETED: ['Finished', 'خلص'], AWAITING_PAYMENT: ['Waiting to pay', 'مستني الدفع'], SUSPENDED: ['Suspended', 'موقوف'], GRADUATED: ['Graduated', 'اتخرج'], WITHDRAWN: ['Left', 'ساب'], ON_LEAVE: ['On leave', 'في إجازة'],
}
const FEE_TEXT: Record<string, [string, string]> = {
  PAID: ['Paid', 'مدفوع'], PENDING: ['Not paid', 'مش مدفوع'], PARTIALLY_PAID: ['Part paid', 'مدفوع جزء'], OVERDUE: ['Overdue', 'متأخر'],
}
const ATTENDANCE_TEXT: Record<string, [string, string]> = {
  PRESENT: ['Present', 'حاضر'], ABSENT: ['Absent', 'غايب'], LATE: ['Late', 'متأخر'], EXCUSED: ['Excused', 'بعذر'],
}
const pickText = (m: Record<string, [string, string]>, k: string) => (m[k] ? L(m[k][0], m[k][1]) : k.replace('_', ' '))
const shortDate = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })
const longDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }) : null)

function PhoneRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <dt className="text-xs font-semibold text-gray-400 tracking-wider w-36 flex-shrink-0 pt-0.5">{label}</dt>
      <dd className="text-sm text-gray-900 font-medium">{children}</dd>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  if (!value || !String(value).trim()) return null // owner 21/11: an empty detail is not shown
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <dt className="text-xs font-semibold text-gray-400 tracking-wider w-36 flex-shrink-0 pt-0.5">{label}</dt>
      <dd className="text-sm text-gray-900 font-medium">{value}</dd>
    </div>
  )
}

export default function StudentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  useI18n() // re-render on a language switch
  const { id } = use(params)
  const { data: session } = useSession()
  const role = session?.user?.role as string | undefined
  const isAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const isStudentUser = role === 'STUDENT'
  // action buttons follow the effective permissions, the same ones the APIs check
  const { can } = useMyPermissions()
  const isStaff = !!role && !['TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(role)
  const canEditStudent = isStaff && can('students', 'update')
  // S957: back into the same group (same enrollment → attendance history kept)
  const [reinstating, setReinstating] = useState<string | null>(null)
  const reinstate = async (enrollmentId: string, group: string, override = false): Promise<void> => {
    const girl = student?.gender === 'FEMALE'
    if (!override && !(await ask(L(`Bring ${student?.firstName ?? ''} back to ${group}? ${girl ? 'Her' : 'His'} attendance history stays.`, `ترجّع ${student?.firstName ?? ''} لجروب ${group}؟ الحضور القديم ${girl ? 'بتاعها' : 'بتاعه'} هيفضل زي ما هو.`), { yes: girl ? L('Bring back', 'رجّعها') : L('Bring back', 'رجّعه') }))) return
    setReinstating(enrollmentId)
    try {
      await fetchApi(`/api/student-enrollments/${enrollmentId}/reinstate`, { method: 'POST', body: JSON.stringify({ override }) })
      notify.success(L('Back in the group', 'رجع الجروب'))
      await qc.invalidateQueries()
    } catch (err) {
      const e = err as Error & { code?: string }
      if (e.code === 'GROUP_FULL' && !override && can('group_capacity', 'approve') && (await ask(L('The group is full. Add him anyway?', 'الجروب كامل. تضيفه برضه؟'), { yes: L('Add anyway', 'ضيفه برضه') }))) return reinstate(enrollmentId, group, true)
      notify.error(e.message)
    } finally {
      setReinstating(null)
    }
  }
  const seesAttendance = !!role && (!isStaff || can('attendance', 'read')) // the accountant opens the file for the money
  const qc = useQueryClient()

  const { data: student, isLoading, error } = useQuery<StudentDetail>({
    queryKey: ['student', id],
    queryFn: () => fetchApi<StudentDetail>(`/api/students/${id}`),
  })

  const { data: feesData } = useQuery({
    queryKey: ['student-fees', id],
    queryFn: () => fetchPaginatedApi<FeeInvoice>(`/api/fees?studentId=${id}&limit=10`),
    enabled: !!id,
  })

  const { data: attendanceData } = useQuery({
    queryKey: ['student-attendance', id],
    queryFn: () => fetchPaginatedApi<AttendanceRecord>(`/api/attendance?studentId=${id}&limit=30`),
    enabled: !!id && seesAttendance,
  })

  const { data: engineAttendanceRaw } = useQuery({
    queryKey: ['student-engine-attendance', id],
    queryFn: () =>
      fetchApi<Array<{ id: string; attendanceDate: string; status: string; studentEnrollment?: { classSection?: { className: string; sectionName: string } } }>>(
        `/api/enrollment-attendance?studentId=${id}&limit=30`
      ),
    enabled: !!id && seesAttendance,
  })
  const engineAttendance = Array.isArray(engineAttendanceRaw)
    ? engineAttendanceRaw
    : (engineAttendanceRaw as { data?: typeof engineAttendanceRaw })?.data ?? []

  const [tab, setTab] = useUrlTab()
  const fees = feesData?.data ?? []
  const activeGroups = (student?.enrollments ?? [])
    .filter((e) => e.status === 'ACTIVE' && e.classSection)
    .map((e) => ({ id: e.classSection.id, name: `${e.classSection.className} ${e.classSection.sectionName}`.trim() }))
  const attendanceRecords = attendanceData?.data ?? []
  const canGenerateStudentDocuments = isAdmin || (isStudentUser && student?.user?.id === session?.user?.id)

  // Attendance summary — groups record into the enrollment (engine) attendance; the old template table only as a fallback
  // (2026-10-24 live test: the card showed 0 for a student who had attended)
  const attSummary = (engineAttendance.length ? engineAttendance : attendanceRecords).reduce(
    (acc, r) => { acc[r.status] = (acc[r.status] ?? 0) + 1; return acc },
    {} as Record<string, number>
  )

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1"><Skeleton className="h-64 rounded-xl" /></div>
          <div className="lg:col-span-2"><Skeleton className="h-64 rounded-xl" /></div>
        </div>
      </div>
    )
  }

  if (error || !student) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex items-center gap-3 text-red-700">
          <AlertCircle className="w-5 h-5" />
          <span>{L('Student not found or you don\'t have permission to view this profile.', 'الطالب مش موجود أو مالكش صلاحية تشوف الملف ده.')}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Top bar */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white/95 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/students">
            <Button aria-label={L('Back', 'رجوع')} variant="outline" size="icon" className="h-9 w-9">
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            </Button>
          </Link>
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-indigo-600">{L('Student profile', 'ملف الطالب')}</p>
            <h1 className="text-2xl font-semibold text-slate-900">
              {student.firstName} {student.lastName}
            </h1>
            <p className="text-sm text-slate-500 font-mono">{student.registrationNumber}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <QuickTaskButton linkType="STUDENT" linkId={student.id} label={`${student.firstName} ${student.lastName}: `} />
          {canEditStudent && (
            <>
              <StudentAdminToolbar
                name={`${student.firstName} ${student.lastName}`.trim()}
                studentId={student.id}
                registrationNumber={student.registrationNumber}
                enrollmentStatus={student.enrollmentStatus}
                enrollments={student.enrollments}
              />
              <Link href={`/dashboard/students/${id}/edit`}>
                <Button variant="outline" size="sm" className="gap-2">
                  <Pencil className="w-4 h-4" />
                  {L('Edit Profile', 'عدّل الملف')}
                </Button>
              </Link>
            </>
          )}
          {/* S485: one row — the main buttons, then «More» for the rest (was up to 10 buttons stacked on a phone) */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {can('fees', 'read') && (
              <Link href={`/dashboard/fees?studentId=${id}`}>
                <Button variant="outline" size="sm" className="gap-2"><Receipt className="w-4 h-4" />{L('Invoices', 'الفواتير')}</Button>
              </Link>
            )}
            {(can('one_to_one', 'create') || can('recorded_courses', 'create') || can('passport', 'read')) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1" data-testid="student-more"><MoreHorizontal className="w-4 h-4" />{L('More', 'المزيد')}</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {can('one_to_one', 'create') && <DropdownMenuItem asChild><Link href={`/dashboard/one-to-one?student=${id}`}>👤 {L('Book One-to-One', 'حجز One-to-One')}</Link></DropdownMenuItem>}
                  {can('recorded_courses', 'create') && <DropdownMenuItem asChild><Link href={`/dashboard/recorded?student=${id}`}>▶ {L('Recorded course', 'كورس مسجل')}</Link></DropdownMenuItem>}
                  {can('passport', 'read') && <DropdownMenuItem asChild><Link href={`/dashboard/passport?s=${id}`}>{L('📘 Passport', '📘 الباسبور')}</Link></DropdownMenuItem>}
                  {can('passport', 'read') && <DropdownMenuItem asChild><Link href={`/dashboard/profile?s=${id}`}>{L('👤 Profile', '👤 البروفايل')}</Link></DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </div>

      <StudentStopBanner studentId={student.id} />
      {isStaff && <StudentNow studentId={student.id} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Avatar + status */}
        <div className="space-y-4 lg:col-span-1">
          <Card className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-500 text-white shadow-sm">
            <CardContent className="p-6 flex flex-col items-center text-center text-white">
              {student.profilePicture ? (
                <img
                  src={student.profilePicture}
                  alt={student.firstName}
                  className="w-24 h-24 rounded-full object-cover border-4 border-white shadow-md mb-4"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-black text-3xl mb-4 border-4 border-white shadow-md">
                  {student.firstName[0]}{student.lastName[0]}
                </div>
              )}
              <h2 className="text-xl font-semibold text-white">{student.firstName} {student.lastName}</h2>
              {student.fatherName && <p className="text-sm text-indigo-100">{student.gender === 'FEMALE' ? L('Daughter of', 'بنت') : L('Son of', 'ابن')} {student.fatherName}</p>}

              <div className="mt-3 flex flex-wrap gap-2 justify-center">
                <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${ENROLLMENT_BADGE[student.enrollmentStatus]}`}>
                  {pickText(ENROLLMENT_TEXT, student.enrollmentStatus)}
                </span>
                <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${FEE_BADGE[student.feeStatus]}`}>
                  {pickText(FEE_TEXT, student.feeStatus)}
                </span>
              </div>

              <div className="mt-4 w-full space-y-2 text-start text-sm text-indigo-100">
                {/* old template class — groups are shown in the student's groups card; hide the empty "Class not assigned" line */}
                {student.class && (
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-indigo-200" />
                    {student.class.name}
                    {student.section && ` — Section ${student.section}`}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-indigo-200" />
                  {student.campus.name}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Fee summary */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-green-600" />
                {L('Fee Summary', 'ملخص المدفوعات')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">{L('Total Fee', 'إجمالي المطلوب')}</span>
                <span className="font-medium">{egp(Number(student.totalFeeAmount))}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">{L('Paid', 'المدفوع')}</span>
                <span className="font-medium text-green-700">{egp(Number(student.paidAmount))}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold border-t pt-2">
                <span className="text-gray-600">{L('Due', 'المتبقي')}</span>
                <span className={Number(student.dueAmount) > 0 ? 'text-red-600' : 'text-gray-400'}>
                  {egp(Number(student.dueAmount))}
                </span>
              </div>
              <Link href={`/dashboard/fees?studentId=${student.id}`}>
                <Button variant="outline" size="sm" className="w-full mt-2 text-xs gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> {L('View Challans', 'الفواتير')}
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Attendance summary */}
          {seesAttendance && <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-purple-600" />
                {L('Attendance (Last 30)', 'الحضور (آخر 30)')}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((s) => (
                <div key={s} className="text-center p-2 rounded-lg bg-gray-50">
                  <p className={`text-lg font-bold ${ATTENDANCE_BADGE[s]}`}>{attSummary[s] ?? 0}</p>
                  <p className="text-xs text-gray-400">{pickText(ATTENDANCE_TEXT, s)}</p>
                </div>
              ))}
            </CardContent>
          </Card>}
        </div>

        {/* Right: tabs (owner 21/11: organise the screen, and show only what fits this student) */}
        <div className="lg:col-span-2 space-y-4">
          <Tabs value={tab ?? 'groups'} onValueChange={setTab}>
            <TabsList className="flex w-full justify-start overflow-x-auto">
              <TabsTrigger value="groups">{L('Groups', 'الجروبات')}</TabsTrigger>
              <TabsTrigger value="money">{L('Money', 'الفلوس')}</TabsTrigger>
              <TabsTrigger value="family">{L('Family & contact', 'الأسرة والتواصل')}</TabsTrigger>
              <TabsTrigger value="learning">{L('Reports & certificates', 'التقارير والشهادات')}</TabsTrigger>
              <TabsTrigger value="info">{L('Details', 'البيانات')}</TabsTrigger>
            </TabsList>

            <TabsContent value="groups" className="space-y-4 pt-3">
              <MakeupCard studentId={student.id} />
              <Card>
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-2"><GraduationCap className="w-4 h-4 text-indigo-600" />{L('Groups', 'الجروبات')}</CardTitle>
                  {canEditStudent && <Link href="/dashboard/groups"><Button variant="ghost" size="sm" className="text-xs">{L('Open groups', 'افتح الجروبات')}</Button></Link>}
                </CardHeader>
                <CardContent className="space-y-2">
                  {(student.enrollments ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">{L('Not in any group yet. Add the student from the group window.', 'لسه مش في أي جروب. ضيفه من شاشة الجروب.')}</p>
                  ) : (
                    [...(student.enrollments ?? [])].sort((a, b) => (a.status === 'ACTIVE' ? 0 : 1) - (b.status === 'ACTIVE' ? 0 : 1)).map((e) => (
                      <div key={e.id} className="flex items-center gap-2">
                        <Link href={`/dashboard/groups?group=${e.classSection.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                          <span className="text-slate-800">{`${e.classSection.className} ${e.classSection.sectionName}`.trim()}<span className="text-xs text-slate-400"> · {e.classSection.campus.name}</span></span>
                          <span className={`text-xs ${e.status === 'ACTIVE' ? 'text-emerald-600' : 'text-slate-400'}`}>{pickText(ENROLLMENT_TEXT, e.status)}</span>
                        </Link>
                        {/* S957 (owner 15/12): a child who left a group that still runs can be brought back, with his history */}
                        {e.status === 'WITHDRAWN' && e.withdrawalReason !== 'TRANSFERRED' && e.classSection.status === 'ACTIVE' && e.inMyPlaces !== false && (can('group_students', 'create') || can('class_sections', 'update'))
                          && !(student.enrollments ?? []).some((x) => x.classSection.id === e.classSection.id && x.status === 'ACTIVE') && (
                          <Button size="sm" variant="outline" className="h-10 shrink-0" data-testid="reinstate" disabled={reinstating === e.id} onClick={() => void reinstate(e.id, `${e.classSection.className} ${e.classSection.sectionName}`.trim())}>
                            {student.gender === 'FEMALE' ? L('Bring back', 'رجّعها') : L('Bring back', 'رجّعه')}
                          </Button>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
              <StudentTransferCard
                studentId={student.id}
                studentName={`${student.firstName} ${student.lastName}`}
                groups={activeGroups}
              />
              {engineAttendance.length > 0 && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm text-gray-600">{L('Latest attendance', 'آخر حضور')}</CardTitle>
                    <Link href="/dashboard/attendance/sections">
                      <Button variant="ghost" size="sm" className="text-xs">{L('Open roster', 'افتح كشف الحضور')}</Button>
                    </Link>
                  </CardHeader>
                  <CardContent className="p-0 divide-y max-h-48 overflow-y-auto">
                    {engineAttendance.slice(0, 15).map((r) => (
                      <div key={r.id} className="flex justify-between px-4 py-2 text-xs">
                        <span>
                          {shortDate(r.attendanceDate)}
                          {r.studentEnrollment?.classSection && (
                            <span className="text-gray-400 ms-1">
                              · {r.studentEnrollment.classSection.className}-{r.studentEnrollment.classSection.sectionName}
                            </span>
                          )}
                        </span>
                        <span className={ATTENDANCE_BADGE[r.status] ?? 'text-gray-600'}>{ATTENDANCE_TEXT[r.status] ? L(ATTENDANCE_TEXT[r.status][0], ATTENDANCE_TEXT[r.status][1]) : r.status}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="money" className="space-y-4 pt-3">
              <StudentWalletCard studentId={student.id} />
              <StudentPackageCard studentId={student.id} groups={activeGroups} />
              <StudentFeesCard studentId={student.id} />
              <StudentDiscountsCard
                studentId={student.id}
                studentName={`${student.firstName} ${student.lastName}`}
                groups={activeGroups}
              />
              {fees.length > 0 && (
                <Card>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm text-gray-600">{L('Recent invoices', 'آخر الفواتير')}</CardTitle>
                    <Link href={`/dashboard/fees?studentId=${student.id}`}>
                      <Button variant="ghost" size="sm" className="text-xs">{L('View all', 'عرض الكل')}</Button>
                    </Link>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="divide-y">
                      {fees.map((f) => (
                        <div key={f.id} className="flex items-center justify-between px-4 py-2.5">
                          <div>
                            <p className="text-sm font-medium">{f.month}</p>
                            <p className="text-xs font-mono text-gray-400">{f.challanNumber}</p>
                          </div>
                          <div className="text-end">
                            <p className="text-sm font-medium">{egp(Number(f.totalAmount))}</p>
                            <span className={`text-xs ${f.status === 'PAID' ? 'text-green-600' : f.status === 'OVERDUE' ? 'text-red-600' : 'text-yellow-600'}`}>{L(invoiceStatusText(f.status, 'en'), invoiceStatusText(f.status, 'ar'))}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="family" className="space-y-4 pt-3">
              <StudentGuardianPanel
                studentId={student.id}
                guardians={student.guardians ?? []}
                canManage={canEditStudent}
              />
              {/* X13: separated parents — what each parent follows */}
              {/* S2665: why he stopped (staff only) */}
              <StudentStopCard studentId={student.id} />
              <GuardianAccessPanel studentId={student.id} canManage={canEditStudent} />
              {/* RL06 + NG25: the signed contract + issued documents, «show to the parent» (hidden without student_papers:read) */}
              <StudentPapersCard studentId={student.id} firstName={student.firstName} />
              <StudyDays studentId={student.id} />
              {can('contact_logs', 'create') && <ChildLinkCard staff studentId={student.id} name={student.firstName} />}
              <StudentContactLogCard studentId={student.id} />
              <StudentConsentCard studentId={student.id} />
              <StudentIncidentsCard studentId={student.id} />
              {(can('account_management', 'update') || can('students', 'update')) && <StudentPortalAccessCard
                studentId={student.id}
                studentName={`${student.firstName} ${student.lastName}`}
                guardians={student.guardians ?? []}
                hasStudentAccount={!!student.user}
              />}
              {(student.guardians?.length ?? 0) > 0 && <GuardianBirthdaysCard guardians={student.guardians ?? []} canEdit={canEditStudent} />}
              <StudentReferralCard studentId={student.id} canLink={isAdmin || role === 'BRANCH_MANAGER' || role === 'SECRETARY'} />
              <StudentMarketingFlag studentId={student.id} canEdit={isAdmin || role === 'BRANCH_MANAGER'} />
            </TabsContent>

            <TabsContent value="learning" className="space-y-4 pt-3">
              <StudentReportsList studentId={student.id} />
              <StudentCertificatesPanel studentId={student.id} />
              {canGenerateStudentDocuments && (
                <Card>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm text-gray-900">{L('Official Documents', 'المستندات الرسمية')}</p>
                      <p className="text-xs text-gray-500">{L('Generate and download official student records', 'اطبع ونزّل مستندات الطالب الرسمية')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link href={`/dashboard/documents?studentId=${student.id}&doc=student_profile`}>
                        <Button variant="outline" size="sm" className="gap-2">
                          <UserCircle className="w-4 h-4" /> {L('Profile', 'الملف')}
                        </Button>
                      </Link>
                      <Link href="/dashboard/cards">
                        <Button variant="outline" size="sm" className="gap-2">
                          <FileText className="w-4 h-4" /> {L('ID Card', 'الكارنيه')}
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="info" className="space-y-4 pt-3">
              <MedicalNoteCard studentId={student.id} hasMedical={student.hasMedical} />
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-gray-600">{L('Personal Information', 'البيانات الشخصية')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-3">
                    <InfoRow label={L('Full Name (English)', 'الاسم بالكامل (إنجليزي)')} value={`${student.firstName} ${student.lastName}`} />
                    <InfoRow label={L('Full Name (Arabic)', 'الاسم بالكامل (عربي)')} value={student.fullNameAr} />
                    <InfoRow label={L('Father\'s Name', 'اسم الأب')} value={student.fatherName} />
                    <InfoRow label={L('Date of Birth', 'تاريخ الميلاد')} value={longDate(student.dateOfBirth)} />
                    <InfoRow label={L('Age', 'السن')} value={`${Math.floor((Date.now() - new Date(student.dateOfBirth).getTime()) / (365.25 * 24 * 60 * 60 * 1000))} ${L('years', 'سنة')}`} />
                    <InfoRow label={L('Gender', 'النوع')} value={student.gender === 'FEMALE' ? L('Girl', 'بنت') : student.gender === 'MALE' ? L('Boy', 'ولد') : student.gender} />
                    <InfoRow label={L('Blood Group', 'فصيلة الدم')} value={student.bloodGroup} />
                    <InfoRow label={L('Nationality', 'الجنسية')} value={student.nationality} />
                    {/* 9-ج (29/11): the school from the managed list (staff may change it here) */}
                    {canEditStudent ? (
                      <div className="rounded-xl border border-slate-100 p-2"><SchoolPicker studentId={student.id} current={student.schoolName ?? null} grade={student.regularSchoolGrade ?? null} staff onSaved={() => qc.invalidateQueries({ queryKey: ['student', id] })} /></div>
                    ) : (
                      <>
                        <InfoRow label={L('School', 'المدرسة')} value={student.schoolName} />
                        <InfoRow label={L('School Grade', 'سنة الدراسة')} value={student.regularSchoolGrade} />
                      </>
                    )}
                    <InfoRow label={L('Admission Date', 'تاريخ التسجيل')} value={longDate(student.admissionDate)} />
                    <InfoRow label={L('Adm. Number', 'رقم التسجيل')} value={student.admissionNumber} />
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-gray-600">{L('Contact & Address', 'التواصل والعنوان')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-3">
                    {/* step 8: phones may arrive hidden for the front desk — «show the number» is logged */}
                    <PhoneRow label={L('Phone', 'التليفون')}><SensitivePhone studentId={student.id} who="student" value={student.phoneNumber} /></PhoneRow>
                    <PhoneRow label={L('Emergency', 'رقم الطوارئ')}><SensitivePhone studentId={student.id} who="emergency" value={student.emergencyContact} /></PhoneRow>
                    <InfoRow label={L('Email', 'الإيميل')} value={student.email} />
                    {student.address != null && <InfoRow label={L('Address', 'العنوان')} value={student.address} />}
                    <InfoRow label={L('City', 'المدينة')} value={student.city} />
                  </dl>
                </CardContent>
              </Card>

              {/* old template placement — only for students who still have one */}
              {student.class && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm text-gray-600">{L('Academic Placement (Legacy)', 'التسكين القديم')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="space-y-3">
                      <InfoRow label={L('Class', 'الفصل')} value={student.class?.name} />
                      <InfoRow label={L('Section', 'الجروب')} value={student.section} />
                      <InfoRow label={L('Roll Number', 'رقم الجلوس')} value={student.rollNumber} />
                    </dl>
                  </CardContent>
                </Card>
              )}

              {isAdmin && <StudentTimelineCard studentId={student.id} />}
              {/* old template section-enrollment tools (academic year, withdraw, re-enrol): admins only, at the end */}
              {isAdmin && (
                <StudentEnrollmentsPanel
                  studentId={student.id}
                  campusId={student.campus.id}
                  batchId={student.batch?.id}
                  canManage={canEditStudent}
                />
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
