'use client'

import { Fragment, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { ApiError, fetchApi } from '@/lib/api-client'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from '@/components/ui/table'
import { ChevronDown, Loader2, TrendingUp, AlertTriangle, CalendarCheck, Users } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { cairoToday } from '@/lib/dates/cairo'
import { L, useI18n } from '@/lib/i18n/client'
import { campusLabel } from '@/lib/places/label'

interface Campus { id: string; name: string; code: string }

interface GroupRow {
  classSectionId: string
  label: string
  campusName: string
  totalStudents: number
  totalMarked: number
  present: number
  absent: number
  late: number
  excused: number
  attendanceRate: number | null
}

interface AtRiskStudent {
  studentId: string
  studentEnrollmentId: string
  name: string
  registrationNumber: string
  classSectionId: string
  classSection: string
  campusName: string
  totalMarkedDays: number
  present: number
  absent: number
  late: number
  excused: number
  attendanceRate: number | null
  consecutiveUnexcusedAbsences: number
  atRisk: boolean
}

interface AttendanceReport {
  academicYear: { id: string; name: string } | null
  consecutiveAbsenceThreshold: number
  overallRate: number | null
  totalRecordsMarked: number
  groups: GroupRow[]
  atRiskStudents: AtRiskStudent[]
  students: AtRiskStudent[]
}

function rateBadge(rate: number | null) {
  if (rate === null) return <Badge variant="outline" className="text-slate-400">{L('No data', 'مفيش بيانات')}</Badge>
  if (rate >= 90) return <Badge className="bg-emerald-50 text-emerald-700 border-emerald-100">{rate}%</Badge>
  if (rate >= 75) return <Badge className="bg-amber-50 text-amber-700 border-amber-100">{rate}%</Badge>
  return <Badge className="bg-rose-50 text-rose-700 border-rose-100">{rate}%</Badge>
}

export default function AttendanceReportPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const role = session?.user?.role as string | undefined
  const [campusId, setCampusId] = useState<string>('all')
  const [month, setMonth] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const { data: campuses = [] } = useQuery<Campus[]>({
    queryKey: ['campuses-for-attendance-report'],
    queryFn: () => fetchApi('/api/campuses'),
    enabled: role === 'SUPER_ADMIN',
  })

  const { data: report, isLoading, error } = useQuery<AttendanceReport>({
    queryKey: ['attendance-report', campusId, month],
    queryFn: () =>
      fetchApi(`/api/admin/reports/attendance?${new URLSearchParams({ ...(campusId !== 'all' && { campusId }), ...(month && { month }) })}`),
  })

  // the groups with sessions first, the weakest at the top; the ones without any mark sit at the end
  const groups = [...(report?.groups ?? [])].sort((a, b) => (a.attendanceRate ?? 101) - (b.attendanceRate ?? 101))

  if (error instanceof ApiError && error.status === 403) return <AccessDenied title={L('Attendance Report', 'تقرير الحضور')} message={L('You do not have access to this page.', 'مش عندك صلاحية للصفحة دي.')} />

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{L('Attendance Report', 'تقرير الحضور')}</h1>
          <CardDescription>
            {month ? L('The sessions of the chosen month.', 'حصص الشهر اللي اخترته.') : L('All the sessions marked so far.', 'كل الحصص المتسجلة لحد دلوقتي.')}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Input type="month" value={month} max={cairoToday().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} aria-label={L('Month', 'الشهر')} className="h-9 w-40" />
        {role === 'SUPER_ADMIN' && (
          <Select value={campusId} onValueChange={setCampusId}>
            <SelectTrigger className="w-48"><SelectValue placeholder={L('All campuses', 'كل الفروع')} /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{L('All campuses', 'كل الفروع')}</SelectItem>
              {campuses.map((c) => (
                <SelectItem key={c.id} value={c.id}>{campusLabel(c)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <DataExchangeButtons dataset="attendance" filters={{ campusId: campusId === 'all' ? null : campusId, from: month ? `${month}-01` : null, to: month ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10) : null }} />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : !report ? (
        <p className="text-sm text-slate-400 text-center py-16">{L('Could not load the attendance report.', 'تقرير الحضور ماحمّلش.')}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-slate-900">
                    {report.overallRate === null ? '—' : `${report.overallRate}%`}
                  </p>
                  <p className="text-xs text-slate-500">{L('Overall attendance rate', 'نسبة الحضور الكلية')}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
                  <CalendarCheck className="w-5 h-5 text-slate-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-slate-900">{report.totalRecordsMarked}</p>
                  <p className="text-xs text-slate-500">{L('Attendance marks (one per student and session)', 'تسجيلات الحضور (طالب في حصة)')}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-slate-900">{report.atRiskStudents.length}</p>
                  <p className="text-xs text-slate-500">
                    {L(`At risk (${report.consecutiveAbsenceThreshold}+ absences in a row, no excuse)`, `في خطر (${report.consecutiveAbsenceThreshold} غيابات أو أكتر ورا بعض من غير عذر)`)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                {L('Students at risk', 'طلاب في خطر')}
              </CardTitle>
              <CardDescription>
                {L(`${report.consecutiveAbsenceThreshold} or more absences in a row without an excuse, the longest first.`, `${report.consecutiveAbsenceThreshold} غيابات أو أكتر ورا بعض من غير عذر، الأكتر الأول.`)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {report.atRiskStudents.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-6">{L('No students currently at risk.', 'مفيش طلاب في خطر دلوقتي.')}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{L('Student', 'الطالب')}</TableHead>
                      <TableHead>{L('Group', 'الجروب')}</TableHead>
                      <TableHead className="text-center">{L('Consecutive absences', 'غياب متتالي')}</TableHead>
                      <TableHead className="text-center">{L('Overall rate', 'النسبة الكلية')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.atRiskStudents.map((s) => (
                      <TableRow key={s.studentEnrollmentId}>
                        <TableCell>
                          <p className="font-medium text-slate-800">{s.name}</p>
                          <p className="text-xs text-slate-400">{s.registrationNumber}</p>
                        </TableCell>
                        <TableCell className="text-sm text-slate-600">
                          {s.classSection}
                          <span className="text-slate-400"> · {s.campusName}</span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge className="bg-rose-50 text-rose-700 border-rose-100">
                            {L(`${s.consecutiveUnexcusedAbsences} session(s)`, arCount(s.consecutiveUnexcusedAbsences, AR_NOUN.session))}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">{rateBadge(s.attendanceRate)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-600" />
                {L('By group', 'حسب الجروب')}
              </CardTitle>
              <CardDescription>{L('The weakest first. Tap a group to see its students. An excused absence counts as absent.', 'الأضعف الأول. دوس على الجروب تشوف طلابه. الغياب بعذر محسوب غياب.')}</CardDescription>
            </CardHeader>
            <CardContent>
              {report.groups.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-6">{L('No attendance has been marked yet.', 'لسه مفيش حضور متسجل.')}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{L('Group', 'الجروب')}</TableHead>
                      <TableHead className="text-center">{L('Students', 'الطلاب')}</TableHead>
                      <TableHead className="text-center">{L('Present', 'حاضر')}</TableHead>
                      <TableHead className="text-center">{L('Absent', 'غايب')}</TableHead>
                      <TableHead className="text-center">{L('Late', 'متأخر')}</TableHead>
                      <TableHead className="text-center">{L('Excused', 'بعذر')}</TableHead>
                      <TableHead className="text-center">{L('Rate', 'النسبة')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {groups.map((g) => (
                      <Fragment key={g.classSectionId}>
                      <TableRow className="cursor-pointer" onClick={() => setOpen(open === g.classSectionId ? null : g.classSectionId)}>
                        <TableCell>
                          <button type="button" aria-expanded={open === g.classSectionId} className="flex items-center gap-1 text-start font-medium text-slate-800"><ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open === g.classSectionId ? 'rotate-180' : ''}`} aria-hidden />{g.label}</button>
                          <p className="text-xs text-slate-400">{g.campusName}</p>
                        </TableCell>
                        <TableCell className="text-center">{g.totalStudents}</TableCell>
                        <TableCell className="text-center">{g.present}</TableCell>
                        <TableCell className="text-center">{g.absent}</TableCell>
                        <TableCell className="text-center">{g.late}</TableCell>
                        <TableCell className="text-center">{g.excused}</TableCell>
                        <TableCell className="text-center">{rateBadge(g.attendanceRate)}</TableCell>
                      </TableRow>
                      {open === g.classSectionId && report.students.filter((s) => s.classSectionId === g.classSectionId).map((s) => (
                        <TableRow key={s.studentEnrollmentId} className="bg-slate-50">
                          <TableCell className="ps-9" colSpan={2}><p className="text-sm text-slate-800">{s.name}</p><p className="text-xs text-slate-400" dir="ltr">{s.registrationNumber}</p></TableCell>
                          <TableCell className="text-center">{s.present}</TableCell>
                          <TableCell className="text-center">{s.absent}</TableCell>
                          <TableCell className="text-center">{s.late}</TableCell>
                          <TableCell className="text-center">{s.excused}</TableCell>
                          <TableCell className="text-center">{rateBadge(s.attendanceRate)}</TableCell>
                        </TableRow>
                      ))}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
