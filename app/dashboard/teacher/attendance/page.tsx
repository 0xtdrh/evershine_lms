'use client'

import { PackageMark, type Mark } from '@/components/family-packages/PackageMark'
import { MakeupGuests, type Guest } from '@/components/makeup/MakeupGuests'
import { StarButtons } from '@/components/nova/StarButtons'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { AttendanceNotice, type AttendanceNoticeData } from '@/components/attendance/AttendanceNotice'
import { L, useI18n } from '@/lib/i18n/client'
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
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import QRScannerModal from '@/components/QRScannerModal'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/lib/notify'
import {
  Loader2, QrCode, Download, RefreshCw, CheckCircle, ScanLine,
  ClipboardList, UserCheck, UserX, Clock, Info, Timer
} from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'
import { cairoToday } from '@/lib/dates/cairo'
import { TodaySessions } from '@/components/dashboard/TodaySessions'
import { ask } from '@/components/ui/confirm-dialog'
import { daysBefore, isOldAttendanceDay } from '@/lib/attendance/old-date'
import { MedicalMark } from '@/components/students/MedicalMark'

/* ─── Types ────────────────────────────────────────────────────── */
type AttStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'

interface RosterRow {
  studentEnrollmentId: string
  rollNumber: string
  student: { id: string; firstName: string; lastName: string; registrationNumber?: string | null }
  todayStatus: AttStatus | null
  package?: Mark | null
  excuse?: { status: string; reason: string; kind?: string | null } | null
  onlineJoinedAt?: string | null
  hasMedical?: boolean
  /** a02: this student attends this session another way (e.g. ONLINE while travelling) */
  attendsAs?: string | null
  recordedWatchPercent?: number | null
  /** a02 batch 5: saved detail beside the status, and online minutes */
  todayDetail?: string | null
  todayRemarks?: string | null
  todayMinutes?: number | null
}

interface TeacherClassRecord {
  id: string
  name: string
  section: string
  classSectionId?: string | null
  legacyClassId?: string | null
  coveringDates?: string[] | null
  scheduleSlots?: { dayOfWeek: number; time: string }[] | null
}

interface TeacherSectionRecord {
  id: string
  className: string
  sectionName: string
  /** days this teacher covers the group as a substitute (null = own group) */
  coveringDates?: string[] | null
  scheduleSlots?: { dayOfWeek: number; time: string }[] | null
}

/* ─── Status config ─────────────────────────────────────────────── */
const STATUS_CONFIG: Record<AttStatus, { label: string; icon: React.ReactNode; active: string; idle: string }> = {
  PRESENT: {
    get label() { return L('Present', 'حاضر') }, icon: <UserCheck className="w-3.5 h-3.5" />,
    active: 'bg-emerald-600 text-white border-emerald-600',
    idle:   'border-emerald-300 text-emerald-700 hover:bg-emerald-50',
  },
  ABSENT: {
    get label() { return L('Absent', 'غايب') }, icon: <UserX className="w-3.5 h-3.5" />,
    active: 'bg-red-600 text-white border-red-600',
    idle:   'border-red-300 text-red-700 hover:bg-red-50',
  },
  LATE: {
    get label() { return L('Late', 'متأخر') }, icon: <Clock className="w-3.5 h-3.5" />,
    active: 'bg-amber-500 text-white border-amber-500',
    idle:   'border-amber-300 text-amber-700 hover:bg-amber-50',
  },
  EXCUSED: {
    get label() { return L('Excused', 'بعذر') }, icon: <CheckCircle className="w-3.5 h-3.5" />,
    active: 'bg-blue-600 text-white border-blue-600',
    idle:   'border-blue-300 text-blue-700 hover:bg-blue-50',
  },
}

