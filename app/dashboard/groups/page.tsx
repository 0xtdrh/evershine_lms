'use client'

import { saveAskingClash } from '@/lib/clash-client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { pageRole } from '@/components/layout/PageSeed'
import { FilterBar } from '@/components/ui/filter-bar'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers, useScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { StatusPill } from '@/components/ui/status-pill'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import { GroupWatchPanel } from '@/components/videos/GroupWatchPanel'
import { GroupBookingLink } from '@/components/groups/GroupBookingLink'
import { GroupAwaitingPanel } from '@/components/groups/GroupAwaitingPanel'
import { GroupStartPanel } from '@/components/groups/GroupStartPanel'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useMemo, useRef, useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, ApiError } from '@/lib/api-client'
import { seenHeaders } from '@/lib/http/stale-edit'
import { CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { notify } from '@/lib/notify'
import { Loader2, Users, MapPin, GraduationCap, Calendar, Clock, Plus, Pencil, Trash2, CheckCircle2, X, Wallet, ArrowRightLeft, MoreHorizontal, AlertTriangle } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { nextSlotDate } from '@/lib/groups/start-rules'
import { cairoToday } from '@/lib/dates/cairo'
import type { GroupApplies } from '@/lib/groups/applies'
import { TransferStudentDialog } from '@/components/groups/TransferStudentDialog'
import { GroupCapacityPanel, type Seats, type WaitingRow } from '@/components/groups/GroupCapacityPanel'
import { GroupPackagePanel } from '@/components/family-packages/GroupPackagePanel'
import { GroupPricePanel } from '@/components/groups/GroupPricePanel'
import { GroupLossPanel } from '@/components/groups/GroupLossPanel'
import { WeekFilesPanel } from '@/components/guide-access/WeekFilesPanel'
import { GroupRulesPanel } from '@/components/rules/GroupRulesPanel'
import { GroupCurriculumPicker } from '@/components/groups/GroupCurriculumPicker'
import { GroupSessionModePanel } from '@/components/groups/GroupSessionModePanel'
import { ExtraSessionsPanel, type ExtraSessionRow } from '@/components/groups/ExtraSessionsPanel'
import { GroupMonthsPanel } from '@/components/groups/GroupMonthsPanel'
import { FullGroupDialog } from '@/components/groups/FullGroupDialog'
import { statusName } from '@/lib/i18n/status'
import { L, useI18n, dayName } from '@/lib/i18n/client'
import { time12 } from '@/lib/groups/slot-text'
import { DateInput } from '@/components/ui/date-input'
import { campusLabel } from '@/lib/places/label'
import { NO_TRACK, useOffered } from '@/hooks/use-offered-catalog'
import { MODE_ICON, useTemplates } from '@/components/delivery/TemplatesManager'
import { applyTemplate } from '@/lib/delivery/templates'
import { MODE_LABEL, type Mode } from '@/lib/delivery/modes'

interface Campus { id: string; name: string }
interface AcademicYear { id: string; name: string; isActive: boolean }
interface Track { id: string; name: string }
interface Course { id: string; name: string; code: string; track: { id: string; name: string } | null }
interface Level { id: string; subjectId: string; name: string; order: number }

interface GroupSummary {
  id: string
  label: string
  campus: { id: string; name: string }
  course: { id: string; name: string } | null
  track: { id: string; name: string } | null
  level: { id: string; name: string; numberOfMonths: number; numberOfSessions: number } | null
  /** Estimated from recorded sessions + weekly schedule (lib/groups/end-estimates.ts). */
  ends?: { cycleEnd: string | null; levelEnd: string | null; sessionsDoneInCycle: number; sessionsPerCycle: number; cycleNumber: number; cyclesInLevel: number; basis: string }
  teacher: { id: string; name: string } | null
  studentCount: number
  startDate: string | null
  expectedEndDate: string | null
  scheduleSlots: { dayOfWeek: number; time: string; mode?: Mode; roomId?: string }[] | null
  status: 'ACTIVE' | 'COMPLETED'
  displayStatus: 'ACTIVE' | 'COMPLETED' | 'UPCOMING'
}

/** S2507: finishing a group does not move its children, so the question says how many are still in it. */
const finishQuestion = (left: number) => (left
  ? L(`${left} student(s) are still active in this group. They will have no sessions and no new invoice until you move them. Mark it completed anyway?`, `لسه ${arCount(left, AR_NOUN.student)} في الجروب ده. مش هيبقى ليهم حصص ولا فاتورة جديدة لحد ما تنقلهم لجروب تاني. تعتبره خلص برضه؟`)
  : L('Mark this group completed?', 'تعتبر الجروب ده خلص؟'))

interface GroupDetail extends Omit<GroupSummary, 'campus' | 'level'> {
  className: string
  sectionName: string
  campusId: string
  batchId: string
  shiftId: string
  currentCycleNumber: number
  requireFullPaymentToStart: boolean
  partialPaymentCounts: boolean
  installmentsAllowed: boolean
  startForced?: boolean
  updatedAt?: string
  startConfirmedAt?: string | null
  campus: { id: string; name: string }
  batch: { id: string; name: string }
  shift: { id: string; name: string }
  level: (GroupSummary['level'] & { pricingType: 'MONTHLY' | 'FULL_LEVEL'; monthlyPrice: number | null; fullLevelPrice: number | null }) | null
  enrollments: {
    id: string
    rollNumber: string
    status: 'ACTIVE' | 'WITHDRAWN' | string
    withdrawalReason: string | null
    student: {
      id: string; firstName: string; lastName: string; fullNameEn: string | null; registrationNumber: string
      campus: { id: string; name: string }
    }
  }[]
  // Phase A
  maxStudents: number | null
  // Partners part 1
  priceOverride: number | string | null
  familyPackageId?: string | null
  effectivePrice: number | null
  unnamedHeadcount: number | null
  seats: Seats
  waiting: WaitingRow[]
  renewals: { studentId: string; status: 'PENDING' | 'YES' | 'NO'; reason: string | null }[]
  feeBlocked?: string[]
  extraSessions: ExtraSessionRow[]
  /** owner 21/11: which parts of the window fit this group (null when it could not be worked out → show all) */
  applies?: GroupApplies | null
}

interface TeacherOption { id: string; firstName: string; lastName: string; isQualified?: boolean }

interface StudentSearchResult {
  id: string
  firstName: string
  lastName: string
  registrationNumber: string
}


function formatDate(d: string | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
}

function toDateInputValue(d: string | null): string {
  if (!d) return ''
  return new Date(d).toISOString().slice(0, 10)
}


function statusBadge(status: GroupSummary['displayStatus']) {
  // S321: one colour per meaning — ended grey, coming blue, running green
  if (status === 'COMPLETED') return <StatusPill tone="off">{L('Completed', 'خلص')}</StatusPill>
  if (status === 'UPCOMING') return <StatusPill tone="new">{L('Upcoming', 'جاي')}</StatusPill>
  return <StatusPill tone="good">{L('Active', 'شغال')}</StatusPill>
}

function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.hasFieldErrors) return err.fieldErrors[0].message
    return err.message
  }
  return err instanceof Error ? err.message : fallback
}

/** why a family does not continue (renewal answer), in the screen's language */
const whyNot = (k: string) => ({ PRICE: L('price', 'السعر'), TIME: L('time', 'المعاد'), LEVEL: L('level', 'المستوى'), TRAVEL: L('travel', 'سفر'), OTHER: L('another reason', 'سبب تاني') } as Record<string, string>)[k] ?? k

