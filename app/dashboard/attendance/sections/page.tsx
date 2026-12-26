'use client'

import { PackageMark, type Mark } from '@/components/family-packages/PackageMark'
import { MakeupGuests, type Guest } from '@/components/makeup/MakeupGuests'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ICONS } from '@/lib/ui/icons'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { SavedTick, useSavedFlash } from '@/components/ui/motion'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { AttendanceNotice, type AttendanceNoticeData } from '@/components/attendance/AttendanceNotice'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L } from '@/lib/i18n/client'
import { PresenceInputs, type Presence } from '@/components/attendance/PresenceInputs'
import { useState, useEffect, useRef } from 'react'
import { useSheetSave, useSheetsAhead } from '@/components/attendance/use-sheet-save'
import dynamic from 'next/dynamic'
// S445: the lessons and session-report panels (markdown reader etc.) load after the attendance list, not with it
const EndSessionButton = dynamic(() => import('@/components/pickup/EndSessionButton').then((m) => m.EndSessionButton), { ssr: false })
const GroupLessonsPanel = dynamic(() => import('@/components/lms/GroupLessonsPanel').then((m) => m.GroupLessonsPanel), { ssr: false })
const SessionAlbumPanel = dynamic(() => import('@/components/albums/SessionAlbumPanel').then((m) => m.SessionAlbumPanel), { ssr: false })
const ReportIncidentLink = dynamic(() => import('@/components/incidents/bits').then((m) => m.ReportIncidentLink), { ssr: false })
const SessionMarksPanel = dynamic(() => import('@/components/session-marks/SessionMarksPanel').then((m) => m.SessionMarksPanel), { ssr: false })
const SessionReportPanel = dynamic(() => import('@/components/session-reports/SessionReportPanel').then((m) => m.SessionReportPanel), { ssr: false })
import { OnlineLinkField } from '@/components/online/OnlineLinkField'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from '@/components/ui/select'
import { notify } from '@/lib/notify'
import { Save, Loader2, Download, ClipboardCheck, CalendarDays, FileCheck } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { TodaySessions } from '@/components/dashboard/TodaySessions'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { fadeUp, staggerContainer } from '@/lib/animations'
import { EmptyState } from '@/components/shared/empty-state'
import { DateInput } from '@/components/ui/date-input'
import { cairoToday } from '@/lib/dates/cairo'
import { shortDay } from '@/lib/dates/session-day'
import { ask } from '@/components/ui/confirm-dialog'
import { daysBefore, isOldAttendanceDay } from '@/lib/attendance/old-date'
import { MedicalMark } from '@/components/students/MedicalMark'
import { sessionOfLabel } from '@/lib/groups/session-label'

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'

interface RosterRow {
  studentEnrollmentId: string
  rollNumber: string
  student: { id: string; firstName: string; lastName: string }
  todayStatus: AttendanceStatus | null
  package?: Mark | null
  isWithdrawn?: boolean
  excuse?: { status: string; reason: string; kind?: string | null } | null
  onlineJoinedAt?: string | null
  hasMedical?: boolean
  /** a02: this student attends this session another way (e.g. ONLINE while travelling) */
  attendsAs?: string | null
  recordedWatchPercent?: number | null
  /** a02 batch 5: saved detail beside the status, and online minutes */
  todayDetail?: string | null
  todayMinutes?: number | null
}

const STATUS_BTNS: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']
const STATUS_LABEL: Record<AttendanceStatus, () => string> = {
  PRESENT: () => L('Present', 'حاضر'), ABSENT: () => L('Absent', 'غايب'), LATE: () => L('Late', 'متأخر'), EXCUSED: () => L('Excused', 'بعذر'),
}