/* ─── QR Countdown ─────────────────────────────────────────────── */
function QrCountdown({ expiresAt }: { expiresAt: Date }) {
  const [remaining, setRemaining] = useState(0)

  useEffect(() => {
    const calc = () => {
      const diff = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      setRemaining(diff)
    }
    calc()
    const id = setInterval(calc, 1000)
    return () => clearInterval(id)
  }, [expiresAt])

  const mins = Math.floor(remaining / 60)
  const secs = remaining % 60
  const pct  = Math.round((remaining / 1800) * 100)

  return (
    <div className="text-center space-y-2">
      <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold ${remaining > 300 ? 'bg-emerald-100 text-emerald-800' : remaining > 60 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
        <Timer className="w-3.5 h-3.5" />
        {remaining === 0 ? 'Expired' : `${mins}m ${String(secs).padStart(2, '0')}s remaining`}
      </div>
      <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden mx-auto max-w-xs">
        <div
          className={`h-full rounded-full transition-all ${pct > 30 ? 'bg-emerald-500' : 'bg-red-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

/* ─── Main Page ─────────────────────────────────────────────────── */
export default function TeacherAttendancePage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const qc = useQueryClient()
  const [classSectionId, setClassSectionId] = useState('')
  // screens batch 3 (S329): «Take attendance» on the home page opens the group directly
  useEffect(() => { const g = new URLSearchParams(window.location.search).get('classSectionId'); if (g) setClassSectionId(g) }, [])
  const [date,           setDate]           = useState(cairoToday())
  const [activeTab,      setActiveTab]      = useState<'manual' | 'qr'>('manual')
  const [statusMap,      setStatusMap]      = useState<Record<string, AttStatus>>({})
  // S892 (owner 12/12): a short reason beside «excused» (e.g. an internet problem), saved with the attendance
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({})
  // a02 batch 5: online detail + minutes per student (starts from what was saved)
  const dirty = useRef(false), shownFor = useRef('')
  const [presence, setPresence] = useState<Record<string, Presence>>({})
  const [qrCode,         setQrCode]         = useState<string | null>(null)
  const [qrExpiresAt,    setQrExpiresAt]    = useState<Date | null>(null)
  const [cardScannerOpen, setCardScannerOpen] = useState(false)

  /* ── Queries ── */
  const { data: teacherClassesRaw } = useQuery({
    queryKey: ['teacher-portal-classes-attendance'],
    queryFn:  async () => {
      if (session?.user?.role !== 'TEACHER') {
        return fetchApi<TeacherClassRecord[]>('/api/teacher-portal/classes')
      }

      // Attendance must submit a ClassSection ID. The legacy classes endpoint
      // can legitimately return a legacy-only assignment, which is not a
      // valid identifier for the section-scoped roster authorization check.
      const sections = await fetchApi<TeacherSectionRecord[]>('/api/teacher-portal/sections')
      return sections.map((section) => ({
        id: section.id,
        name: section.className,
        section: section.sectionName,
        classSectionId: section.id,
        legacyClassId: null,
        coveringDates: section.coveringDates ?? null,
        scheduleSlots: section.scheduleSlots ?? null,
      }))
    },
    enabled:  !!session?.user,
    staleTime: 5 * 60 * 1000,
  })

  const teacherClasses = Array.isArray(teacherClassesRaw)
    ? teacherClassesRaw
    : (teacherClassesRaw as any)?.data ?? []

  // final test F01 (28/11): the group is chosen by itself — the group covered today, else the one with a session today
  // (the next one first), else the only group. The instructor can still change it.
  useEffect(() => {
    if (classSectionId || !teacherClasses.length) return
    const today = cairoToday()
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay()
    const now = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })
    const valueOf = (c: TeacherClassRecord) => c.classSectionId ?? c.legacyClassId ?? c.id
    const list = teacherClasses as TeacherClassRecord[]
    const covering = list.find((c) => c.coveringDates?.includes(today))
    const todays = list
      .flatMap((c) => (c.scheduleSlots ?? []).filter((sl) => sl.dayOfWeek === dow).map((sl) => ({ c, time: sl.time })))
      .sort((a, b) => (a.time >= now ? 0 : 1) - (b.time >= now ? 0 : 1) || a.time.localeCompare(b.time))
    const pickOne = covering ?? todays[0]?.c ?? (list.length === 1 ? list[0] : null)
    if (pickOne) setClassSectionId(valueOf(pickOne))
  }, [teacherClasses, classSectionId])

  const { data: roster, isLoading, refetch } = useQuery({
    queryKey: ['enrollment-roster-teacher', classSectionId, date],
    queryFn:  () => fetchApi<{ enrollments: RosterRow[]; sessionMode?: string; notice?: AttendanceNoticeData | null; guests?: Guest[] }>(
      `/api/enrollment-attendance/roster?classSectionId=${classSectionId}&date=${date}`
    ),
    enabled: !!classSectionId,
  })

  const todayDow = new Date(`${cairoToday()}T12:00:00Z`).getUTCDay()
  useSheetsAhead('enrollment-roster-teacher', (teacherClasses as TeacherClassRecord[]).filter((c) => c.classSectionId && (c.coveringDates?.includes(cairoToday()) || c.scheduleSlots?.some((x) => x.dayOfWeek === todayDow))).map((c) => c.classSectionId!), (id, day) => `/api/enrollment-attendance/roster?classSectionId=${id}&date=${day}`, (id, day) => [id, day])

  /* Seed status map from roster */
  useEffect(() => {
    if (!roster?.enrollments?.length) { setStatusMap({}); return }
    const next: Record<string, AttStatus> = {}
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

  /* ── Save bulk attendance ── */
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
      classSectionId, date, label: (teacherClasses as TeacherClassRecord[]).filter((c) => (c.classSectionId ?? c.legacyClassId ?? c.id) === classSectionId).map((c) => `${c.name} ${c.section}`.trim())[0] ?? L('the group', 'الجروب'),
      seen: Object.fromEntries((roster?.enrollments ?? []).map((r) => [r.studentEnrollmentId, r.todayStatus ?? null])),
      records: (roster?.enrollments ?? []).map(row => ({
          studentEnrollmentId: row.studentEnrollmentId,
          status: statusMap[row.studentEnrollmentId] ?? 'PRESENT',
          ...(presence[row.studentEnrollmentId] ?? { detail: row.todayDetail ?? null, minutes: row.todayMinutes ?? null }),
          ...((statusMap[row.studentEnrollmentId] ?? 'PRESENT') === 'EXCUSED' ? { remarks: (reasonMap[row.studentEnrollmentId] ?? row.todayRemarks ?? '').trim().slice(0, 200) || undefined } : {}),
        })),
    }),
    onSuccess: (r) => {
      dirty.current = false
      if (r === null) { notify.success(L('No internet: the attendance is kept on this phone and is sent when it is back', 'مفيش نت: الحضور اتحفظ على الموبايل وهيتبعت لما النت يرجع'), { duration: 10_000 }); return }
      const a = Object.values(statusMap).filter((x) => x === 'ABSENT').length, l = Object.values(statusMap).filter((x) => x === 'LATE').length
      const ex = Object.values(statusMap).filter((x) => x === 'EXCUSED').length
      // S60 (12/12): «everyone present» only when nobody is absent, late or excused
      const parts = [a && L(`${a} absent`, `${a} غياب`), l && L(`${l} late`, `${l} تأخير`), ex && L(`${ex} excused`, `${ex} بعذر`)].filter(Boolean).join(L(', ', ' و'))
      notify.success(L('Attendance saved', 'الحضور اتحفظ'), { description: a + l ? L(`${parts} — their families are told.`, `${parts} — أولياء أمورهم هيتبلّغوا.`) : ex ? parts : L('Everyone present.', 'الكل حاضر.') })
      refetch(); qc.invalidateQueries({ queryKey: ['group-lessons', classSectionId] }); qc.invalidateQueries({ queryKey: ['session-report', classSectionId] }) },
    onError:   (e: Error) => notify.error(e.message),
  })

  /* ── Generate QR ── */
  const qrMutation = useMutation({
    mutationFn: () => fetchApi<any>('/api/qr-codes/generate', {
      method: 'POST',
      body: JSON.stringify({ classSectionId }),
    }),
    onSuccess: (data: any) => {
      setQrCode(data.qrCode)
      setQrExpiresAt(new Date(data.expiresAt))
      notify.success(L('QR code generated — valid for 30 minutes', 'الكود اتعمل — شغال 30 دقيقة'))
    },
    onError: (e: Error) => notify.error(e.message),
  })

  /* ── Scan a student ID card attendance credential ── */
  const cardScanMutation = useMutation({
    mutationFn: (studentQrCode: string) => fetchApi<{
      alreadyMarked?: boolean
      studentEnrollmentId: string
      student?: { firstName: string; lastName: string }
      status: AttStatus
    }>('/api/enrollment-attendance/student-card-scan', {
      method: 'POST',
      body: JSON.stringify({ classSectionId, attendanceDate: date, studentQrCode }),
    }),
    onSuccess: (data) => {
      setStatusMap((current) => ({ ...current, [data.studentEnrollmentId]: data.status }))
      void refetch()
      const name = data.student ? `${data.student.firstName} ${data.student.lastName}` : 'Student'
      notify.success(data.alreadyMarked ? `${name} was already marked present` : `${name} marked present`)
    },
    onError: (e: Error) => notify.error(e.message || L('The card was not recorded, try again', 'الكارت مااتسجّلش، جرّب تاني')),
  })

  /* ── Export ── */
  const exportMutation = useMutation({
    mutationFn: async () => {
      if (!classSectionId || !date) {
        throw new Error(L('Please choose the group and the date', 'اختار الجروب والتاريخ'))
      }
      const res = await fetchDirect('/api/enrollment-attendance/teacher-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classSectionId, date }),
      })
      if (!res.ok) {
        // Try to parse error message from response
        let msg = L('Export failed', 'التصدير ماتمّش')
        try {
          const err = await res.json()
          msg = err?.message || msg
        } catch {}
        throw new Error(msg)
      }
      const blob = await res.blob()
      if (blob.size === 0) {
        throw new Error(L('No attendance to export for this group and date', 'مفيش حضور يتصدّر للجروب والتاريخ ده'))
      }
      // Try to trigger download in a user-initiated event
      const url  = window.URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href     = url
      a.download = `attendance_${date}.xlsx`
      document.body.appendChild(a)
      a.click()
      setTimeout(() => {
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
      }, 100)
    },
    onSuccess: () => notify.success(L('Attendance exported', 'ملف الحضور نزل')),
    onError:   (e: Error) => notify.error(e.message || L('Export failed', 'التصدير ماتمّش')),
  })

  if (!['TEACHER', 'SUPER_ADMIN', 'ADMIN'].includes(session?.user?.role ?? '')) {
    return <div className="p-8 text-center text-gray-500">{L('You do not have permission to mark attendance.', 'مش مسموح لك تسجّل الحضور.')}</div>
  }

  // owner 14/11: a group that cannot take attendance today shows WHY, not the students
  const enrollments  = roster?.notice ? [] : (roster?.enrollments ?? [])
  const presentCount = Object.values(statusMap).filter(s => s === 'PRESENT').length
  const absentCount  = Object.values(statusMap).filter(s => s === 'ABSENT').length
  const lateCount    = Object.values(statusMap).filter(s => s === 'LATE').length

  return (
    <div className="space-y-6 max-w-4xl">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-blue-600" />
          {L('Attendance', 'تسجيل الحضور')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {L('Mark attendance by hand, or let students scan a QR code.', 'سجّل الحضور بإيدك، أو خلّي الطلبة يعملوا scan لكود QR.')}
        </p>
      </div>

      {/* S482: my sessions today — one tap opens the sheet */}
      {!classSectionId && <TodaySessions teacher onPick={(id) => { setDate(cairoToday()); setClassSectionId(id) }} />}

      {/* Guide Banner (2026-10-25: short, bilingual) */}
      <details className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
        <summary className="cursor-pointer font-semibold flex items-center gap-1.5"><Info className="w-4 h-4" /> {L('How to mark attendance', 'إزاي تسجّل الحضور')}</summary>
        <ol className="list-decimal ps-4 space-y-0.5 text-xs">
          <li>{L('Choose the group and the date.', 'اختار الجروب والتاريخ.')}</li>
          <li>{L('For each student tap Present / Absent / Late / Excused (an approved excuse is filled in for you).', 'لكل طالب دوس حاضر / غايب / متأخر / بعذر (العذر المقبول بيتعلّم لوحده).')}</li>
          <li>{L('Press Save. Or show the QR code: students who scan it are marked present.', 'دوس «احفظ». أو اعرض كود QR: اللي يعمله scan بيتسجل حاضر.')}</li>
        </ol>
        <p className="mt-2 text-xs">{L('Covering for another instructor? The group appears here on the day you cover it.', 'بتغطي مكان مدرب تاني؟ الجروب بيظهر هنا يوم الحصة اللي بتغطيها.')}</p>
      </details>

      {/* Section + Date selector */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{L('Select Class &amp; Date', 'الجروب والتاريخ')}</CardTitle>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{L('Class Section', 'الجروب')} <span className="text-red-500">*</span></Label>
            <Select value={classSectionId} onValueChange={v => { setClassSectionId(v); setQrCode(null) }}>
              <SelectTrigger><SelectValue placeholder={L('Choose section', 'اختار الجروب')} /></SelectTrigger>
              <SelectContent>
                {teacherClasses.map((item) => {
                  const value = item.classSectionId ?? item.legacyClassId ?? item.id
                  return (
                    <SelectItem key={value} value={value}>
                      {item.name} - {item.section || ''}{item.coveringDates?.length ? ` · ${L('substitute', 'بديل')} ${item.coveringDates.join('، ')}` : ''}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{L('Date', 'التاريخ')}</Label>
            <DateInput
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={date}
              max={cairoToday()}
              onChange={e => setDate(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>


      {classSectionId && (
        <>
          {/* Tab switcher */}
          <div className="flex rounded-lg border overflow-hidden w-fit">
            {(['manual', 'qr'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-5 py-2 text-sm font-medium flex items-center gap-2 transition-colors ${
                  activeTab === tab
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {tab === 'manual' ? <><ClipboardList className="w-4 h-4" /> {L('By hand', 'بالإيد')}</> : <><QrCode className="w-4 h-4" /> {L('QR Code', 'كود QR')}</>}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            onClick={() => setCardScannerOpen(true)}
            disabled={cardScanMutation.isPending}
            className="gap-2"
          >
            <ScanLine className="w-4 h-4" /> {L('Scan student card', 'scan كارنيه الطالب')}
          </Button>

          {/* ── MANUAL TAB ── */}
          {activeTab === 'manual' && (
            <div className="space-y-4">
              {/* Summary bar */}
              {enrollments.length > 0 && (
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: L('Present', 'حاضر'), count: presentCount, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                    { label: L('Absent', 'غايب'),  count: absentCount,  cls: 'bg-red-50 border-red-200 text-red-800' },
                    { label: L('Late', 'متأخر'),    count: lateCount,    cls: 'bg-amber-50 border-amber-200 text-amber-800' },
                  ].map(({ label, count, cls }) => (
                    <div key={label} className={`rounded-lg border p-3 text-center ${cls}`}>
                      <p className="text-2xl font-bold">{count}</p>
                      <p className="text-xs font-medium mt-0.5">{label}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick-mark all buttons */}
              {enrollments.length > 0 && (
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-xs text-gray-500 font-medium">{L('Mark all as:', 'علّم الكل:')}</span>
                  {(['PRESENT', 'ABSENT'] as AttStatus[]).map(st => {
                    const cfg = STATUS_CONFIG[st]
                    return (
                      <button
                        key={st}
                        onClick={() => {
                          const next: Record<string, AttStatus> = {}
                          enrollments.forEach(r => { next[r.studentEnrollmentId] = st })
                          dirty.current = true; setStatusMap(next)
                        }}
                        className={`px-3 py-1 max-md:min-h-10 max-md:px-4 max-md:text-sm rounded-md border text-xs font-medium flex items-center gap-1 transition-colors active:scale-[0.97] ${cfg.idle}`}
                      >
                        {cfg.icon} {cfg.label}
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Roster */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-base">
                    {L('Students', 'الطلبة')}
                    {enrollments.length > 0 && (
                      <span className="ms-2 text-sm font-normal text-gray-500">
                        ({enrollments.length})
                      </span>
                    )}
                  </CardTitle>
                  <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isLoading} className="gap-1">
                    {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    {L('Refresh', 'تحديث')}
                  </Button>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <PageSkeleton variant="list" rows={6} title={false} />
                  ) : roster?.notice ? (
                    <AttendanceNotice notice={roster.notice} groupId={classSectionId} staff={false} />
                  ) : enrollments.length === 0 ? (
                    <p className="text-sm text-amber-700">{L('No active enrollments in this section.', 'مفيش طلبة في الجروب ده.')}</p>
                  ) : (
                    <div className="space-y-2">
                      <MakeupGuests guests={roster?.guests} onDone={() => refetch()} />
                      {enrollments.map(row => {
                        const current = statusMap[row.studentEnrollmentId] ?? 'PRESENT'
                        return (
                          <div
                            key={row.studentEnrollmentId}
                            className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              {/* S31 (owner, ease item «attendance by a tap»): a tap on the name moves present → absent → late → excused */}
                              <button type="button" data-testid="att-tap" className="flex min-h-9 items-center gap-2 text-start font-medium text-sm active:scale-[0.98] transition-transform"
                                title={L('Tap to change: present → absent → late → excused', 'دوس على الاسم يتغيّر: حاضر ← غايب ← متأخر ← بعذر')}
                                onClick={() => setStatusMap((m) => { dirty.current = true; const order = Object.keys(STATUS_CONFIG) as AttStatus[]; const now = m[row.studentEnrollmentId] ?? 'PRESENT'; return { ...m, [row.studentEnrollmentId]: order[(order.indexOf(now) + 1) % order.length] } })}>
                                <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${current === 'PRESENT' ? 'bg-emerald-500' : current === 'ABSENT' ? 'bg-rose-500' : current === 'LATE' ? 'bg-amber-500' : 'bg-indigo-500'}`} aria-hidden />
                                {row.student.firstName} {row.student.lastName}
                              </button>
                              {row.student.registrationNumber && <p className="text-xs text-gray-500" dir="ltr">{row.student.registrationNumber}</p>}
                              <PackageMark v={row.package} />{row.attendsAs === 'ONLINE' && <p className="mt-1 text-xs font-semibold text-indigo-700">💻 {L('Attends this session online', 'بيحضر الحصة دي أونلاين')}</p>}
                              {row.recordedWatchPercent != null && <p className="mt-1 text-xs font-semibold text-violet-700">🎬 {L(`Watched ${row.recordedWatchPercent}% of the recorded session`, `اتفرج على ${row.recordedWatchPercent}% من الحصة المسجلة`)}</p>}
                              <PresenceInputs mode={row.attendsAs ?? roster?.sessionMode} present={current === 'PRESENT' || current === 'LATE'}
                                value={presence[row.studentEnrollmentId] ?? { detail: row.todayDetail ?? null, minutes: row.todayMinutes ?? null }}
                                onChange={(v) => { dirty.current = true; setPresence({ ...presence, [row.studentEnrollmentId]: v }) }} />
                      {row.hasMedical && <MedicalMark studentId={row.student.id} />}
                      <StarButtons groupId={classSectionId} day={date} studentId={row.student.id} />
                      {row.onlineJoinedAt && <p className="mt-1 text-xs text-emerald-700">🟢 {L('Joined online', 'دخل أونلاين')} {new Date(row.onlineJoinedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>}
                              {row.excuse && (
                                <p className={`mt-1 text-xs ${row.excuse.status === 'APPROVED' ? 'text-indigo-700' : 'text-amber-700'}`}>
                                  {row.excuse.status === 'APPROVED' ? L('Excused', 'بعذر') : L('Excuse waiting for approval', 'عذر مستني الموافقة')}: {row.excuse.reason}{row.excuse.kind === 'TECHNICAL' ? ` · ${L('technical problem', 'مشكلة تقنية')}` : ''}
                                </p>
                              )}
                            </div>
                            {/* F01 (28/11): four big buttons, each with its word (thumb-sized); the row keeps its height */}
                            <div className="grid grid-cols-4 gap-1.5 sm:flex">
                              {(Object.keys(STATUS_CONFIG) as AttStatus[]).map(st => {
                                const cfg = STATUS_CONFIG[st]
                                const isActive = current === st
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    aria-pressed={isActive}
                                    onClick={() => { dirty.current = true; setStatusMap(m => ({ ...m, [row.studentEnrollmentId]: st })) }}
                                    className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors duration-150 sm:min-h-0 sm:flex-row sm:gap-1 sm:px-2.5 sm:py-1 ${isActive ? cfg.active : cfg.idle}`}
                                    title={cfg.label}
                                  >
                                    {cfg.icon}
                                    <span>{cfg.label}</span>
                                  </button>
                                )
                              })}
                            </div>
                            {current === 'EXCUSED' && (
                              <input className="h-10 w-full rounded-lg border border-indigo-200 px-2 text-sm sm:w-56" maxLength={200}
                                aria-label={L('Reason (optional)', 'السبب (اختياري)')} placeholder={L('Reason (optional), e.g. internet problem', 'السبب (اختياري)، مثلاً مشكلة في النت')}
                                value={reasonMap[row.studentEnrollmentId] ?? row.todayRemarks ?? ''}
                                onChange={(e) => { dirty.current = true; setReasonMap((m) => ({ ...m, [row.studentEnrollmentId]: e.target.value })) }} />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Action row */}
              {enrollments.length > 0 && (
                <div className="sticky bottom-20 z-20 flex flex-wrap gap-2 rounded-xl border bg-white/95 p-2 shadow-lg backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
                  <Button
                    onClick={() => void saveChecked()}
                    disabled={saveMutation.isPending}
                    className="min-h-11 flex-1 gap-2 bg-blue-600 hover:bg-blue-700 sm:flex-none"
                  >
                    {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    {L('Save attendance', 'احفظ الحضور')} <span className="text-xs font-normal opacity-90">({L(`${presentCount} present`, `${presentCount} حاضر`)})</span>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => exportMutation.mutate()}
                    disabled={exportMutation.isPending}
                    className="gap-2"
                  >
                    {exportMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    {L('Export Excel', 'صدّر Excel')}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* ── QR TAB ── */}
          {activeTab === 'qr' && (
            <div className="space-y-4">
              <Card className="border-indigo-200 bg-indigo-50">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-indigo-600" />
                    QR Code Attendance
                  </CardTitle>
                  <CardDescription>
                    Generate a QR code and display it on the board. Students scan it to mark themselves present.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  {!qrCode ? (
                    <div className="text-center space-y-4">
                      <div className="w-48 h-48 bg-white border-2 border-dashed border-indigo-300 rounded-xl mx-auto flex items-center justify-center">
                        <QrCode className="w-16 h-16 text-indigo-200" />
                      </div>
                      <p className="text-sm text-indigo-700">{L('No QR code generated yet.', 'لسه ماعملتش كود QR.')}</p>
                      <Button
                        onClick={() => qrMutation.mutate()}
                        disabled={qrMutation.isPending}
                        className="gap-2 bg-indigo-600 hover:bg-indigo-700"
                      >
                        {qrMutation.isPending
                          ? <Loader2 className="w-4 h-4 animate-spin" />
                          : <QrCode className="w-4 h-4" />
                        }
                        Generate QR Code
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex justify-center">
                        <img
                          src={qrCode}
                          alt={L('Attendance QR Code', 'كود QR للحضور')}
                          className="border-4 border-indigo-600 p-3 bg-white rounded-xl shadow-lg w-56 h-56 object-contain"
                        />
                      </div>
                      {qrExpiresAt && <QrCountdown expiresAt={qrExpiresAt} />}
                      <div className="rounded-lg bg-white border border-indigo-200 p-3 text-sm text-indigo-800 space-y-1">
                        <p className="font-semibold">{L('📋 Instructions for students:', '📋 للطلبة:')}</p>
                        <ol className="list-decimal pl-4 text-xs space-y-0.5">
                          <li>{L('Open the TechNova student app or portal.', 'افتح بوابة الطالب.')}</li>
                          <li>Tap <strong>{L('Scan QR', L('Scan QR', 'Scan QR'))}</strong> {L('on the attendance screen.', 'في شاشة الحضور.')}</li>
                          <li>{L('Point your camera at this QR code.', 'وجّه الكاميرا للكود.')}</li>
                          <li>{L('Your attendance will be marked automatically.', 'حضورك هيتسجل لوحده.')}</li>
                        </ol>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={() => { setQrCode(null); setQrExpiresAt(null) }}
                        >
                          Generate New Code
                        </Button>
                        <Button
                          variant="outline"
                          className="flex-1 gap-2"
                          onClick={() => refetch()}
                        >
                          <RefreshCw className="w-4 h-4" /> Refresh Roster
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Who has scanned */}
              {enrollments.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{L('Scanned / Marked Status', 'مين اتسجل')}</CardTitle>
                    <CardDescription>{L('Students who scanned the QR are marked Present automatically. Mark the rest manually.', 'اللي عمل scan اتسجل حاضر لوحده. علّم الباقي بإيدك.')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {enrollments.map(row => {
                        const st = statusMap[row.studentEnrollmentId] ?? row.todayStatus
                        const cfg = st ? STATUS_CONFIG[st as AttStatus] : null
                        return (
                          <div key={row.studentEnrollmentId} className="flex items-center justify-between p-2.5 rounded-lg border hover:bg-gray-50">
                            <div>
                              <p className="text-sm font-medium">{row.student.firstName} {row.student.lastName}</p>
                              <p className="text-xs text-gray-500">{L('No.', 'رقم')} {row.rollNumber}</p>
                            </div>
                            {cfg ? (
                              <span className={`text-xs px-2.5 py-1 rounded-full font-semibold border flex items-center gap-1 ${STATUS_CONFIG[st as AttStatus].active}`}>
                                {cfg.icon} {cfg.label}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400 italic">{L('Not marked', 'لسه')}</span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-4 flex gap-2">
                      <Button
                        onClick={() => void saveChecked()}
                        disabled={saveMutation.isPending}
                        className="gap-2 bg-blue-600 hover:bg-blue-700"
                      >
                        {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                        Save All Attendance
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {/* F01 (28/11): the lesson, report and online-link panels come AFTER the student list — they load a moment later
          and used to push the list down under the instructor's finger (the next tap landed on another student) */}
      {classSectionId && <OnlineLinkField groupId={classSectionId} date={date} />}
      {classSectionId && <EndSessionButton groupId={classSectionId} />}
      {classSectionId && <GroupLessonsPanel groupId={classSectionId} />}
      {classSectionId && <SessionMarksPanel groupId={classSectionId} date={date} />}
      {classSectionId && <SessionReportPanel groupId={classSectionId} date={date} />}
      {classSectionId && <SessionAlbumPanel groupId={classSectionId} date={date} />}
      {classSectionId && <ReportIncidentLink groupId={classSectionId} />}

      <QRScannerModal
        open={cardScannerOpen}
        onClose={() => setCardScannerOpen(false)}
        onDetected={(code) => {
          if (!cardScanMutation.isPending) cardScanMutation.mutate(code)
        }}
      />
    </div>
  )
}