export default function GroupsPage() {
  const { locale } = useI18n() // re-render on a language switch
  const queryClient = useQueryClient()
  const router = useRouter()
  const { data: session } = useSession()
  const { data: myPerms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role ?? pageRole()], // S331: sent with the page
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!(session?.user?.role ?? pageRole()),
  })
  const canMoveStudents = !!myPerms?.permissions?.group_transfers?.includes('create')
  const canEditGroups = !!myPerms?.permissions?.class_sections?.includes('update')
  // S1719 (owner 21/12): «the group will lose» — people who see the profitability page (a branch manager sees counts only)
  const seesProfit = !!myPerms?.permissions?.business_growth?.includes('read')
  // owner 15/12: the secretary may add a student to a group (group_students) without editing the group itself
  const canAddStudents = canEditGroups || !!myPerms?.permissions?.group_students?.includes('create')
  const canEditPrice = !!myPerms?.permissions?.fees?.includes('update')
  const canRecordSessions = !!myPerms?.permissions?.attendance?.includes('create')
  // buttons follow the same permissions as their APIs (hidden when the API would refuse)
  const perm = (r: string, a: string) => !!myPerms?.permissions?.[r]?.includes(a)
  const canCreateGroups = perm('class_sections', 'create')
  const canDeleteGroups = perm('class_sections', 'delete')
  const canSetInstructor = perm('subject_offerings', 'update')
  const canRemoveStudents = perm('students', 'delete')
  const canSetPay = perm('fees', 'update') && perm('salaries', 'update')
  const canAddPayAdjust = perm('fees', 'create') && perm('salaries', 'create')
  const canMakeInvoices = perm('fees', 'create')
  const [moving, setMoving] = useState<{ studentId: string; name: string } | null>(null)
  const role = session?.user?.role as string | undefined
  const myCampusId = session?.user?.campusId as string | undefined
  const isCampusLocked = role !== 'SUPER_ADMIN'

  const { data: groups = [], isLoading, isError: groupsFailed, refetch: refetchGroups } = useQuery<GroupSummary[]>({
    queryKey: ['groups'],
    queryFn: () => fetchApi('/api/groups'),
  })

  // S110: every filter lives in the link (status, search, branch, track, course, instructor, day, quick ones)
  const [gf, setGf, resetGf] = useUrlFilters({ status: 'ACTIVE', q: '', campus: '', track: '', course: '', teacher: '', day: '', quick: '' })
  const filter = (['ACTIVE', 'UPCOMING', 'COMPLETED'].includes(gf.status) ? gf.status : 'ACTIVE') as 'ACTIVE' | 'UPCOMING' | 'COMPLETED'
  const setFilter = (status: 'ACTIVE' | 'UPCOMING' | 'COMPLETED') => setGf({ status })
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  // Opened from another page (e.g. the Groups schedule): /dashboard/groups?group=<id>
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const g = sp.get('group')
    if (g) setSelectedGroupId(g)
    // Partners part 1-B2: "Add group" from a place / partner page → open the form with that place chosen
    if (sp.get('create') === '1') {
      const campusId = sp.get('campusId')
      if (campusId) setCreateForm((f) => ({ ...f, campusId }))
      setCreateOpen(true)
    }
  }, [])

  const numbersQ = useScreenNumbers('groups', gf.campus || undefined)
  const numberIds = (key: string) => new Set(numbersQ.data?.find((n) => n.key === key)?.ids ?? [])
  const matchesExtra = useCallback((g: GroupSummary) => {
    const q = gf.q.trim().toLowerCase()
    if (q && ![g.label, g.course?.name, g.level?.name, g.teacher?.name, g.campus.name].some((x) => x?.toLowerCase().includes(q))) return false
    if (gf.campus && g.campus.id !== gf.campus) return false
    if (gf.track && g.track?.id !== gf.track) return false
    if (gf.course && g.course?.id !== gf.course) return false
    if (gf.teacher && (gf.teacher === 'none' ? !!g.teacher : g.teacher?.id !== gf.teacher)) return false
    if (gf.day && !(g.scheduleSlots ?? []).some((sl) => String(sl.dayOfWeek) === gf.day)) return false
    if (gf.quick === 'today' && !(g.scheduleSlots ?? []).some((sl) => sl.dayOfWeek === new Date(`${cairoToday()}T12:00:00Z`).getUTCDay())) return false
    if (gf.quick === 'noTeacher' && g.teacher) return false
    if (gf.quick === 'empty' && g.studentCount > 0) return false
    // screens batch 1: the «below the minimum» / «full» numbers filter by the ids the server found
    if (gf.quick === 'belowMin' && !numberIds('BELOW_MIN').has(g.id)) return false
    if (gf.quick === 'full' && !numberIds('FULL').has(g.id)) return false
    return true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gf, numbersQ.data])
  const filtered = useMemo(() => groups.filter((g) => g.displayStatus === filter && matchesExtra(g)), [groups, filter, matchesExtra])
  const uniq = <T extends { id: string; name: string }>(xs: (T | null | undefined)[]) => [...new Map(xs.filter((x): x is T => !!x).map((x) => [x.id, x])).values()].sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ value: x.id, label: x.name }))
  const counts = useMemo(() => ({
    ACTIVE: groups.filter((g) => g.displayStatus === 'ACTIVE' && matchesExtra(g)).length,
    UPCOMING: groups.filter((g) => g.displayStatus === 'UPCOMING' && matchesExtra(g)).length,
    COMPLETED: groups.filter((g) => g.displayStatus === 'COMPLETED' && matchesExtra(g)).length,
  }), [groups, matchesExtra])

  const { data: detail, isLoading: isDetailLoading, error: detailError } = useQuery<GroupDetail>({
    queryKey: ['group-detail', selectedGroupId],
    queryFn: () => fetchApi(`/api/groups/${selectedGroupId}`),
    enabled: !!selectedGroupId,
  })
  // owner 21/11: the window opens on Students; parts that do not fit this group are hidden (detail.applies)
  const [detailTab, setDetailTab] = useState('students')
  useEffect(() => { setDetailTab('students') }, [selectedGroupId])
  const applies = detail?.applies ?? null
  const nextSession = useMemo(() => {
    if (!detail || detail.status !== 'ACTIVE' || !detail.scheduleSlots?.length) return null
    const today = cairoToday(), start = detail.startDate?.slice(0, 10)
    // S2574: a group that starts tomorrow has no «next session» today
    const ymd = nextSlotDate(detail.scheduleSlots, start && start > today ? start : today)
    if (!ymd) return null
    const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay()
    const time = detail.scheduleSlots.filter((s) => s.dayOfWeek === dow).map((s) => s.time).sort()[0]
    return `${dayName(dow)} ${formatDate(`${ymd}T12:00:00Z`)}${time ? ` ${time12(time, locale === 'ar')}` : ''}` // S1034: «4:00 م» like the group rules
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, detail?.status, detail?.scheduleSlots, detail?.startDate, locale])

  // ── Reference data used by the create/edit forms ─────────────────────
  const { data: campuses = [] } = useQuery<Campus[]>({ queryKey: ['campuses'], queryFn: () => fetchApi('/api/campuses') })
  const { data: courses = [] } = useQuery<Course[]>({ queryKey: ['academic-subjects-for-config'], queryFn: () => fetchApi('/api/academic-subjects') })
  const { data: academicYears = [] } = useQuery<AcademicYear[]>({ queryKey: ['academic-years'], queryFn: () => fetchApi('/api/academic-years') })
  const activeYear = academicYears.find((y) => y.isActive)

  // ── Instructor assignment ────────────────────────────────────────────
  const { data: teacherOptionsRaw = [] } = useQuery<TeacherOption[]>({
    queryKey: ['teachers-for-group', detail?.campusId, selectedGroupId],
    queryFn: async () => {
      const res = await fetchApi<{ teachers: TeacherOption[] }>(
        `/api/teachers/for-selection?mode=all&campusId=${detail?.campusId}&classSectionId=${selectedGroupId}`
      )
      return res.teachers
    },
    enabled: !!detail?.campusId && perm('teachers', 'read'),
  })
  // Guarantee the currently-assigned instructor always appears as a
  // selectable option, even if for-selection's own filtering (campus,
  // active status, etc.) would otherwise leave them out — without this, a
  // real save can look like it "didn't work" because the Select has nothing
  // to render for the saved value.
  const teacherOptions = useMemo(() => {
    if (detail?.teacher && !teacherOptionsRaw.some((t) => t.id === detail.teacher!.id)) {
      const [firstName, ...rest] = detail.teacher.name.split(' ')
      return [...teacherOptionsRaw, { id: detail.teacher.id, firstName, lastName: rest.join(' ') }]
    }
    return teacherOptionsRaw
  }, [teacherOptionsRaw, detail?.teacher])

  const assignInstructorMutation = useMutation({
    mutationFn: (v: string | null | { teacherId: string; force: true }) =>
      fetchApi(`/api/groups/${selectedGroupId}/instructor`, { method: 'POST', body: JSON.stringify(v && typeof v === 'object' ? v : { teacherId: v }) }),
    onSuccess: async () => {
      await queryClient.refetchQueries({ queryKey: ['group-detail', selectedGroupId] })
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      notify.success(L('Instructor updated', 'المدرب اتحدّث'))
    },
    onError: async (err: unknown, v) => {
      // a02 batch 4: outside his hours / a clash / two branches — only a Super Admin may go ahead (logged)
      if (err instanceof ApiError && err.code === 'TEACHER_PROBLEM' && session?.user?.role === 'SUPER_ADMIN' && typeof v === 'string' && (await ask(`${err.message}

${L('Assign anyway? (Super Admin, it is logged)', 'تعيّنه برضه؟ (Super Admin، وبيتسجّل)')}`))) {
        assignInstructorMutation.mutate({ teacherId: v, force: true })
        return
      }
      notify.error(apiErrorMessage(err, L('Failed to assign instructor', 'المدرب ماتحددش')))
    },
  })

  // ── Create group ──────────────────────────────────────────────────────
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    campusId: '', batchId: '', shiftId: '', className: '', sectionName: '',
    trackId: '', courseId: '', levelId: '', startDate: '',
    requireFullPaymentToStart: false, partialPaymentCounts: false, installmentsAllowed: false, maxStudents: '',
  })

  // a02: only what is offered in the chosen place; NO_TRACK = standalone courses (no track)
  const offered = useOffered(createForm.campusId)
  const coursesForCreate = useMemo(
    () => offered.courses.filter((c) => (createForm.trackId === NO_TRACK ? !c.track : c.track?.id === createForm.trackId)),
    [offered.courses, createForm.trackId]
  )
  const { data: levelsForCreate = [] } = useQuery<Level[]>({
    queryKey: ['levels', createForm.courseId, createForm.campusId],
    queryFn: () => fetchApi(`/api/levels?subjectId=${createForm.courseId}${createForm.campusId ? `&campusId=${createForm.campusId}` : ''}`),
    enabled: !!createForm.courseId,
  })

  const resetCreateForm = () => setCreateForm({ campusId: isCampusLocked ? (myCampusId ?? '') : '', batchId: '', shiftId: '', className: '', sectionName: '', trackId: '', courseId: '', levelId: '', startDate: '', requireFullPaymentToStart: false, partialPaymentCounts: false, installmentsAllowed: false, maxStudents: '' })

  // The person's own branch is chosen first. S2575: a place that came with the link («Add group» on a partner's page) is kept —
  // it was replaced by the admin's own branch, so the partner's group was created in the branch without a word
  useEffect(() => {
    if (isCampusLocked && myCampusId) setCreateForm((f) => (f.campusId ? f : { ...f, campusId: myCampusId }))
  }, [isCampusLocked, myCampusId])

  const createGroupMutation = useMutation({
    mutationFn: () =>
      fetchApi('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          campusId: createForm.campusId,
          className: createForm.className,
          sectionName: createForm.sectionName,
          levelId: createForm.levelId || null,
          startDate: createForm.startDate ? new Date(createForm.startDate).toISOString() : null,
          requireFullPaymentToStart: createForm.requireFullPaymentToStart,
          partialPaymentCounts: createForm.partialPaymentCounts,
          installmentsAllowed: createForm.installmentsAllowed,
          maxStudents: createForm.maxStudents ? Number(createForm.maxStudents) : null,
        }),
      }),
    onSuccess: (created: unknown) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      notify.success(L('Group created — add the instructor and the schedule', 'الجروب اتعمل — ضيف المدرب والمواعيد'))
      setCreateOpen(false)
      resetCreateForm()
      // final test G (15/11): the new group opens at once (instructor, schedule, students) instead of closing the form
      const id = (created as { id?: string } | null)?.id
      if (id) setSelectedGroupId(id)
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Could not create the group', 'الجروب ماتعملش'))),
  })

  // ── Edit group ────────────────────────────────────────────────────────
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({
    className: '', sectionName: '', trackId: '', courseId: '', levelId: '',
    startDate: '', expectedEndDate: '', requireFullPaymentToStart: false, partialPaymentCounts: false, installmentsAllowed: false,
  })
  const [scheduleSlots, setScheduleSlots] = useState<{ dayOfWeek: number; time: string; mode?: Mode; roomId?: string }[]>([])
  const [slotTemplateId, setSlotTemplateId] = useState<string | null>(null)
  // a02: the ways the chosen level allows, and its default template
  const { data: levelDelivery } = useQuery({
    queryKey: ['delivery', 'LEVEL', editForm.levelId],
    queryFn: () => fetchApi<{ effective: { modes: Mode[] }; templateId: string | null; inheritedTemplateId: string | null }>(`/api/delivery/catalog?kind=LEVEL&id=${editForm.levelId}`),
    enabled: !!editForm.levelId,
  })
  const { data: deliveryTemplates = [] } = useTemplates()
  const allowedModes: Mode[] = levelDelivery?.effective.modes ?? ['BRANCH', 'ONLINE', 'RECORDED']
  // a02 batch 3: the rooms of the group's place (named rooms only)
  const { data: placeRooms } = useQuery({
    queryKey: ['place-rooms', detail?.campusId],
    queryFn: () => fetchApi<{ campus: { roomMode: string }; rooms: { id: string; name: string; capacity: number; isActive: boolean }[] }>(`/api/places/${detail?.campusId}/rooms`),
    enabled: editOpen && !!detail?.campusId,
  })
  const roomsHere = placeRooms?.campus.roomMode === 'FIXED' ? placeRooms.rooms.filter((r) => r.isActive) : []

  const openedAt = useRef<string | undefined>(undefined)
  const openEdit = () => {
    if (!detail) return
    openedAt.current = detail.updatedAt
    const course = courses.find((c) => c.id === detail.course?.id)
    setEditForm({
      className: detail.className,
      sectionName: detail.sectionName,
      trackId: course ? course.track?.id ?? NO_TRACK : '',
      courseId: detail.course?.id ?? '',
      levelId: detail.level?.id ?? '',
      startDate: toDateInputValue(detail.startDate),
      expectedEndDate: toDateInputValue(detail.expectedEndDate),
      requireFullPaymentToStart: detail.requireFullPaymentToStart,
      partialPaymentCounts: detail.partialPaymentCounts,
      installmentsAllowed: detail.installmentsAllowed,
    })
    setScheduleSlots(detail.scheduleSlots ?? [])
    setSlotTemplateId(null)
    setEditOpen(true)
  }

  const offeredEdit = useOffered(editOpen ? detail?.campusId ?? '' : '')
  const coursesForEdit = useMemo(() => offeredEdit.courses.filter((c) => (editForm.trackId === NO_TRACK ? !c.track : c.track?.id === editForm.trackId)), [offeredEdit.courses, editForm.trackId])
  const { data: levelsForEdit = [] } = useQuery<Level[]>({
    queryKey: ['levels', editForm.courseId, detail?.campusId],
    queryFn: () => fetchApi(`/api/levels?subjectId=${editForm.courseId}${detail?.campusId ? `&campusId=${detail.campusId}` : ''}`),
    enabled: !!editForm.courseId && editOpen,
  })

  const updateGroupMutation = useMutation({
    mutationFn: (force?: { rooms?: boolean; kids?: boolean }) =>
      fetchApi(`/api/groups/${selectedGroupId}`, {
        method: 'PATCH',
        headers: seenHeaders(openedAt.current), // refused if somebody changed the group since the form was opened
        body: JSON.stringify({
          className: editForm.className,
          sectionName: editForm.sectionName,
          levelId: editForm.levelId || null,
          startDate: editForm.startDate ? new Date(editForm.startDate).toISOString() : null,
          scheduleSlots: scheduleSlots.length > 0 ? scheduleSlots : null,
          ...(slotTemplateId !== null && { deliveryTemplateId: slotTemplateId || null }),
          requireFullPaymentToStart: editForm.requireFullPaymentToStart,
          partialPaymentCounts: editForm.partialPaymentCounts,
          installmentsAllowed: editForm.installmentsAllowed,
          ...(force?.rooms && { forceRooms: true }), ...(force?.kids && { goAhead: true }),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      queryClient.invalidateQueries({ queryKey: ['group-detail', selectedGroupId] })
      notify.success(L('Group updated', 'الجروب اتحدّث'))
      setEditOpen(false)
    },
    onError: async (err: unknown, force) => {
      // S2672: some of its children have another group then
      if (err instanceof ApiError && err.code === 'CLASH_ASK' && !force?.kids) {
        if (await ask(`${err.message}\n\n${L('Go on anyway?', 'تكمّل برضه؟')}`)) updateGroupMutation.mutate({ ...force, kids: true })
        return
      }
      // a02 batch 3: a room problem — only a Super Admin may go ahead anyway (it is logged)
      if (err instanceof ApiError && (err.code === 'ROOM_PROBLEM' || err.code === 'TEACHER_PROBLEM') && session?.user?.role === 'SUPER_ADMIN' && (await ask(`${err.message}

${L('Save anyway? (Super Admin, it is logged)', 'تحفظ برضه؟ (Super Admin، وبيتسجّل)')}`))) {
        updateGroupMutation.mutate({ ...force, rooms: true })
        return
      }
      notify.error(apiErrorMessage(err, L('Failed to update group', 'الجروب ماتحفظش')))
    },
  })

  const toggleStatusMutation = useMutation({
    mutationFn: (status: 'ACTIVE' | 'COMPLETED') =>
      fetchApi(`/api/groups/${selectedGroupId}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      queryClient.invalidateQueries({ queryKey: ['group-detail', selectedGroupId] })
      notify.success(L('Status updated', 'الحالة اتحدّثت'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to update status', 'الحالة ماتغيّرتش'))),
  })

  // ── Automatic progress sync (replaces the old manual button) ─────────
  // Runs once whenever a group is opened. Safe to call repeatedly.
  const [isLastSessionOfCycle, setIsLastSessionOfCycle] = useState(false)
  const syncProgressMutation = useMutation({
    meta: { quiet: true },
    mutationFn: () => fetchApi(`/api/groups/${selectedGroupId}/sync-progress`, { method: 'POST' }),
    onSuccess: (res: { flaggedForNonPayment: string[]; isLastSessionOfCycle: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      queryClient.invalidateQueries({ queryKey: ['group-detail', selectedGroupId] })
      setIsLastSessionOfCycle(res.isLastSessionOfCycle)
      if (res.flaggedForNonPayment.length > 0) {
        notify.error(L(`${res.flaggedForNonPayment.join(', ')} — still not paid and half the month is gone`, `${res.flaggedForNonPayment.join('، ')} — لسه مادفعوش ونص الشهر عدّى`))
      }
    },
  })

  useEffect(() => {
    if (selectedGroupId) syncProgressMutation.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId])

  // ── Manual cycle advance: pick who's continuing, creates a new group ────
  const canAdvanceNow = !!(canEditGroups && detail?.level && detail.status === 'ACTIVE' && isLastSessionOfCycle)
  const [confirmAdvance, setConfirmAdvance] = useState(false)
  const [continuingIds, setContinuingIds] = useState<Set<string>>(new Set())

  const openAdvanceDialog = () => {
    if (!detail) return
    // Phase A: parents who answered "not continuing" start unticked.
    const saidNo = new Set([...(detail.renewals ?? []).filter((r) => r.status === 'NO').map((r) => r.studentId), ...(detail.feeBlocked ?? [])])
    setContinuingIds(new Set(detail.enrollments.filter((e) => e.status === 'ACTIVE' && !saidNo.has(e.student.id)).map((e) => e.student.id)))
    setConfirmAdvance(true)
  }

  const advanceCycleMutation = useMutation({
    mutationFn: () =>
      fetchApi(`/api/groups/${selectedGroupId}/advance-cycle`, {
        method: 'POST',
        body: JSON.stringify({ continuingStudentIds: Array.from(continuingIds) }),
      }),
    onSuccess: (res: { action: string; newGroupId: string | null }) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      setConfirmAdvance(false)
      if (res.action === 'GROUP_COMPLETED') notify.success(L('This was the last level — the group is now marked Completed', 'ده كان آخر مستوى — الجروب اتقفل'))
      else notify.success(L('New group created for the continuing students', 'اتعمل جروب جديد للطلاب المكمّلين'))
      if (res.newGroupId) setSelectedGroupId(res.newGroupId)
      else setSelectedGroupId(null)
    },
    onError: (err: unknown) => {
      notify.error(apiErrorMessage(err, L('Failed to advance the cycle', 'الشهر الجديد ماتفتحش')))
      setConfirmAdvance(false)
    },
  })

  // ── Delete group ──────────────────────────────────────────────────────
  const [confirmDelete, setConfirmDelete] = useState(false)

  // ── Financials ────────────────────────────────────────────────────────
  const [financialsOpen, setFinancialsOpen] = useState(false)
  const { data: financials, isLoading: isFinancialsLoading } = useQuery<{
    students: {
      studentId: string
      name: string
      registrationNumber: string
      invoices: {
        id: string; challanNumber: string; month: string; cycleNumber: number | null
        totalAmount: number; paidAmount: number; status: string; dueDate: string
        payments: { id: string; amount: number; paymentDate: string; paymentMethod: string; status: string }[]
      }[]
    }[]
    totals: { expected: number; collected: number; outstanding: number; teacherPay: number | null; profit: number | null }
    formerTeachersPay?: { teacherId: string; teacherName: string; total: number; share?: { mine: number; of: number } }[]
    teacherPay: {
      share?: { mine: number; of: number }
      teacherId: string; teacherName: string
      fixedAmount: number; percentOfStudentPayment: number | null; percentAmount: number
      perSessionAmount: number | null; sessionsCounted: number; sessionAmount: number
      onlineSessions?: number; onlinePerSessionAmount?: number | null; recordedSessions?: number; groupOnline?: boolean
      adjustmentsTotal: number
      adjustments: { id: string; amount: number; reason: string; createdAt: string }[]
      total: number
      source: 'GROUP_OVERRIDE' | 'TEACHER_DEFAULT' | 'NONE'
    } | null
    substituteAdjustments: {
      id: string; teacherId: string; teacherName: string
      amount: number; reason: string; sessionDate: string | null; createdAt: string
    }[]
  }>({
    queryKey: ['group-financials', selectedGroupId],
    queryFn: () => fetchApi(`/api/groups/${selectedGroupId}/financials`),
    enabled: financialsOpen && !!selectedGroupId,
  })

  // ── Instructor pay override + adjustments ─────────────────────────────
  const [payForm, setPayForm] = useState({ fixedAmount: '', percentOfStudentPayment: '', perSessionAmount: '', onlineFixedAmount: '', onlinePercent: '', onlinePerSessionAmount: '' })
  const setInstructorPayMutation = useMutation({
    mutationFn: () =>
      fetchApi(`/api/groups/${selectedGroupId}/instructor-pay`, {
        method: 'PATCH',
        body: JSON.stringify({
          fixedAmount: payForm.fixedAmount ? Number(payForm.fixedAmount) : null,
          percentOfStudentPayment: payForm.percentOfStudentPayment ? Number(payForm.percentOfStudentPayment) : null,
          perSessionAmount: payForm.perSessionAmount ? Number(payForm.perSessionAmount) : null,
          onlineFixedAmount: payForm.onlineFixedAmount ? Number(payForm.onlineFixedAmount) : null,
          onlinePercent: payForm.onlinePercent ? Number(payForm.onlinePercent) : null,
          onlinePerSessionAmount: payForm.onlinePerSessionAmount ? Number(payForm.onlinePerSessionAmount) : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-financials', selectedGroupId] })
      notify.success(L('Group pay rule updated', 'قاعدة أجر الجروب اتحدّثت'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to update pay rule', 'طريقة الحساب ماتحفظتش'))),
  })

  const [adjustmentForm, setAdjustmentForm] = useState({ amount: '', reason: '' })
  const addAdjustmentMutation = useMutation({
    mutationFn: () =>
      fetchApi(`/api/groups/${selectedGroupId}/pay-adjustments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(adjustmentForm.amount), reason: adjustmentForm.reason }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-financials', selectedGroupId] })
      notify.success(L('Adjustment added', 'التسوية اتضافت'))
      setAdjustmentForm({ amount: '', reason: '' })
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to add adjustment', 'التعديل ماتضافش'))),
  })

  const generateInvoicesMutation = useMutation({
    mutationFn: () => fetchApi(`/api/groups/${selectedGroupId}/generate-invoices`, { method: 'POST' }),
    onSuccess: (res: { generated: number; skipped: number }) => {
      queryClient.invalidateQueries({ queryKey: ['group-financials', selectedGroupId] })
      if (res.generated > 0) notify.success(`${res.generated} invoice${res.generated === 1 ? '' : 's'} generated`)
      else notify.success(L('Everyone already has an invoice for this cycle', 'الكل عنده فاتورة للشهر ده'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to generate invoices', 'الفواتير ماطلعتش'))),
  })
  const deleteGroupMutation = useMutation({
    mutationFn: () => fetchApi(`/api/groups/${selectedGroupId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      notify.success(L('Group deleted', 'الجروب اتمسح'))
      setConfirmDelete(false)
      setSelectedGroupId(null)
    },
    onError: (err: unknown) => {
      notify.error(apiErrorMessage(err, L('Failed to delete group', 'الجروب ماتمسحش')))
      setConfirmDelete(false)
    },
  })

  // ── Students in the group ─────────────────────────────────────────────
  const [studentQuery, setStudentQuery] = useState('')
  const { data: studentResults = [] } = useQuery<StudentSearchResult[]>({
    queryKey: ['students-search-for-group', studentQuery],
    queryFn: () => fetchApi(`/api/students?search=${encodeURIComponent(studentQuery)}&limit=8`),
    enabled: studentQuery.trim().length >= 2,
  })

  const addStudentMutation = useMutation({
    mutationFn: async (studentId: string) => {
      // The server also bills the student for the current cycle (idempotent).
      return saveAskingClash<{ awaitingPayment?: boolean; waitlisted?: boolean }>(`/api/groups/${selectedGroupId}/students`, { studentId })
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['group-detail', selectedGroupId] })
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      queryClient.invalidateQueries({ queryKey: ['group-financials', selectedGroupId] })
      queryClient.invalidateQueries({ queryKey: ['group-awaiting', selectedGroupId] }) // retest 15/11: the "waiting to pay" list showed (0) until reload
      queryClient.invalidateQueries({ queryKey: ['group-start', selectedGroupId] })
      // final test 14/11 (E01): in an "after payment" group the student only holds the seat until the invoice is paid
      if (res?.awaitingPayment) notify.success(L('Seat held — the student joins once the invoice is paid', 'المكان اتحجز — الطالب يدخل أول ما الفاتورة تتدفع'))
      else if (res?.waitlisted) notify.success(L('The group is full: the student is on its waiting list', 'الجروب مليان: الطالب اتحط في قايمة الانتظار'))
      else notify.success(L('Student added', 'الطالب اتضاف'))
      setStudentQuery('')
    },
    onError: (err: unknown, studentId: string) => {
      if (err instanceof ApiError && err.code === 'GROUP_FULL' && selectedGroupId) {
        setFullTarget({ groupId: selectedGroupId, studentId, message: err.message })
        return
      }
      notify.error(apiErrorMessage(err, L('Failed to add student', 'الطالب ماتضافش')))
    },
  })
  const [fullTarget, setFullTarget] = useState<{ groupId: string; studentId: string; message: string } | null>(null)

  const removeStudentMutation = useMutation({
    mutationFn: (enrollmentId: string) => fetchApi(`/api/student-enrollments/${enrollmentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-detail', selectedGroupId] })
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      notify.success(L('Student removed from group', 'الطالب اتشال من الجروب'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to remove student', 'الطالب ماتشالش'))),
  })

  return (
    <PageFrame phoneBar={canCreateGroups} width="max-w-5xl">
      <PageHeader
        icon={ICONS.group}
        title={L('Groups', 'الجروبات')}
        help={L('Create groups, choose instructors, and follow each group here.', 'اعمل الجروبات، اختار المدربين، وتابع كل جروب من هنا.')}
        primary={{ label: L('New group', 'جروب جديد'), onClick: () => setCreateOpen(true), icon: Plus, hidden: !canCreateGroups }}
        more={[
          { label: L('Groups calendar', 'جدول الجروبات'), href: '/dashboard/schedule', icon: Calendar },
          { label: L('Group rules', 'سياسات الجروبات'), href: '/dashboard/group-policies', icon: CheckCircle2 },
        ]}
      />
      {/* S320 / S366: tapping a number filters the groups below */}
      <ScreenNumbers
        screen="groups"
        campusId={gf.campus || undefined}
        pick={(n) => {
          if (n.key === 'RUNNING') return { active: filter === 'ACTIVE' && !gf.quick, onClick: () => setGf({ status: 'ACTIVE', quick: '' }) }
          if (n.key === 'SOON') return { active: filter === 'UPCOMING' && !gf.quick, onClick: () => setGf({ status: 'UPCOMING', quick: '' }) }
          const q = n.key === 'NO_TEACHER' ? 'noTeacher' : n.key === 'BELOW_MIN' ? 'belowMin' : n.key === 'FULL' ? 'full' : ''
          if (!q) return undefined
          // below the minimum = not started yet; full / no instructor = running
          const status = n.key === 'BELOW_MIN' ? 'UPCOMING' : filter
          return { active: gf.quick === q, onClick: () => setGf(gf.quick === q ? { quick: '' } : { quick: q, status }) }
        }}
      />
      <AttentionLine screen="groups" />
      <div className="print:hidden"><DataExchangeButtons dataset="groups" /></div>

      <FilterBar
        search={{ value: gf.q, onChange: (q) => setGf({ q }), placeholder: L('Search group, course, instructor…', 'ابحث بالجروب أو الكورس أو المدرب…') }}
        quick={[
          { key: 'today', active: gf.quick === 'today', onClick: () => setGf({ quick: gf.quick === 'today' ? '' : 'today' }), label: L('Has a session today', 'عنده حصة النهارده') },
          { key: 'noTeacher', tone: 'amber', active: gf.quick === 'noTeacher', onClick: () => setGf({ quick: gf.quick === 'noTeacher' ? '' : 'noTeacher' }), label: L('No instructor', 'من غير مدرب'), count: groups.filter((g) => g.displayStatus === filter && !g.teacher).length },
          { key: 'empty', active: gf.quick === 'empty', onClick: () => setGf({ quick: gf.quick === 'empty' ? '' : 'empty' }), label: L('No students', 'مفيهوش طلاب') },
        ]}
        fields={[
          ...(new Set(groups.map((g) => g.campus.id)).size > 1 ? [{ key: 'campus', label: L('Branch', 'الفرع'), value: gf.campus, onChange: (campus: string) => setGf({ campus }), options: uniq(groups.map((g) => g.campus)) }] : []),
          { key: 'track', label: L('Track', 'المسار'), value: gf.track, onChange: (track) => setGf({ track, course: '' }), options: uniq(groups.map((g) => g.track)) },
          { key: 'course', label: L('Course', 'الكورس'), value: gf.course, onChange: (course) => setGf({ course }), options: uniq(groups.filter((g) => !gf.track || g.track?.id === gf.track).map((g) => g.course)) },
          { key: 'teacher', label: L('Instructor', 'المدرب'), value: gf.teacher, onChange: (teacher) => setGf({ teacher }), options: [{ value: 'none', label: L('— no instructor —', '— من غير مدرب —') }, ...uniq(groups.map((g) => g.teacher))] },
          { key: 'day', label: L('Day', 'اليوم'), value: gf.day, onChange: (day) => setGf({ day }), options: [6, 0, 1, 2, 3, 4, 5].map((d) => ({ value: String(d), label: dayName(d) })) },
        ]}
        active={[gf.campus, gf.track, gf.course, gf.teacher, gf.day, gf.quick].filter(Boolean).length}
        onReset={() => resetGf()}
      />

      <div className="flex gap-2">
        {(['ACTIVE', 'UPCOMING', 'COMPLETED'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`text-sm px-4 py-2 rounded-xl border transition-colors ${
              filter === f ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f === 'ACTIVE' ? L('Active', 'شغال') : f === 'UPCOMING' ? L('Upcoming', 'جاي') : L('Completed', 'خلص')}
            <span className={filter === f ? 'text-indigo-100 ms-1.5' : 'text-slate-400 ms-1.5'}>{counts[f]}</span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <PageSkeleton variant="cards" rows={6} title={false} />
      ) : filtered.length === 0 ? (<>
        {/* a search looked in one tab only and said «nothing» while the group was under «coming» (night test 25/12) */}
        {!groupsFailed && (['ACTIVE', 'UPCOMING', 'COMPLETED'] as const).filter((f) => f !== filter && counts[f] > 0 && (gf.q || gf.quick || gf.teacher || gf.day || gf.course || gf.track)).map((f) => (
          <button key={f} type="button" onClick={() => setGf({ status: f })} className="mb-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-sm font-semibold text-indigo-800" data-testid={`groups-found-${f}`}>
            {f === 'ACTIVE' ? L(`${counts[f]} found under «Active»`, `لقينا ${counts[f]} في «شغال»`) : f === 'UPCOMING' ? L(`${counts[f]} found under «Upcoming»`, `لقينا ${counts[f]} في «جاي»`) : L(`${counts[f]} found under «Completed»`, `لقينا ${counts[f]} في «خلص»`)}
          </button>
        ))}
        <ListEmpty failed={groupsFailed} onRetry={() => { void refetchGroups() }} icon={ICONS.group} filtered={[gf.q, gf.campus, gf.track, gf.course, gf.teacher, gf.day, gf.quick].some(Boolean)} onClear={() => resetGf()}
          title={gf.status === 'COMPLETED' ? L('No finished groups yet', 'لسه مفيش جروبات خلصت') : L('No running groups yet', 'لسه مفيش جروبات شغالة')}
          hint={L('Make a group (level, times, instructor), then add students to it.', 'اعمل جروب (المستوى والمواعيد والمدرب) وبعدين ضيف عليه الطلاب.')}
          action={canCreateGroups && gf.status !== 'COMPLETED' ? { label: L('New group', 'جروب جديد'), onClick: () => setCreateOpen(true), icon: Plus } : null} />
      </>) : (
        <div className="tn-stagger grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroupId(g.id)}
              className="text-start p-4 rounded-2xl border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/30 transition-colors"
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <p className="font-semibold text-slate-900">{g.label}</p>
                {statusBadge(g.displayStatus)}
              </div>
              <p className="text-sm text-slate-600">
                {g.course?.name ?? L('No course set', 'من غير كورس')}{g.level && ` · ${g.level.name}`}
              </p>
              <div className="mt-3 space-y-1 text-xs text-slate-500">
                <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {g.campus.name}</p>
                <p className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {L(`${g.studentCount} students`, arCount(g.studentCount, AR_NOUN.student))} {g.teacher && `· ${g.teacher.name}`}</p>
                <p className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> {formatDate(g.startDate)} {L('→ cycle ends ≈', '← الشهر بيخلص ≈')} {formatDate(g.ends?.cycleEnd ?? null)} {L('· level ≈', '· المستوى ≈')} {formatDate(g.ends?.levelEnd ?? null)}</p>
                {g.scheduleSlots && g.scheduleSlots.length > 0 && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {g.scheduleSlots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}${s.mode && s.mode !== 'BRANCH' ? ` ${MODE_ICON[s.mode]}` : ''}`).join(L(', ', '، '))}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Group detail */}
      <Dialog open={!!selectedGroupId} onOpenChange={(o) => { if (!o) setSelectedGroupId(null) }}>
        <DialogContent fullOnMobile className="sm:max-w-2xl max-h-[85vh] overflow-y-auto max-sm:pb-24">
          <DialogHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <DialogTitle>{detail?.label ?? L('Group', 'الجروب')}</DialogTitle>
                <DialogDescription>
                  {detail?.course?.name}{detail?.level && ` · ${detail.level.name}`}{detail?.track && ` · ${L(`${detail.track.name} track`, detail.track.name.startsWith('تراك') ? detail.track.name : `تراك ${detail.track.name}`)}`}
                </DialogDescription>
              </div>
              {detail && <div className="pt-1">{statusBadge(detail.displayStatus)}</div>}
            </div>
          </DialogHeader>

          {isDetailLoading ? (
            <PageSkeleton variant="detail" rows={4} title={false} />
          ) : detail ? (
            <div className="space-y-4">
              {/* owner 21/11: one header with the facts that matter, three main buttons, alerts only when needed,
                  then tabs — parts that do not fit this group are not shown at all (lib/groups/applies.ts) */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-sm space-y-2">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                  <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-slate-400" />{detail.campus.name}</span>
                  <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5 text-slate-400" />
                    {detail.maxStudents
                      ? <>{detail.enrollments.filter((e) => e.status === 'ACTIVE').length}/{detail.maxStudents} {L('students', 'طالب')}</>
                      : L(`${detail.enrollments.filter((e) => e.status === 'ACTIVE').length} students`, arCount(detail.enrollments.filter((e) => e.status === 'ACTIVE').length, AR_NOUN.student))}
                    {applies?.awaitingCount ? <span className="text-amber-600"> · +{applies.awaitingCount} {L('waiting to pay', 'مستني الدفع')}</span> : null}
                    {/* S1002 (owner 15/12): seats offered to families who have not answered yet — why a group looks «full» */}
                    {detail.seats?.offers ? <span data-testid="group-offered" className="text-sky-700"> · +{detail.seats.offers} {L('offered', 'معروضين')}</span> : null}
                  </span>
                  {nextSession && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-slate-400" />{L('Next session', 'الحصة الجاية')}: {nextSession}</span>}
                  {detail.ends && detail.level && (
                    <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-slate-400" />
                      {L('Month', 'الشهر')} {detail.ends.cycleNumber} {L('of', 'من')} {detail.ends.cyclesInLevel} · {detail.ends.sessionsDoneInCycle > detail.ends.sessionsPerCycle
                        ? `${L('sessions done', 'خلصت')} ${detail.ends.sessionsPerCycle} + ${detail.ends.sessionsDoneInCycle - detail.ends.sessionsPerCycle} ${L('extra', 'زيادة')}`
                        : `${L('session', 'الحصة')} ${detail.ends.sessionsDoneInCycle} ${L('of', 'من')} ${detail.ends.sessionsPerCycle}`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 shrink-0">{L('Instructor', 'المدرب')}</span>
                  <div className="min-w-0 flex-1">
                  <Select
                    value={detail.teacher?.id ?? 'none'}
                    disabled={!canSetInstructor}
                    onValueChange={(v) => assignInstructorMutation.mutate(v === 'none' ? null : v)}
                  >
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder={L('Not assigned', 'مش متحدد')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{L('Not assigned', 'مش متحدد')}</SelectItem>
                      {[...teacherOptions].sort((a, b) => (b.isQualified ? 1 : 0) - (a.isQualified ? 1 : 0)).map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.firstName} {t.lastName}{t.isQualified ? ` ✓ ${L('Qualified', 'مؤهّل')}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  </div>
                </div>
              </div>

              {/* item 4 (30/11): on a phone the main buttons sit at the bottom, under the thumb */}
              <div className="flex flex-wrap gap-2 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:flex-nowrap max-sm:border-t max-sm:border-slate-200 max-sm:bg-white max-sm:px-3 max-sm:pt-2 max-sm:pb-[calc(0.5rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-4px_12px_rgba(0,0,0,0.06)] max-sm:[&>button]:h-10 max-sm:[&>button:first-child]:flex-1">
                <Button size="sm" className="gap-1.5" onClick={() => router.push(`/dashboard/attendance/sections?classSectionId=${detail.id}`)}>
                  <Calendar className="w-3.5 h-3.5" /> {L('Attendance', 'الحضور')}
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setFinancialsOpen(true)}>
                  <Wallet className="w-3.5 h-3.5" /> {L('Financials', 'الحسابات')}
                </Button>
                {canEditGroups && (
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={openEdit}>
                    <Pencil className="w-3.5 h-3.5" /> {L('Edit', 'تعديل')}
                  </Button>
                )}
                {(canEditGroups || canDeleteGroups) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="ghost" className="gap-1.5 max-sm:h-10 max-sm:shrink-0" aria-label={L('More', 'المزيد')}><MoreHorizontal className="w-4 h-4" /> <span className="max-sm:hidden">{L('More', 'المزيد')}</span></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canEditGroups && detail.level && detail.status === 'ACTIVE' && isLastSessionOfCycle && (
                        <DropdownMenuItem onClick={openAdvanceDialog}>{L('Advance cycle', 'رحّل للشهر الجاي')}</DropdownMenuItem>
                      )}
                      {canEditGroups && (detail.status === 'ACTIVE'
                        ? <DropdownMenuItem disabled={toggleStatusMutation.isPending} onClick={async () => { if ((await ask(finishQuestion(detail.enrollments.filter((e) => e.status === 'ACTIVE').length)))) toggleStatusMutation.mutate('COMPLETED') }}><CheckCircle2 className="w-3.5 h-3.5 me-2" />{L('Mark completed', 'اعتبره خلص')}</DropdownMenuItem>
                        : <DropdownMenuItem disabled={toggleStatusMutation.isPending} onClick={() => toggleStatusMutation.mutate('ACTIVE')}>{L('Reopen', 'افتحه تاني')}</DropdownMenuItem>)}
                      {canDeleteGroups && (
                        <DropdownMenuItem className="text-red-600" onClick={() => setConfirmDelete(true)}><Trash2 className="w-3.5 h-3.5 me-2" />{L('Delete', 'امسح')}</DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {canAdvanceNow || (applies?.awaitingCount ?? 0) > 0 || (applies?.beforeStart && applies.minStudents) || (detail.feeBlocked?.length ?? 0) > 0 ? (
                <div className="space-y-1.5">
                  {canAdvanceNow && (
                    <button type="button" onClick={openAdvanceDialog} className="flex w-full items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-start text-xs text-indigo-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{L('This month is done — move the group to the next month', 'الشهر ده خلص — رحّل الجروب للشهر الجاي')}
                    </button>
                  )}
                  {(applies?.awaitingCount ?? 0) > 0 && (
                    <button type="button" onClick={() => setDetailTab('students')} className="flex w-full items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-start text-xs text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{applies?.awaitingCount} {L('booked but not paid yet — their seats are held', 'حاجزين ولسه مادفعوش — مكانهم محجوز')}
                    </button>
                  )}
                  {/* E02 (11/12): «starts at N students» only while it is short of N (it showed with 2 of 2 — the server said READY) */}
                  {applies?.beforeStart && applies.minStudents ? (!detail.startForced && !detail.startConfirmedAt && detail.enrollments.filter((e) => e.status === 'ACTIVE').length < applies.minStudents ? (
                    <button type="button" onClick={() => setDetailTab('settings')} className="flex w-full items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-start text-xs text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{L(`Not started: it starts at ${applies.minStudents} students (${applies.minStudents - detail.enrollments.filter((e) => e.status === 'ACTIVE').length} missing)`, `لسه مابدأش: بيبدأ لما يوصل ${applies.minStudents} طلاب (ناقص ${applies.minStudents - detail.enrollments.filter((e) => e.status === 'ACTIVE').length})`)}
                    </button>
                  ) : (
                    <p className="flex w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-start text-xs text-emerald-800">
                      {/* test 16/12: a start confirmed / forced by hand with fewer students said «reached 4» while it had 3 */}
                      ✓ {(() => {
                        const have = detail.enrollments.filter((e) => e.status === 'ACTIVE').length
                        return have >= applies.minStudents
                          ? L(`Ready to start: it has the ${applies.minStudents} students it needs`, `جاهز يبدأ: وصل لـ ${arCount(applies.minStudents, AR_NOUN.student)}`)
                          : L(`Starts with ${have} students (approved below the minimum of ${applies.minStudents})`, `هيبدأ بـ ${arCount(have, AR_NOUN.student)} (اتوافق عليه أقل من الحد ${applies.minStudents})`)
                      })()}
                      {/* S847 (owner 15/12): ready → one button that starts it (the first attendance starts the group) */}
                      {!detail.startDate && <a href={`/dashboard/attendance/sections?classSectionId=${detail.id}`} className="ms-auto shrink-0 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700" data-testid="group-start-now">{L('Start the group: take the first attendance', 'ابدأ الجروب: سجّل أول حضور')}</a>}
                    </p>
                  )) : null}
                  {(detail.feeBlocked?.length ?? 0) > 0 && (
                    <p className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{detail.feeBlocked?.length} {L('cannot move to next month until a fee is paid', 'مش هينتقلوا للشهر الجاي لحد ما رسوم تتدفع')}
                    </p>
                  )}
                </div>
              ) : null}

              <Tabs value={detailTab} onValueChange={setDetailTab}>
                {/* S2077: two rows of tabs on a phone, one row from sm */}
                <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                  <TabsTrigger value="students">{L('Students', 'الطلاب')}</TabsTrigger>
                  <TabsTrigger value="sessions">{L('Sessions', 'الحصص')}</TabsTrigger>
                  <TabsTrigger value="money">{L('Money', 'الفلوس')}</TabsTrigger>
                  <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>
                </TabsList>

                <TabsContent value="students" className="space-y-4 pt-3">
                  {detail.level && <GroupPackagePanel key={`pkg-${detail.id}`} groupId={detail.id} value={detail.familyPackageId ?? null} />}
                  {seesProfit && detail.level && detail.status === 'ACTIVE' ? <GroupLossPanel key={`loss-line-${detail.id}`} groupId={detail.id} compact /> : null}
                  {applies?.awaiting && myPerms?.permissions?.group_entry?.includes('read') ? <GroupAwaitingPanel key={`await-${detail.id}`} groupId={detail.id} canApprove={!!myPerms?.permissions?.group_entry?.includes('approve')} /> : null}
              <div>
                <p className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-indigo-600" />
                  {L('Students (', 'الطلاب (')}{detail.enrollments.filter((e) => e.status === 'ACTIVE').length}{detail.maxStudents ? `/${detail.maxStudents}` : ''})
                  {detail.seats?.offers ? <span className="text-xs font-normal text-sky-700">{L(` + ${detail.seats.offers} offered to the waiting list`, ` + ${detail.seats.offers} معروضين على قايمة الانتظار`)}</span> : null}
                </p>
                <div className="border border-slate-100 rounded-xl divide-y divide-slate-100 sm:max-h-56 sm:overflow-y-auto mb-2">
                  {detail.enrollments.filter((e) => e.status === 'ACTIVE').length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">{L('No students enrolled yet.', 'لسه مفيش طلاب.')}</p>
                  ) : (
                    detail.enrollments.filter((e) => e.status === 'ACTIVE').map((e) => (
                      <div key={e.id} className="flex items-center justify-between px-3 py-2 text-sm">
                        <div>
                          <p className="text-slate-800 flex items-center gap-1.5">
                            {e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}`}
                            {e.withdrawalReason === 'PAYMENT_OVERDUE_WARNING' && (
                              <>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 font-medium">
                                  {L('Payment overdue', 'الدفع متأخر')}
                                </span>
                                {canRemoveStudents && <button
                                  type="button"
                                  disabled={removeStudentMutation.isPending}
                                  onClick={async () => {
                                    // final test I06 (15/11): excluding took the student out at once, with no "sure?"
                                    const name = e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}`
                                    if ((await ask(L(`Exclude ${name} from this group? Attendance is kept; adding them back reuses the same record.`, `تستبعد ${name} من الجروب ده؟ الحضور بيفضل محفوظ، ولو رجّعته بيرجع بنفس التسجيل.`)))) removeStudentMutation.mutate(e.id)
                                  }}
                                  className="text-[10px] text-rose-600 hover:text-rose-700 underline underline-offset-2 font-medium disabled:opacity-50"
                                >
                                  {L('Exclude', 'استبعاد')}
                                </button>}
                              </>
                            )}
                          </p>
                          <p className="text-xs text-slate-400">
                            {e.student.registrationNumber}
                            {e.student.campus.id !== detail.campusId && <span className="text-amber-600"> {L('· home branch:', '· فرعه:')} {e.student.campus.name}</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {canMoveStudents && (
                            <Button
                              size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-xs text-indigo-600"
                              title={L('Move to another group', 'انقل لجروب تاني')}
                              onClick={() => setMoving({ studentId: e.student.id, name: e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}` })}
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> {L('Move', 'نقل')}
                            </Button>
                          )}
                          {canRemoveStudents && <Button aria-label={L('Close', 'اقفل')}
                            size="sm" variant="ghost" className="h-6 w-6 p-0"
                            disabled={removeStudentMutation.isPending}
                            onClick={async () => {
                              const name = e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}`
                              if ((await ask(L(`Take ${name} out of this group? Attendance is kept.`, `تشيل ${name} من الجروب ده؟ الحضور بيفضل محفوظ.`)))) removeStudentMutation.mutate(e.id)
                            }}
                          >
                            <X className="w-3.5 h-3.5 text-red-500" />
                          </Button>}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {canAddStudents && <Input
                  placeholder={L('Search by student name to add...', 'دوّر باسم الطالب علشان تضيفه...')}
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                />}
                {canAddStudents && studentResults.length > 0 && (
                  <div className="border border-slate-100 rounded-xl divide-y divide-slate-100 max-h-40 overflow-y-auto mt-2">
                    {studentResults.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={addStudentMutation.isPending}
                        onClick={() => addStudentMutation.mutate(s.id)}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm text-start hover:bg-slate-50"
                      >
                        <span className="text-slate-800">{s.firstName} {s.lastName}</span>
                        <span className="text-xs text-slate-400 font-mono">{s.registrationNumber}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
                </TabsContent>

                <TabsContent value="sessions" className="space-y-4 pt-3">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="col-span-2">
                      <p className="text-xs text-slate-400">{L('Weekly schedule', 'الجدول الأسبوعي')}</p>
                      <p className="text-slate-800">
                        {detail.scheduleSlots && detail.scheduleSlots.length > 0
                          ? detail.scheduleSlots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}${s.mode && s.mode !== 'BRANCH' ? ` ${MODE_ICON[s.mode]}` : ''}`).join(L(', ', '، '))
                          : L('No schedule yet — add it from Edit', 'لسه مفيش مواعيد — ضيفها من «تعديل»')}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">{L('Starts', 'بيبدأ')}</p>
                      <p className={detail.startDate ? 'text-slate-800' : 'text-amber-600 font-medium'}>{detail.startDate ? formatDate(detail.startDate) : L('Not started yet', 'لسه مابدأش')}</p>
                    </div>
                    {detail.ends?.cycleEnd && (
                      <div>
                        <p className="text-xs text-slate-400">{L('This month ends ≈', 'الشهر ده بيخلص ≈')}</p>
                        <p className="text-slate-800">{formatDate(detail.ends.cycleEnd)}</p>
                      </div>
                    )}
                    {detail.ends?.levelEnd && (
                      <div>
                        <p className="text-xs text-slate-400">{L('Level ends ≈', 'المستوى بيخلص ≈')}</p>
                        <p className="text-slate-800">{formatDate(detail.ends.levelEnd)}</p>
                        {detail.ends.basis === 'ONE_MONTH_PER_CYCLE' && <p className="text-[11px] text-amber-600">{L('Add a weekly schedule for a better estimate', 'ضيف جدول أسبوعي علشان التقدير يبقى أدق')}</p>}
                      </div>
                    )}
                  </div>
                  {applies?.months && <GroupMonthsPanel key={`months-${detail.id}`} groupId={detail.id} onOpen={(id) => setSelectedGroupId(id)} onInvoices={(id) => { setSelectedGroupId(id); setFinancialsOpen(true) }} />}
                  <ExtraSessionsPanel groupId={detail.id} rows={detail.extraSessions ?? []} canEdit={canEditGroups} />
                  {applies?.otherModes && canEditGroups && detail.status === 'ACTIVE' && (
                    <GroupSessionModePanel groupId={detail.id} campusId={detail.campus?.id} students={detail.enrollments.filter((e) => e.status === 'ACTIVE').map((e) => ({ id: e.student.id, name: e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}` }))} />
                  )}
                  {applies?.videos && detail.level ? <GroupWatchPanel key={`watch-${detail.id}`} groupId={detail.id} /> : null}
                </TabsContent>

                <TabsContent value="money" className="space-y-4 pt-3">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                {detail.level && (
                  <div className="col-span-2">
                    <p className="text-xs text-slate-400">{L('Level pricing', 'سعر المستوى')}</p>
                    <p className="text-slate-800">
                      {detail.level.pricingType === 'MONTHLY'
                        ? `${detail.level.monthlyPrice ?? '—'} ${L('EGP / month', 'ج.م في الشهر')}`
                        : `${detail.level.fullLevelPrice ?? '—'} ${L('EGP for the whole level', 'ج.م للمستوى كله')}`}
                      {' · '}{detail.level.numberOfSessions} {L('sessions over', 'حصص على')} {detail.level.numberOfMonths} {L('months', detail.level.numberOfMonths === 1 ? 'شهر' : 'شهور')}
                    </p>
                  </div>
                )}
                {detail.level?.pricingType === 'MONTHLY' && (
                  <div className="col-span-2">
                    <p className="text-xs text-slate-400">{L('Current billing cycle', 'الشهر الحالي')}</p>
                    <p className="text-slate-800">{L('Month', 'شهر')} {detail.currentCycleNumber}</p>
                  </div>
                )}
                  </div>
                  {detail.level && (
                    <GroupPricePanel
                      key={`price-${detail.id}`}
                      groupId={detail.id}
                      priceOverride={detail.priceOverride === null || detail.priceOverride === undefined ? null : Number(detail.priceOverride)}
                      effectivePrice={detail.effectivePrice ?? null}
                      unnamedHeadcount={detail.unnamedHeadcount ?? null}
                      canEditGroup={canEditGroups}
                      canEditPrice={canEditPrice}
                      canRecord={canRecordSessions}
                      partnerPlace={applies ? applies.partnerPlace : true}
                    />
                  )}
                  {seesProfit && detail.level && detail.status === 'ACTIVE' ? <GroupLossPanel key={`loss-${detail.id}`} groupId={detail.id} /> : null}
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setFinancialsOpen(true)}>
                    <Wallet className="w-3.5 h-3.5" /> {L('Open the group financials', 'افتح حسابات الجروب')}
                  </Button>
                </TabsContent>

                <TabsContent value="settings" className="space-y-4 pt-3">
                  {detail.seats && (
                    <GroupCapacityPanel groupId={detail.id} levelId={detail.level?.id ?? null} seats={detail.seats} waiting={detail.waiting ?? []} canEdit={canEditGroups} />
                  )}
                  {applies?.beforeStart ? <GroupStartPanel key={`start-${detail.id}`} groupId={detail.id} levelId={detail.level?.id ?? null} students={detail.enrollments.filter((e) => e.status === 'ACTIVE' || e.status === 'AWAITING_PAYMENT').map((e) => ({ id: e.student.id, name: e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}` }))} can={{ update: !!myPerms?.permissions?.group_start?.includes('update'), approve: !!myPerms?.permissions?.group_start?.includes('approve'), remove: !!myPerms?.permissions?.group_start?.includes('delete') }} /> : null}
                  {detail.level && <GroupCurriculumPicker key={`cur-${detail.id}`} groupId={detail.id} canEdit={canEditGroups} />}
                  {applies?.partnerPlace && canEditGroups ? <WeekFilesPanel key={`wk-${detail.id}`} groupId={detail.id} /> : null}
                  <GroupRulesPanel groupId={detail.id} canEditRules={!!myPerms?.permissions?.agreements?.includes('update')} />
                  {myPerms?.permissions?.family_accounts?.includes('read') && detail.status === 'ACTIVE' ? <GroupBookingLink groupId={detail.id} groupName={detail.className} /> : null}
                </TabsContent>
              </Tabs>
            </div>
          ) : (
            // 20/12: a link to a group of another branch opened an empty window with no word
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{(detailError as Error | null)?.message ?? L('This group could not be opened.', 'الجروب ده مافتحش.')}</p>
          )}
        </DialogContent>
      </Dialog>

      {/* Financials */}
      <Dialog open={financialsOpen} onOpenChange={setFinancialsOpen}>
        <DialogContent fullOnMobile className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{L('Financials —', 'الحسابات —')} {detail?.label}</DialogTitle>
            <DialogDescription>{L('Every invoice of this group, and what was paid.', 'كل فواتير الجروب واللي اتدفع منها.')}</DialogDescription>
          </DialogHeader>

          {isFinancialsLoading ? (
            <PageSkeleton variant="list" rows={4} title={false} />
          ) : financials ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400">{L('Expected', 'المتوقع')}</p>
                  <p className="text-lg font-bold text-slate-800">{financials.totals.expected.toLocaleString('en-US')}</p>
                </div>
                <div className="bg-emerald-50 rounded-xl p-3">
                  <p className="text-xs text-emerald-600">{L('Collected', 'المحصّل')}</p>
                  <p className="text-lg font-bold text-emerald-700">{financials.totals.collected.toLocaleString('en-US')}</p>
                </div>
                <div className="bg-rose-50 rounded-xl p-3">
                  <p className="text-xs text-rose-600">{L('Outstanding', 'المتبقي')}</p>
                  <p className="text-lg font-bold text-rose-700">{financials.totals.outstanding.toLocaleString('en-US')}</p>
                </div>
                {financials.totals.teacherPay != null && <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400">{L('Instructor pay', 'أجر المدرب')}</p>
                  <p className="text-lg font-bold text-slate-800">{financials.totals.teacherPay.toLocaleString('en-US')}</p>
                </div>}
                {financials.totals.profit != null && <div className="bg-indigo-50 rounded-xl p-3 col-span-2">
                  <p className="text-xs text-indigo-600">{L('Group profit', 'ربح الجروب')}</p>
                  <p className="text-lg font-bold text-indigo-700">{financials.totals.profit.toLocaleString('en-US')}</p>
                </div>}
              </div>

              {(financials.formerTeachersPay ?? []).map((p) => <p key={p.teacherId} className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" data-testid="former-pay">{p.teacherName}: <b>{p.total.toLocaleString('en-US')}</b>{p.share && ` · ${L(`${p.share.mine} of ${p.share.of} sessions before the group changed instructor`, `${p.share.mine} من ${p.share.of} حصص قبل ما الجروب يتنقل لمدرب تاني`)}`}</p>)}
              {financials.teacherPay && (
                <div className="border border-slate-100 rounded-xl p-3 space-y-2">
                  <p className="text-sm font-medium text-slate-700">{financials.teacherPay.teacherName}&apos;s pay this cycle</p>
                  <p className="text-xs text-slate-500">
                    {L('Fixed', 'ثابت')} {financials.teacherPay.fixedAmount.toLocaleString('en-US')}
                    {financials.teacherPay.percentOfStudentPayment != null && ` · ${financials.teacherPay.percentOfStudentPayment}% of payments = ${financials.teacherPay.percentAmount.toLocaleString('en-US')}`}
                    {financials.teacherPay.perSessionAmount != null && !financials.teacherPay.onlineSessions && ` · ${L(`${financials.teacherPay.sessionsCounted} sessions`, arCount(financials.teacherPay.sessionsCounted, AR_NOUN.session))} × ${financials.teacherPay.perSessionAmount} = ${financials.teacherPay.sessionAmount.toLocaleString('en-US')}`}
                    {!!financials.teacherPay.onlineSessions && ` · ${L('branch', 'فرع')} ${financials.teacherPay.sessionsCounted - financials.teacherPay.onlineSessions} × ${financials.teacherPay.perSessionAmount ?? 0} + ${L('online', 'أونلاين')} ${financials.teacherPay.onlineSessions} × ${financials.teacherPay.onlinePerSessionAmount ?? 0} = ${financials.teacherPay.sessionAmount.toLocaleString('en-US')}`}
                    {!!financials.teacherPay.recordedSessions && ` · ${L('recorded (not paid per session)', 'مسجلة (من غير أجر بالحصة)')} ${financials.teacherPay.recordedSessions}`}
                    {financials.teacherPay.share && ` · ${L(`${financials.teacherPay.share.mine} of ${financials.teacherPay.share.of} sessions`, `${financials.teacherPay.share.mine} من ${financials.teacherPay.share.of} حصص`)}`}
                    {financials.teacherPay.groupOnline && ` · 💻 ${L('online group', 'جروب أونلاين')}`}
                    {financials.teacherPay.adjustmentsTotal !== 0 && ` · adjustments ${financials.teacherPay.adjustmentsTotal.toLocaleString('en-US')}`}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {financials.teacherPay.source === 'GROUP_OVERRIDE' ? L('This group has its own rule', 'الجروب ده له حساب لوحده') : L('The instructor’s usual rule', 'حساب المدرب المعتاد')}
                  </p>

                  {financials.teacherPay.adjustments.length > 0 && (
                    <div className="border-t border-slate-100 pt-2 space-y-1">
                      {financials.teacherPay.adjustments.map((a) => (
                        <div key={a.id} className="flex items-center justify-between text-xs">
                          <span className="text-slate-600">{a.reason}</span>
                          <span className={a.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{a.amount.toLocaleString('en-US')}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {canSetPay && <details className="text-xs">
                    <summary className="cursor-pointer text-indigo-600">{L('Set the pay rule of this group', 'حدد حساب المدرب في الجروب ده')}</summary>
                    <div className="mt-2 space-y-2">
                      <div className="flex gap-2">
                        <Input placeholder={L('Fixed', 'ثابت')} type="number" value={payForm.fixedAmount} onChange={(e) => setPayForm({ ...payForm, fixedAmount: e.target.value })} className="h-8 text-xs" />
                        <Input placeholder={L('% of payments', '% من المدفوع')} type="number" value={payForm.percentOfStudentPayment} onChange={(e) => setPayForm({ ...payForm, percentOfStudentPayment: e.target.value })} className="h-8 text-xs" />
                        <Input placeholder={L('Per session', 'للحصة')} type="number" value={payForm.perSessionAmount} onChange={(e) => setPayForm({ ...payForm, perSessionAmount: e.target.value })} className="h-8 text-xs" />
                      </div>
                      <p className="text-[11px] text-indigo-700">💻 {L('Online (empty = same as above)', 'الأونلاين (فاضي = نفس اللي فوق)')}</p>
                      <div className="flex gap-2">
                        <Input placeholder={L('Online fixed', 'ثابت أونلاين')} type="number" value={payForm.onlineFixedAmount} onChange={(e) => setPayForm({ ...payForm, onlineFixedAmount: e.target.value })} className="h-8 text-xs" />
                        <Input placeholder={L('Online %', '% أونلاين')} type="number" value={payForm.onlinePercent} onChange={(e) => setPayForm({ ...payForm, onlinePercent: e.target.value })} className="h-8 text-xs" />
                        <Input placeholder={L('Per online session', 'لكل حصة أونلاين')} type="number" value={payForm.onlinePerSessionAmount} onChange={(e) => setPayForm({ ...payForm, onlinePerSessionAmount: e.target.value })} className="h-8 text-xs" />
                      </div>
                      <Button size="sm" className="h-7 text-xs w-full" disabled={setInstructorPayMutation.isPending} onClick={() => setInstructorPayMutation.mutate()}>
                        {L('Save rule for this group', 'احفظ القاعدة للجروب ده')}
                      </Button>
                    </div>
                  </details>}

                  {canAddPayAdjust && <details className="text-xs">
                    <summary className="cursor-pointer text-indigo-600">{L('Add bonus / deduction', 'ضيف مكافأة / خصم')}</summary>
                    <div className="mt-2 space-y-2">
                      <Input placeholder={L('Amount (negative for deduction)', 'المبلغ (بالسالب للخصم)')} type="number" value={adjustmentForm.amount} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, amount: e.target.value })} className="h-8 text-xs" />
                      <Input placeholder={L('Reason', 'السبب')} value={adjustmentForm.reason} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, reason: e.target.value })} className="h-8 text-xs" />
                      <Button
                        size="sm" className="h-7 text-xs w-full"
                        disabled={!adjustmentForm.amount || !adjustmentForm.reason || addAdjustmentMutation.isPending}
                        onClick={() => addAdjustmentMutation.mutate()}
                      >
                        {L('Add', 'ضيف')}
                      </Button>
                    </div>
                  </details>}
                </div>
              )}

              {financials.substituteAdjustments && financials.substituteAdjustments.length > 0 && (
                <div className="border border-amber-100 bg-amber-50/40 rounded-xl p-3 space-y-1.5">
                  <p className="text-sm font-medium text-slate-700">{L('Substitute coverage adjustments', 'تسويات الحصص البديلة')}</p>
                  {financials.substituteAdjustments.map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <p className="text-slate-700 font-medium">{a.teacherName}</p>
                        <p className="text-slate-500">{a.reason}</p>
                      </div>
                      <span className={`whitespace-nowrap font-semibold ${a.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {a.amount >= 0 ? '+' : ''}{a.amount.toLocaleString('en-US')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {canMakeInvoices && <Button
                size="sm" variant="outline" className="w-full gap-1.5"
                disabled={generateInvoicesMutation.isPending}
                onClick={() => generateInvoicesMutation.mutate()}
              >
                {generateInvoicesMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wallet className="w-3.5 h-3.5" />}
                {L('Generate invoices for current cycle', 'اعمل فواتير الشهر الحالي')}
              </Button>}

              {financials.students.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-6">{L('No invoices generated for this group yet.', 'لسه مفيش فواتير للجروب ده.')}</p>
              ) : (
                <div className="space-y-3">
                  {financials.students.map((s) => (
                    <div key={s.studentId} className="border border-slate-100 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-3 py-2 flex items-center justify-between">
                        <p className="text-sm font-medium text-slate-800">{s.name}</p>
                        <p className="text-xs text-slate-400">{s.registrationNumber}</p>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {s.invoices.map((inv) => (
                          <div key={inv.id} className="px-3 py-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-700">{inv.month}</span>
                              <Badge
                                variant="outline"
                                className={
                                  inv.status === 'PAID' ? 'text-emerald-700 border-emerald-200' :
                                  inv.status === 'PARTIALLY_PAID' ? 'text-amber-700 border-amber-200' :
                                  'text-rose-700 border-rose-200'
                                }
                              >
                                {statusName(inv.status)}
                              </Badge>
                            </div>
                            <p className="text-slate-400 mt-0.5">
                              {Number(inv.paidAmount).toLocaleString('en-US')} / {Number(inv.totalAmount).toLocaleString('en-US')} {L('paid', 'مدفوع')}
                              {inv.payments.length > 0 && (
                                <> · {inv.payments.map((p) => `${Number(p.amount).toLocaleString('en-US')} (${p.paymentMethod})`).join(', ')}</>
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Cycle-advance: pick who continues */}
      <Dialog open={confirmAdvance} onOpenChange={setConfirmAdvance}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{L('Advance to the next cycle', 'رحّل للشهر الجاي')}</DialogTitle>
            <DialogDescription>
              {L('This creates a new group for the next month/level and marks this one Completed. Uncheck anyone who is not continuing — only checked students move to the new group.', 'ده بيعمل جروب جديد للشهر / المستوى الجاي وبيقفل الجروب ده. شيل العلامة من أي حد مش مكمّل — المعلّمين بس هيتنقلوا للجروب الجديد.')}
            </DialogDescription>
          </DialogHeader>

          <div className="border border-slate-100 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {detail?.enrollments.filter((e) => e.status === 'ACTIVE').map((e) => (
              <label key={e.id} className="flex items-center justify-between px-3 py-2 text-sm cursor-pointer hover:bg-slate-50">
                <span className="text-slate-800 flex items-center gap-1.5">
                  {e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}`}
                  {e.withdrawalReason === 'PAYMENT_OVERDUE_WARNING' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 font-medium">
                      {L('Payment overdue', 'الدفع متأخر')}
                    </span>
                  )}
                  {(() => {
                    const r = detail?.renewals?.find((x) => x.studentId === e.student.id)
                    if (!r) return null
                    const cls = r.status === 'YES' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : r.status === 'NO' ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                    const text = r.status === 'YES' ? L('Parent: continuing', 'الأهل: مكمّل') : r.status === 'NO' ? `${L('Parent: not continuing', 'الأهل: مش مكمّل')}${r.reason ? ` (${whyNot(r.reason)})` : ''}` : L('No answer yet', 'لسه ماردوش')
                    return <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${cls}`}>{text}</span>
                  })()}
                </span>
                <Checkbox
                  checked={continuingIds.has(e.student.id)}
                  onCheckedChange={(checked) => {
                    const next = new Set(continuingIds)
                    if (checked) next.add(e.student.id)
                    else next.delete(e.student.id)
                    setContinuingIds(next)
                  }}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-400">{continuingIds.size} {L('of', 'من')} {detail?.enrollments.filter((e) => e.status === 'ACTIVE').length ?? 0} {L('continuing', 'مكمّل')}</p>
          {/* S938 (owner 15/12): say it BEFORE pressing — fewer than the minimum = the new group waits with no invoices */}
          {!!applies?.minStudents && continuingIds.size < applies.minStudents && (
            <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="advance-below-min">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{L(`Only ${continuingIds.size} continuing — the minimum is ${applies.minStudents}: the new group will wait with no invoices until it reaches it.`, `${arCount(continuingIds.size, AR_NOUN.student)} بس مكمّلين والحد الأدنى ${applies.minStudents}: الجروب الجديد هيستنى من غير فواتير لحد ما يوصل له.`)}
            </p>
          )}

          <DialogFooter>
            <Button disabled={advanceCycleMutation.isPending} onClick={() => advanceCycleMutation.mutate()}>
              {advanceCycleMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Move to next month', 'رحّل')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create group */}
      <Dialog open={createOpen} onOpenChange={(o) => { setCreateOpen(o); if (!o) resetCreateForm() }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{L('New group', 'جروب جديد')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {/* S2575: anyone with more than one place says where the group is (only Super Admin was asked) */}
            {(!isCampusLocked || campuses.length > 1) && (
              <Select value={createForm.campusId} onValueChange={(v) => setCreateForm({ ...createForm, campusId: v, batchId: '' })}>
                <SelectTrigger><SelectValue placeholder={L('Branch', 'الفرع')} /></SelectTrigger>
                <SelectContent>{campuses.map((c) => <SelectItem key={c.id} value={c.id}>{campusLabel(c)}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <div className="flex gap-3">
              <Input placeholder={L('Group name', 'اسم الجروب')} value={createForm.className} onChange={(e) => setCreateForm({ ...createForm, className: e.target.value })} />
              <Input placeholder={L('Section (e.g. A)', 'القسم (مثلاً A)')} value={createForm.sectionName} onChange={(e) => setCreateForm({ ...createForm, sectionName: e.target.value })} />
            </div>
            <Input type="number" min={1} placeholder={L('Most students (empty = no limit)', 'أقصى عدد (فاضي = من غير حد)')} value={createForm.maxStudents} onChange={(e) => setCreateForm({ ...createForm, maxStudents: e.target.value })} />
            <Select value={createForm.trackId} onValueChange={(v) => setCreateForm({ ...createForm, trackId: v, courseId: '', levelId: '' })}>
              <SelectTrigger><SelectValue placeholder={L('Track', 'التراك')} /></SelectTrigger>
              <SelectContent>
                {offered.tracks.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                {offered.courses.some((c) => !c.track) && <SelectItem value={NO_TRACK}>{L('Standalone course (no track)', 'كورس منفصل (من غير تراك)')}</SelectItem>}
              </SelectContent>
            </Select>
            <Select value={createForm.courseId} onValueChange={(v) => setCreateForm({ ...createForm, courseId: v, levelId: '' })} disabled={!createForm.trackId}>
              <SelectTrigger><SelectValue placeholder={L('Course', 'الكورس')} /></SelectTrigger>
              <SelectContent>{coursesForCreate.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={createForm.levelId} onValueChange={(v) => setCreateForm({ ...createForm, levelId: v })} disabled={!createForm.courseId}>
              <SelectTrigger><SelectValue placeholder={L('Level', 'المستوى')} /></SelectTrigger>
              <SelectContent>{levelsForCreate.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
            <DateInput placeholder={L('Start date', 'تاريخ البداية')} value={createForm.startDate} onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })} />
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={createForm.requireFullPaymentToStart}
                onCheckedChange={(checked) => setCreateForm({ ...createForm, requireFullPaymentToStart: checked })}
              />
              {L('Require everyone to pay before this group starts', 'لازم الكل يدفع قبل ما الجروب يبدأ')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={createForm.partialPaymentCounts}
                onCheckedChange={(checked) => setCreateForm({ ...createForm, partialPaymentCounts: checked })}
              />
              {L('A partial payment counts as paid for this group', 'الدفع الجزئي يتحسب مدفوع في الجروب ده')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={createForm.installmentsAllowed}
                onCheckedChange={(checked) => setCreateForm({ ...createForm, installmentsAllowed: checked })}
              />
              {L('Allow installment payments for this group', 'اسمح بالتقسيط في الجروب ده')}
            </label>
          </div>
          {/* S09 (12/12): the button stayed grey with no reason (the section is required) */}
          {(!createForm.campusId || !createForm.className || !createForm.sectionName) && (
            <p className="text-xs text-amber-700">
              {L('Still needed: ', 'لسه ناقص: ')}
              {[!createForm.campusId && L('branch', 'الفرع'), !createForm.className && L('group name', 'اسم الجروب'), !createForm.sectionName && L('section (e.g. A)', 'القسم (مثلاً A)')].filter(Boolean).join(L(', ', '، '))}
            </p>
          )}
          <DialogFooter>
            <Button
              disabled={!createForm.campusId || !createForm.className || !createForm.sectionName || createGroupMutation.isPending}
              onClick={() => createGroupMutation.mutate()}
            >
              {createGroupMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Create group', 'اعمل الجروب')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit group */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{L('Edit group', 'تعديل الجروب')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-3">
              <Input placeholder={L('Group name', 'اسم الجروب')} value={editForm.className} onChange={(e) => setEditForm({ ...editForm, className: e.target.value })} />
              <Input placeholder={L('Section', 'القسم')} value={editForm.sectionName} onChange={(e) => setEditForm({ ...editForm, sectionName: e.target.value })} />
            </div>
            <Select value={editForm.trackId} onValueChange={(v) => setEditForm({ ...editForm, trackId: v, courseId: '', levelId: '' })}>
              <SelectTrigger><SelectValue placeholder={L('Track', 'التراك')} /></SelectTrigger>
              <SelectContent>
                {offeredEdit.tracks.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                {offeredEdit.courses.some((c) => !c.track) && <SelectItem value={NO_TRACK}>{L('Standalone course (no track)', 'كورس منفصل (من غير تراك)')}</SelectItem>}
              </SelectContent>
            </Select>
            <Select value={editForm.courseId} onValueChange={(v) => setEditForm({ ...editForm, courseId: v, levelId: '' })} disabled={!editForm.trackId}>
              <SelectTrigger><SelectValue placeholder={L('Course', 'الكورس')} /></SelectTrigger>
              <SelectContent>{coursesForEdit.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={editForm.levelId} onValueChange={(v) => setEditForm({ ...editForm, levelId: v })} disabled={!editForm.courseId}>
              <SelectTrigger><SelectValue placeholder={L('Level', 'المستوى')} /></SelectTrigger>
              <SelectContent>{levelsForEdit.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex gap-3">
              <DateInput value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">{L('Weekly schedule', 'الجدول الأسبوعي')}</p>
              {/* a02: a template fills the way of each weekly session (in week order); each slot can still be changed */}
              {deliveryTemplates.filter((t) => t.isActive).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">{L('Template:', 'القالب:')}</span>
                  <select aria-label={L('Template of ways', 'قالب الحضور')} className="h-8 rounded-md border px-2 text-xs" value={slotTemplateId ?? ''}
                    onChange={(e) => {
                      const t = deliveryTemplates.find((x) => x.id === e.target.value)
                      setSlotTemplateId(e.target.value)
                      if (t && scheduleSlots.length) setScheduleSlots(applyTemplate(scheduleSlots, t.pattern))
                    }}>
                    <option value="">{L('— choose —', '— اختار —')}</option>
                    {deliveryTemplates.filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.nameAr && locale === 'ar' ? t.nameAr : t.name} {t.pattern.map((m) => MODE_ICON[m]).join('')}{t.id === (levelDelivery?.templateId ?? levelDelivery?.inheritedTemplateId) ? ` · ${L('default', 'الأساسي')}` : ''}</option>)}
                  </select>
                  <span className="text-slate-500">{L('Allowed for this level:', 'المسموح للمستوى ده:')} {allowedModes.map((m) => MODE_ICON[m]).join(' ')}</span>
                </div>
              )}
              {scheduleSlots.map((slot, i) => (
                <div key={i} className="flex flex-wrap gap-2 items-center">
                  <Select value={String(slot.dayOfWeek)} onValueChange={(v) => {
                    const next = [...scheduleSlots]; next[i] = { ...slot, dayOfWeek: Number(v) }; setScheduleSlots(next)
                  }}>
                    {/* S09 (12/12): on a phone the day was squeezed to «بت» / «لت» */}
                    <SelectTrigger className="w-28 shrink-0"><SelectValue /></SelectTrigger>
                    <SelectContent>{[0, 1, 2, 3, 4, 5, 6].map((idx) => <SelectItem key={idx} value={String(idx)}>{dayName(idx)}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input
                    className="w-32 min-w-28 flex-1"
                    type="time" value={slot.time}
                    onChange={(e) => { const next = [...scheduleSlots]; next[i] = { ...slot, time: e.target.value }; setScheduleSlots(next) }}
                  />
                  <select aria-label={L('Way of this session', 'طريقة الحصة دي')} className={`h-9 rounded-md border px-2 text-xs ${allowedModes.includes(slot.mode ?? 'BRANCH') ? '' : 'border-rose-400 text-rose-700'}`} value={slot.mode ?? 'BRANCH'}
                    onChange={(e) => { const next = [...scheduleSlots]; next[i] = { ...slot, mode: e.target.value as Mode }; setScheduleSlots(next) }}>
                    {(['BRANCH', 'ONLINE', 'RECORDED'] as Mode[]).map((m) => <option key={m} value={m} disabled={!allowedModes.includes(m)}>{MODE_ICON[m]} {MODE_LABEL[m][locale === 'ar' ? 'ar' : 'en']}</option>)}
                  </select>
                  {roomsHere.length > 0 && (slot.mode ?? 'BRANCH') === 'BRANCH' && (
                    <select aria-label={L('Room', 'القاعة')} className={`h-9 rounded-md border px-2 text-xs ${slot.roomId ? '' : 'border-amber-400'}`} value={slot.roomId ?? ''}
                      onChange={(e) => { const next = [...scheduleSlots]; next[i] = { ...slot, roomId: e.target.value || undefined }; setScheduleSlots(next) }}>
                      <option value="">{L('Room…', 'القاعة…')}</option>
                      {roomsHere.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
                    </select>
                  )}
                  <Button aria-label={L('Close', 'اقفل')} size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setScheduleSlots(scheduleSlots.filter((_, idx) => idx !== i))}>
                    <X className="w-3.5 h-3.5 text-red-500" />
                  </Button>
                </div>
              ))}
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setScheduleSlots([...scheduleSlots, { dayOfWeek: 0, time: '16:00', mode: allowedModes.includes('BRANCH') ? 'BRANCH' : allowedModes[0] }])}>
                <Plus className="w-3.5 h-3.5" /> {L('Add time slot', 'ضيف ميعاد')}
              </Button>
            </div>
            {(() => {
              // S6: the same check as data health (groupScheduleVsLevel), shown BEFORE saving
              const lv = detail?.level && detail.level.id === editForm.levelId ? detail.level : null
              if (!lv || lv.pricingType === 'FULL_LEVEL' || !scheduleSlots.length) return null
              const perMonth = Math.max(1, Math.round(lv.numberOfSessions / Math.max(1, lv.numberOfMonths)))
              if (Math.abs(scheduleSlots.length * 4.33 - perMonth) <= 1.5) return null
              return (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  ⚠️ {L(`${scheduleSlots.length} session(s) a week ≈ ${Math.round(scheduleSlots.length * 4.33)} a month, but the level counts ${perMonth} a month — the month would close at the wrong time.`, `${arCount(scheduleSlots.length, AR_NOUN.session)} في الأسبوع ≈ ${Math.round(scheduleSlots.length * 4.33)} في الشهر، والمستوى بيحسب ${arCount(perMonth, AR_NOUN.session)} في الشهر — الشهر هيقفل في وقت غلط.`)}{' '}
                  <a href="/dashboard/courses" target="_blank" rel="noreferrer" className="font-semibold underline">{L('Open the levels', 'افتح المستويات')}</a>
                </div>
              )
            })()}

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={editForm.requireFullPaymentToStart}
                onCheckedChange={(checked) => setEditForm({ ...editForm, requireFullPaymentToStart: checked })}
              />
              {L('Require everyone to pay before this group starts', 'لازم الكل يدفع قبل ما الجروب يبدأ')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={editForm.partialPaymentCounts}
                onCheckedChange={(checked) => setEditForm({ ...editForm, partialPaymentCounts: checked })}
              />
              {L('A partial payment counts as paid for this group', 'الدفع الجزئي يتحسب مدفوع في الجروب ده')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={editForm.installmentsAllowed}
                onCheckedChange={(checked) => setEditForm({ ...editForm, installmentsAllowed: checked })}
              />
              {L('Allow installment payments for this group', 'اسمح بالتقسيط في الجروب ده')}
            </label>
          </div>
          <DialogFooter>
            <Button disabled={updateGroupMutation.isPending} onClick={() => updateGroupMutation.mutate({})}>
              {updateGroupMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Save changes', 'احفظ التعديلات')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent className="rounded-2xl max-w-md p-6">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-bold text-slate-900">{L('Delete', 'امسح')} {detail?.label}?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed">
              {L('This is blocked while the group still has active students. Historical records (attendance, grades) are kept either way.', 'مش هينفع طول ما في طلاب نشطين في الجروب. السجلات القديمة (الحضور والدرجات) بتفضل في كل الأحوال.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2 flex-col-reverse sm:flex-row">
            <AlertDialogCancel className="h-10 text-xs sm:text-sm rounded-xl">{L('Cancel', 'إلغاء')}</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button variant="destructive" disabled={deleteGroupMutation.isPending} onClick={() => deleteGroupMutation.mutate()}>
                {deleteGroupMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Delete', 'امسح')}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FullGroupDialog target={fullTarget} onClose={() => setFullTarget(null)} onDone={() => setStudentQuery('')} />

      {moving && selectedGroupId && (
        <TransferStudentDialog
          open={!!moving}
          onOpenChange={(o) => { if (!o) setMoving(null) }}
          studentId={moving.studentId}
          studentName={moving.name}
          fromGroupId={selectedGroupId}
        />
      )}
    </PageFrame>
  )
}