export default function SectionAttendancePage() {
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  // 2026-10-23 (live test): follow the Permissions page (attendance:create, same as the API) — the fixed role list
  // left out secretaries and branch managers although they may record attendance
  const { can, ready: permsReady } = useMyPermissions()
  const isAllowed = can('attendance', 'create')

  const [classSectionId, setClassSectionId] = useState('')
  const searchParams = useSearchParams()
  useEffect(() => {
    const fromUrl = searchParams.get('classSectionId')
    if (fromUrl) setClassSectionId(fromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // S2494: a link may also choose the day (?date=)
  const [date, setDate] = useState(() => { const d = searchParams.get('date'); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= cairoToday() ? d : cairoToday() })
  const [batchId, setBatchId] = useState('')
  const [shiftId, setShiftId] = useState('')
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({})
  // a02 batch 5: online detail + minutes per student (starts from what was saved)
  const dirty = useRef(false), shownFor = useRef('')
  const [presence, setPresence] = useState<Record<string, Presence>>({})
  const [exportStartDate, setExportStartDate] = useState(() => cairoToday(new Date(Date.now() - 7 * 86_400_000)))
  const [exportEndDate, setExportEndDate] = useState(cairoToday())

  const { data: years } = useQuery({
    queryKey: ['academic-years-att'],
    queryFn: () => fetchApi<Array<{ id: string; name: string; isActive: boolean; isLocked: boolean }>>('/api/academic-years'),
    enabled: isAllowed,
  })
  const activeYear = (years ?? []).find((y) => y.isActive)

  const { data: sections } = useQuery({
    queryKey: ['class-sections-att'],
    queryFn: () => fetchApi<any[]>('/api/class-sections'),
    enabled: isAllowed,
  })

  const { data: batches } = useQuery({
    queryKey: ['batches-att'],
    queryFn: () => fetchApi<any[]>('/api/batches'),
    enabled: false, // batches are switched off (TechNova)
  })

  const { data: shifts } = useQuery({
    queryKey: ['shifts-att'],
    queryFn: () => fetchApi<any[]>('/api/shifts'),
    enabled: isAllowed,
  })

  const { data: roster, isLoading, refetch } = useQuery({
    queryKey: ['enrollment-roster', classSectionId, date, batchId, shiftId],
    queryFn: () => {
      const params = new URLSearchParams({
        classSectionId,
        date,
        ...(batchId && { batchId }),
        ...(shiftId && { shiftId }),
      })
      return fetchApi<{ enrollments: RosterRow[]; stats: any; sessionMode?: string; notice?: AttendanceNoticeData | null; guests?: Guest[] }>(`/api/enrollment-attendance/roster?${params}`)
    },
    enabled: !!classSectionId,
  })

  const { data: todaySheets } = useQuery({ queryKey: ['home-today-sessions', cairoToday()], queryFn: () => fetchApi<{ sessions: { groupId: string; status: string }[] }>(`/api/groups/schedule?from=${cairoToday()}&to=${cairoToday()}`), enabled: isAllowed && can('class_sections', 'read'), staleTime: 60_000 })
  useSheetsAhead('enrollment-roster', [...new Set((todaySheets?.sessions ?? []).filter((x) => x.status !== 'CANCELLED' && x.status !== 'HOLIDAY' && x.status !== 'HELD').map((x) => x.groupId))], (id, day) => `/api/enrollment-attendance/roster?classSectionId=${id}&date=${day}`, (id, day) => [id, day, '', ''])
  const [saved, flashSaved] = useSavedFlash() // S109: «saved ✓» on the button
  // S480: a day more than 14 days ago is a late correction — ask first (the server logs who changed what)
  const saveChecked = async () => {
    if (isOldAttendanceDay(date, cairoToday())) {
      const d = daysBefore(date, cairoToday())
      const ok = await ask(L(`This day was ${d} days ago. Change its attendance? Your name is recorded with the change.`, `اليوم ده كان من ${arCount(d, AR_NOUN.day)}. متأكد إنك عايز تعدّل حضوره؟ اسمك هيتسجّل مع التعديل.`), { title: L('An old day', 'يوم قديم'), yes: L('Yes, save', 'أيوه، احفظ'), no: L('Cancel', 'إلغاء') })
      if (!ok) return
    }
    saveMutation.mutate()
  }
  const saveSheet = useSheetSave()
  const saveMutation = useMutation({
    networkMode: 'always', // 2-هـ (S2785): no internet → the sheet is kept on this phone (the default would wait for ever)
    mutationFn: () => saveSheet({
      classSectionId, date, label: (sections ?? []).filter((x) => x.id === classSectionId).map((x) => `${x.className ?? ''} ${x.sectionName ?? ''}`.trim())[0] || L('the group', 'الجروب'),
      seen: Object.fromEntries((roster?.enrollments ?? []).map((r) => [r.studentEnrollmentId, r.todayStatus ?? null])),
      records: (roster?.enrollments ?? []).map((row) => ({
            studentEnrollmentId: row.studentEnrollmentId,
            status: statusMap[row.studentEnrollmentId] ?? row.todayStatus ?? 'PRESENT',
            // a02 batch 5: online detail + minutes (the server keeps only what fits the way)
            ...(presence[row.studentEnrollmentId] ?? { detail: row.todayDetail ?? null, minutes: row.todayMinutes ?? null }),
          })),
    }),
    onSuccess: (r) => {
      dirty.current = false
      if (r === null) { notify.success(L('No internet: the attendance is kept on this phone and is sent when it is back', 'مفيش نت: الحضور اتحفظ على الموبايل وهيتبعت لما النت يرجع'), { duration: 10_000 }); return }
      notify.success(L('Attendance saved', 'الحضور اتحفظ'))
      flashSaved()
      refetch()
      // Keep the additive session-progress/history views in sync with the
      // save above — read-only refresh only, doesn't touch the save itself.
      queryClient.invalidateQueries({ queryKey: ['group-session-progress', classSectionId] })
      queryClient.invalidateQueries({ queryKey: ['group-session-history', classSectionId] })
      queryClient.invalidateQueries({ queryKey: ['group-lessons', classSectionId] })
      queryClient.invalidateQueries({ queryKey: ['session-report', classSectionId] })
    },
    onError: (e: Error) => notify.error(e.message),
  })

  const exportMutation = useMutation({
    mutationFn: async () => {
      const response = await fetchDirect('/api/enrollment-attendance/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classSectionId,
          startDate: exportStartDate,
          endDate: exportEndDate,
          ...(batchId && { batchId }),
          ...(shiftId && { shiftId }),
          }),
      })
      if (!response.ok) throw new Error(L('Export failed', 'التصدير فشل'))
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `attendance_${cairoToday()}.xlsx`
      a.click()
      window.URL.revokeObjectURL(url)
    },
    onSuccess: () => notify.success(L('Attendance exported', 'الحضور اتصدّر')),
    onError: (e: Error) => notify.error(e.message),
  })

  // ── Session progress (read-only) + "who actually taught this session" ──
  // Additive only — never affects the attendance save flow above.
  const { data: sessionProgress } = useQuery({
    queryKey: ['group-session-progress', classSectionId],
    queryFn: () => fetchApi<{
      hasLevel: boolean
      courseName?: string
      levelName?: string
      cycleNumber?: number
      sessionsSoFar?: number
      sessionsPerCycle?: number
      nextSessionNumber?: number
      isLastSessionOfCycle?: boolean
    }>(`/api/groups/${classSectionId}/session-progress`),
    enabled: !!classSectionId,
  })

  const { data: teacherOptionsForSession = [] } = useQuery({
    queryKey: ['teachers-for-session', classSectionId],
    queryFn: async () => {
      const res = await fetchApi<{ teachers: { id: string; firstName: string; lastName: string }[] }>('/api/teachers/for-selection?mode=all')
      return res.teachers
    },
    enabled: !!classSectionId,
  })

  const { data: sessionHistory } = useQuery({
    queryKey: ['group-session-history', classSectionId],
    queryFn: () => fetchApi<{
      current: { courseName: string | null; levelName: string | null; cycleNumber: number | null; sessions: { sessionNumber: number; date: string }[] }
      pastCycles: { id: string; label: string; completedAt: string; sessions: { sessionNumber: number; date: string }[] }[]
    }>(`/api/groups/${classSectionId}/session-history`),
    enabled: !!classSectionId,
  })
  const [showPastCycles, setShowPastCycles] = useState(false)
  const [openPastCycleId, setOpenPastCycleId] = useState<string | null>(null)

  const [taughtByTeacherId, setTaughtByTeacherId] = useState('')
  const { data: currentSessionTeacher } = useQuery({
    queryKey: ['session-teacher', classSectionId, date],
    queryFn: () => fetchApi<{ taughtByTeacherId: string | null }>(`/api/groups/${classSectionId}/session-teacher?date=${date}`),
    enabled: !!classSectionId && !!date,
  })
  useEffect(() => {
    setTaughtByTeacherId(currentSessionTeacher?.taughtByTeacherId ?? '')
  }, [currentSessionTeacher])
  const saveSessionTeacherMutation = useMutation({
    mutationFn: (teacherId: string) =>
      fetchApi(`/api/groups/${classSectionId}/session-teacher`, {
        method: 'POST',
        body: JSON.stringify({ date, teacherId: teacherId || null }),
      }),
    onSuccess: () => {
      notify.success(L('Session instructor recorded', 'اتسجّل مين شرح الحصة'))
      queryClient.invalidateQueries({ queryKey: ['session-teacher', classSectionId, date] })
    },
    onError: (e: Error) => notify.error(e.message),
  })


  useEffect(() => {
    if (!roster?.enrollments?.length) {
      setStatusMap({})
      return
    }
    const next: Record<string, AttendanceStatus> = {}
    for (const row of roster.enrollments) {
      next[row.studentEnrollmentId] = row.todayStatus ?? (row.excuse?.status === 'APPROVED' ? 'EXCUSED' : 'PRESENT')
    }
    // 2-هـ: the same sheet loaded again by itself (internet back, back to this tab): marks not saved yet stay
    const id = `${classSectionId}|${date}`
    if (dirty.current && shownFor.current === id) { setStatusMap((m) => ({ ...next, ...m })); return }
    shownFor.current = id; dirty.current = false
    setStatusMap(next)
    setPresence({}) // a02: a new date / group starts from what was saved
  }, [roster])

  if (!permsReady) return <ScreenSkeleton />
  if (!isAllowed) {
    return (
      <div className="p-8 text-center text-gray-500">
        {L('You do not have permission to mark attendance.', 'مش مسموح لك تسجّل الحضور.')}
      </div>
    )
  }

  return (
    <motion.div initial="initial" animate="animate" variants={staggerContainer} className="space-y-4 max-w-7xl mx-auto">
      <PageHeader
        icon={ICONS.attendance}
        title={L('Attendance', 'الحضور')}
        help={L('Pick the group and the date, mark each student, then save.', 'اختار الجروب والتاريخ، علّم كل طالب، وبعدين احفظ.')}
        more={[
          { label: L('Groups schedule', 'جدول الجروبات'), href: '/dashboard/schedule', icon: CalendarDays },
          { label: L('Absence excuses', 'أعذار الغياب'), href: '/dashboard/absence-excuses', icon: FileCheck },
        ]}
      />
      <ScreenNumbers screen="attendance" />
      <AttentionLine screen="attendance" />
      {/* S482: today's sessions as cards — one tap opens the sheet instead of searching the long group list */}
      {!classSectionId && <TodaySessions onPick={(id) => { setDate(cairoToday()); setClassSectionId(id) }} />}

      {!activeYear && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {L('No active academic year — create one before marking attendance:', 'مفيش سنة دراسية شغالة — اعمل واحدة قبل ما تسجّل الحضور:')}{' '}
          <Link href="/dashboard/academic" className="font-medium underline">{L('Academic Engine', 'المحرك الأكاديمي')}</Link>
        </div>
      )}

      {activeYear?.isLocked && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {L('Academic year', 'السنة الدراسية')} <strong>{activeYear.name}</strong> {L('is locked — attendance cannot be changed.', 'مقفولة — الحضور مايتغيّرش.')}
        </div>
      )}

      {session?.user?.role === 'TEACHER' && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <p className="font-semibold">{L('Absence excuses', 'أعذار الغياب')}</p>
          <p className="mt-1">
            {L('An approved excuse shows under the student and he is marked Excused automatically. An excuse still waiting is shown too — mark the student as usual until it is approved.', 'العذر المقبول بيظهر تحت اسم الطالب وبيتعلّم «بعذر» لوحده. والعذر اللي لسه مستني بيظهر برضه — علّم الطالب عادي لحد ما يتقبل.')}
          </p>
        </div>
      )}

      <motion.div variants={fadeUp(0.2)}>
        <Card className="border border-slate-200/60 shadow-soft-md">
        <CardHeader>
          <CardTitle className="text-base">{L('Group and date', 'الجروب والتاريخ')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{L('Group', 'الجروب')} *</Label>
              <Select
                value={classSectionId}
                onValueChange={(v) => {
                  setClassSectionId(v)
                  setStatusMap({})
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={L('Choose a group', 'اختار جروب')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{L('Running', 'شغالة')}</SelectLabel>
                    {(sections ?? []).filter((s: { status?: string }) => s.status !== 'COMPLETED').map((s: { id: string; className: string; sectionName: string; campus?: { name: string } }) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.className}-{s.sectionName} ({s.campus?.name})
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  {(sections ?? []).some((s: { status?: string }) => s.status === 'COMPLETED') && (
                    <SelectGroup>
                      <SelectLabel>{L('Finished', 'خلصت')}</SelectLabel>
                      {(sections ?? []).filter((s: { status?: string }) => s.status === 'COMPLETED').map((s: { id: string; className: string; sectionName: string; campus?: { name: string } }) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.className}-{s.sectionName} ({s.campus?.name})
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{L('Date', 'التاريخ')}</Label>
              <DateInput
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={date}
                max={cairoToday()}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          {activeYear && (
            <p className="text-xs text-gray-500">
              {L('Academic year', 'السنة الدراسية')}: <strong>{activeYear.name}</strong>
              {activeYear.isLocked ? L(' (locked)', ' (مقفولة)') : ''}
            </p>
          )}
        </CardContent>
      </Card>
      </motion.div>

      {/* S2540 (25/12): the children come right under the group. On a phone they were under the lesson plan, the reports and the
          Excel export, so «take attendance» opened a screen with no child on it. */}
      {classSectionId && (
        <motion.div variants={fadeUp(0.4)}>
          <Card className="border border-slate-200/60 shadow-soft-md">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">{L('Students', 'الطلاب')}</CardTitle>
              <CardDescription>
                {L(`${roster?.enrollments?.length ?? 0} students`, arCount(roster?.enrollments?.length ?? 0, AR_NOUN.student))}
                {/* follows what is marked on the screen (live test: the count did not change while marking) */}
                {!roster?.notice && !!roster?.enrollments?.length && ` • ${L('Present', 'حاضر')}: ${Object.values(statusMap).filter((x) => x === 'PRESENT' || x === 'LATE').length}`}
              </CardDescription>
            </div>
            <Button
              className="gap-2 max-md:hidden"
              onClick={() => void saveChecked()}
              disabled={
                saveMutation.isPending ||
                !(roster?.enrollments?.length) ||
                !!roster?.notice ||
                !activeYear ||
                activeYear.isLocked
              }
            >
              {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? null : <Save className="w-4 h-4" />}
              {saved ? <SavedTick label={L('Saved', 'اتحفظ')} /> : L('Save attendance', 'احفظ الحضور')}
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            <MakeupGuests guests={roster?.guests} onDone={() => refetch()} />
            {isLoading ? (
              <PageSkeleton variant="list" rows={6} title={false} />
            ) : roster?.notice ? (
              <AttendanceNotice notice={roster.notice} groupId={classSectionId} staff />
            ) : !(roster?.enrollments?.length) ? (
              <p className="text-sm text-amber-700">
                {L('No students in this group yet. Add them from the group page.', 'مفيش طلاب في الجروب ده لسه. ضيفهم من صفحة الجروب.')}
              </p>
            ) : (
              (roster?.enrollments ?? []).map((row) => {
                const current =
                  statusMap[row.studentEnrollmentId] ?? row.todayStatus ?? 'PRESENT'
                return (
                  <div
                    key={row.studentEnrollmentId}
                    className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3"
                  >
                    <div>
                      <p className="font-medium flex items-center gap-1.5">
                        {row.student.firstName} {row.student.lastName}
                        {row.isWithdrawn && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 font-medium">
                            {L('Excluded', 'اتشال من الجروب')}
                          </span>
                        )}
                      </p>
                      <PackageMark v={row.package} />{row.attendsAs === 'ONLINE' && <p className="mt-1 text-xs font-semibold text-indigo-700">💻 {L('Attends this session online', 'بيحضر الحصة دي أونلاين')}</p>}
                      {row.recordedWatchPercent != null && <p className="mt-1 text-xs font-semibold text-violet-700">🎬 {L(`Watched ${row.recordedWatchPercent}% of the recorded session`, `اتفرج على ${row.recordedWatchPercent}% من الحصة المسجلة`)}</p>}
                      <PresenceInputs mode={row.attendsAs ?? roster?.sessionMode} present={current === 'PRESENT' || current === 'LATE'}
                        value={presence[row.studentEnrollmentId] ?? { detail: row.todayDetail ?? null, minutes: row.todayMinutes ?? null }}
                        onChange={(v) => { dirty.current = true; setPresence({ ...presence, [row.studentEnrollmentId]: v }) }} />
                      {row.hasMedical && <MedicalMark studentId={row.student.id} />}
                      {row.onlineJoinedAt && <p className="mt-1 text-xs text-emerald-700">🟢 {L('Joined online', 'دخل أونلاين')} {new Date(row.onlineJoinedAt).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: '2-digit', minute: '2-digit' })}</p>}
                      {row.excuse && (
                        <p className={`mt-1 text-xs ${row.excuse.status === 'APPROVED' ? 'text-indigo-700' : 'text-amber-700'}`}>
                          {row.excuse.status === 'APPROVED' ? L('Excused', 'بعذر') : L('Excuse waiting for approval', 'عذر مستني الموافقة')}: {row.excuse.reason}{row.excuse.kind === 'TECHNICAL' ? ` · ${L('technical problem', 'مشكلة تقنية')}` : ''}
                        </p>
                      )}
                    </div>
                    {/* S118 (30/11): on a phone the four buttons fill the row, thumb-sized */}
                    <div className="flex gap-1 max-md:grid max-md:w-full max-md:grid-cols-4">
                      {STATUS_BTNS.map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={current === st ? 'default' : 'outline'}
                          aria-pressed={current === st}
                          className="text-xs px-2 h-8 max-md:h-11 max-md:text-sm"
                          onClick={() =>
                            { dirty.current = true; setStatusMap((m) => ({ ...m, [row.studentEnrollmentId]: st })) }
                          }
                        >
                          {STATUS_LABEL[st]()}
                        </Button>
                      ))}
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>
        {/* item 4 (30/11): on a phone «save» stays at the bottom, under the thumb, above the bottom menu */}
        {!!roster?.enrollments?.length && !roster?.notice && (
          <div className="sticky bottom-[4.75rem] z-30 mt-3 md:hidden">
            <Button
              className="h-12 w-full gap-2 rounded-2xl text-base shadow-lg"
              onClick={() => void saveChecked()}
              disabled={saveMutation.isPending || !activeYear || activeYear.isLocked}
            >
              {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saved ? <SavedTick label={L('Saved', 'اتحفظ')} /> : <>{L('Save attendance', 'احفظ الحضور')} · {Object.values(statusMap).filter((x) => x === 'PRESENT' || x === 'LATE').length}/{roster.enrollments.length}</>}
            </Button>
          </div>
        )}
        </motion.div>
      )}

      {/* Session progress + who actually taught (read-only additions) */}
      {classSectionId && sessionProgress?.hasLevel && (
        <motion.div variants={fadeUp(0.25)}>
          <Card className={`border shadow-soft-sm ${sessionProgress.isLastSessionOfCycle ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200/60'}`}>
            <CardContent className="pt-5 space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                {sessionProgress.courseName} — {sessionProgress.levelName} · {sessionOfLabel(sessionProgress.nextSessionNumber, sessionProgress.sessionsPerCycle)} · {L('Month', 'شهر')} {sessionProgress.cycleNumber}
              </p>
              {sessionProgress.isLastSessionOfCycle && (
                <p className="text-xs text-amber-700 font-medium">
                  {L('This looks like the last session of the month — the month may close once it is marked.', 'دي غالبًا آخر حصة في الشهر — الشهر ممكن يتقفل أول ما تتسجل.')}
                </p>
              )}
              <div className="space-y-1.5 pt-1">
                <Label className="text-xs text-gray-600">{L('Who actually taught this session? (only if not the usual instructor)', 'مين شرح الحصة دي فعلًا؟ (لو مش المدرب المعتاد بس)')}</Label>
                <div className="flex gap-2">
                  <Select value={taughtByTeacherId} onValueChange={setTaughtByTeacherId}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder={L('The usual instructor', 'المدرب المعتاد')} />
                    </SelectTrigger>
                    <SelectContent>
                      {teacherOptionsForSession.map((t) => (
                        <SelectItem key={t.id} value={t.id}>{t.firstName} {t.lastName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm" variant="outline"
                    disabled={!taughtByTeacherId || saveSessionTeacherMutation.isPending}
                    onClick={() => saveSessionTeacherMutation.mutate(taughtByTeacherId)}
                  >
                    {saveSessionTeacherMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : L('Record', 'سجّل')}
                  </Button>
                </div>
              </div>

              {sessionHistory && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <Label className="text-xs text-gray-600">{L('Sessions so far', 'الحصص اللي اتعملت')}</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {sessionHistory.current.sessions.map((s) => (
                      <button
                        key={s.date}
                        type="button"
                        onClick={() => setDate(s.date)}
                        className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                          date === s.date ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {L('Session', 'حصة')} {s.sessionNumber} · {L(shortDay(s.date, false), shortDay(s.date, true))}
                      </button>
                    ))}
                  </div>

                  {sessionHistory.pastCycles.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowPastCycles((v) => !v)}
                        className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                      >
                        {showPastCycles ? L('Hide past months', 'اخفي الشهور اللي فاتت') : `${L('Past months', 'الشهور اللي فاتت')} (${sessionHistory.pastCycles.length})`}
                      </button>
                      {showPastCycles && (
                        <div className="mt-2 space-y-2">
                          {sessionHistory.pastCycles.map((cycle) => (
                            <div key={cycle.id} className="border border-slate-100 rounded-lg p-2">
                              <button
                                type="button"
                                onClick={() => setOpenPastCycleId((v) => (v === cycle.id ? null : cycle.id))}
                                className="text-xs font-medium text-slate-700"
                              >
                                {cycle.label} — {L(shortDay(String(cycle.completedAt).slice(0, 10), false), shortDay(String(cycle.completedAt).slice(0, 10), true))}
                              </button>
                              {openPastCycleId === cycle.id && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {cycle.sessions.length === 0 ? (
                                    <p className="text-xs text-slate-400">{L('No sessions recorded.', 'مفيش حصص متسجلة.')}</p>
                                  ) : (
                                    cycle.sessions.map((s) => (
                                      <button
                                        key={s.date}
                                        type="button"
                                        onClick={() => setDate(s.date)}
                                        className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                                          date === s.date ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        {L('Session', 'حصة')} {s.sessionNumber} · {L(shortDay(s.date, false), shortDay(s.date, true))}
                                      </button>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* LMS L2: lesson plan — only for the instructor / managers (hidden for secretaries) */}
      {classSectionId && <OnlineLinkField groupId={classSectionId} date={date} />}
      {classSectionId && <EndSessionButton groupId={classSectionId} />}
      {classSectionId && <GroupLessonsPanel groupId={classSectionId} />}
      {classSectionId && <SessionMarksPanel groupId={classSectionId} date={date} />}
      {classSectionId && <SessionReportPanel groupId={classSectionId} date={date} />}
      {classSectionId && <SessionAlbumPanel groupId={classSectionId} date={date} />}
      {classSectionId && <ReportIncidentLink groupId={classSectionId} />}

      {/* Export Card */}
      {classSectionId && (
        <motion.div variants={fadeUp(0.3)}>
          <Card className="border-blue-200 bg-blue-50/50 shadow-soft-sm">
          <CardHeader>
            <CardTitle className="text-base">{L('Export attendance', 'تصدير الحضور')}</CardTitle>
            <CardDescription>{L('Download the attendance as Excel', 'نزّل الحضور Excel')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>{L('From', 'من')}</Label>
                <DateInput
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={exportStartDate}
                  onChange={(e) => setExportStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>{L('To', 'لحد')}</Label>
                <DateInput
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={exportEndDate}
                  onChange={(e) => setExportEndDate(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  className="w-full gap-2"
                  variant="outline"
                  onClick={() => exportMutation.mutate()}
                  disabled={exportMutation.isPending || !exportStartDate || !exportEndDate}
                >
                  {exportMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {L('Export Excel', 'صدّر Excel')}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
        </motion.div>
      )}
    </motion.div>
  )
}
