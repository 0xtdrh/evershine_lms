'use client'

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { Thumb } from '@/components/ui/thumb'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Plus, Search, ChevronLeft, ChevronRight, SlidersHorizontal, Download, ClipboardList, UserX, FileUp, GraduationCap } from 'lucide-react'
import Link from 'next/link'
import { AccessDenied } from '@/components/AccessDenied'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
// S445: the Excel library (~130 KB) loads only when «Export» is pressed, not with the page
type StudentRows = Parameters<typeof import('@/lib/excel').downloadStudentsMasterExcel>[0]
import { StudentQuickViewDialog } from '@/components/students/StudentQuickViewDialog'
import type { SessionShift } from '@/lib/validation/shift'
import { EmptyState } from '@/components/shared/empty-state'
import { L, useI18n } from '@/lib/i18n/client'
import { campusLabel } from '@/lib/places/label'
import { DataList } from '@/components/ui/data-list'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { StatusPill } from '@/components/ui/status-pill'
import { cairoToday } from '@/lib/dates/cairo'

interface ActiveEnrollment {
  id: string
  rollNumber: string
  classSection: {
    className: string
    sectionName: string
    shift: { code: SessionShift; name: string }
  }
}

interface Student {
  id: string
  /** Phase A: last contact with the parent (null = never / no permission) */
  lastContactAt?: string | null
  firstName: string
  lastName: string
  fatherName: string
  registrationNumber: string
  rollNumber?: string
  gender: string
  enrollmentStatus: string
  feeStatus: string
  dueAmount: number
  profilePicture?: string
  campus: { id: string; name: string; code: string }
  batch: { id: string; name: string; code: string }
  class?: { id: string; name: string; grade: number }
  house?: { id: string; name: string; color: string }
  activeEnrollments?: ActiveEnrollment[]
}

function TableSkeleton() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <TableRow key={i}>
          {Array.from({ length: 8 }).map((__, j) => (
            <TableCell key={j}><Skeleton className="h-4 w-16" /></TableCell>
          ))}
        </TableRow>
      ))}
    </>
  )
}

function formatSections(student: Student): string {
  if (student.activeEnrollments && student.activeEnrollments.length > 0) {
    return student.activeEnrollments
      .map((e) => `${e.classSection.className}-${e.classSection.sectionName}`)
      .join(', ')
  }
  return student.class?.name ?? ''
}

/** 2026-10-25: status words in the screen language (were shown as ACTIVE / PAID). */
const enrollmentWord = (v: string) => ({ ACTIVE: L('Active', 'شغال'), WITHDRAWN: L('Withdrawn', 'انسحب'), SUSPENDED: L('Suspended', 'موقوف'), GRADUATED: L('Graduated', 'اتخرج'), INACTIVE: L('Inactive', 'مش شغال'), PENDING: L('Pending', 'مستني') } as Record<string, string>)[v] ?? v.replace('_', ' ')
const feeWord = (v: string) => ({ PAID: L('Paid', 'دافع'), UNPAID: L('Unpaid', 'مادفعش'), PARTIAL: L('Partly paid', 'دافع جزء'), PARTIALLY_PAID: L('Partly paid', 'دافع جزء'), OVERDUE: L('Overdue', 'متأخر'), PENDING: L('Due', 'عليه فلوس'), NO_DUES: L('Nothing due', 'مفيش مستحقات') } as Record<string, string>)[v] ?? v.replace('_', ' ')

export default function StudentsListPage() {
  useI18n() // re-render on a language switch
  const { data: session, status } = useSession()
  const queryClient = useQueryClient()
  const userRole = session?.user?.role as string | undefined
  // buttons follow the effective permissions (role + Permissions page + place / personal overrides) like the APIs
  const { can, ready: permsReady } = useMyPermissions()
  const isPortalOrTeacher = ['TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(userRole ?? '')
  const canManage = can('students', 'update')
  // S347 (fix batch 22/12): tick several students → one action for all (message their families)
  const canBulk = can('bulk_messages', 'create')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const canAdmit = can('students', 'create')
  const canViewStudents = !isPortalOrTeacher && can('students', 'read') // teachers use Teacher Portal → My Students
  const canExport = canViewStudents

  // S110: the filters live in the link (search, branch, group, fee status, enrollment) — one FilterBar like every list
  const [sf, setSf, resetSf] = useUrlFilters({ q: '', campus: '', group: '', fee: '', enrollment: '', since: '', nogroup: '' })
  const search = sf.q, feeStatusFilter = sf.fee, enrollmentFilter = sf.enrollment, campusFilter = sf.campus, classSectionFilter = sf.group
  const batchFilter = ''
  const [page, setPage] = useState(1)
  const showFilters = true
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [suspendingId, setSuspendingId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const limit = 20

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('limit', String(limit))
  params.set('includeEnrollments', 'true')
  if (search) params.set('search', search)
  if (feeStatusFilter) params.set('feeStatus', feeStatusFilter)
  if (enrollmentFilter) params.set('enrollmentStatus', enrollmentFilter)
  if (campusFilter) params.set('campusId', campusFilter)
  if (batchFilter) params.set('batchId', batchFilter)
  if (classSectionFilter) params.set('classSectionId', classSectionFilter)
  if (/^\d{4}-\d{2}-\d{2}$/.test(sf.since)) params.set('createdFrom', sf.since)
  if (sf.nogroup === '1') params.set('noGroup', '1')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['students', page, search, feeStatusFilter, enrollmentFilter, campusFilter, batchFilter, classSectionFilter, sf.since, sf.nogroup],
    queryFn: () => fetchPaginatedApi<Student>(`/api/students?${params.toString()}`),
    staleTime: 30_000,
    enabled: canViewStudents,
  })

  const { data: campusesRaw } = useQuery({
    queryKey: ['campuses-list'],
    queryFn: () => fetchApi<Array<{ id: string; name: string; code: string }>>('/api/campuses'),
    enabled: canViewStudents && showFilters,
  })
  const campuses = Array.isArray(campusesRaw) ? campusesRaw : (campusesRaw as { data?: Array<{ id: string; name: string; code: string }> })?.data ?? []


  const { data: sectionsRaw } = useQuery({
    queryKey: ['sections-filter', campusFilter, batchFilter],
    queryFn: () => {
      const p = new URLSearchParams()
      if (campusFilter) p.set('campusId', campusFilter)
      if (batchFilter) p.set('batchId', batchFilter)
      return fetchApi<Array<{ id: string; className: string; sectionName: string }>>(`/api/class-sections?${p}`)
    },
    enabled: showFilters && !!campusFilter,
  })
  const sections = Array.isArray(sectionsRaw)
    ? sectionsRaw
    : (sectionsRaw as { data?: Array<{ id: string; className: string; sectionName: string }> })?.data ?? []

  const students = data?.data ?? []
  const pagination = data?.pagination

  const handleSearch = (val: string) => {
    setSf({ q: val })
    setPage(1)
  }
  const setF = (patch: Partial<typeof sf>) => { setSf(patch); setPage(1) }

  const handleExport = async () => {
    setExporting(true)
    try {
      const exportParams = new URLSearchParams()
      if (campusFilter) exportParams.set('campusId', campusFilter)
      const res = await fetchApi<unknown[]>(`/api/exports/students?${exportParams}`)
      const rows = Array.isArray(res) ? res : (res as { data?: unknown[] })?.data ?? []
      const { downloadStudentsMasterExcel } = await import('@/lib/excel')
      downloadStudentsMasterExcel(rows as StudentRows)
      notify.success(L('Student register exported', 'سجل الطلاب اتصدّر'))
    } catch (err: unknown) {
      notify.error(err instanceof Error ? err.message : L('Export failed', 'التصدير فشل'))
    } finally {
      setExporting(false)
    }
  }

  const handleSuspend = async (student: Student) => {
    if (!canManage) return
    if (!(await ask(L(`Suspend ${student.firstName} ${student.lastName} (${student.registrationNumber})?`, `توقّف ${student.firstName} ${student.lastName} (${student.registrationNumber})؟`)))) return
    setSuspendingId(student.id)
    try {
      await fetchApi(`/api/students/${student.id}`, { method: 'DELETE' })
      notify.success(L('Student suspended', 'الطالب اتوقف'))
      queryClient.invalidateQueries({ queryKey: ['students'] })
    } catch (err: unknown) {
      notify.error(err instanceof Error ? err.message : L('Failed to suspend', 'ماتوقفش'))
    } finally {
      setSuspendingId(null)
    }
  }

  if (status === 'loading' || (status === 'authenticated' && !permsReady)) return <ScreenSkeleton />
  if (!canViewStudents) {
    return (
      <AccessDenied
        title={L('Student Directory Restricted', 'دليل الطلاب مقفول')}
        message="The global student directory is for administrators and accountants only. Teachers can view assigned students from Teacher Portal → My Students."
      />
    )
  }

  const monthStart = `${cairoToday().slice(0, 7)}-01`
  return (
    <PageFrame phoneBar={canAdmit}>
      <PageHeader
        icon={ICONS.student}
        title={L('Students', 'الطلاب')}
        help={pagination ? L(`${pagination.total.toLocaleString('en-US')} students in this list · their groups, payments and contact`, `${pagination.total.toLocaleString('en-US')} طالب في القايمة دي · جروباتهم ودفعهم والتواصل`) : L('Students of your branches: groups, payments and contact', 'طلاب فروعك: جروباتهم ودفعهم والتواصل')}
        primary={{ label: L('New student', 'طالب جديد'), href: '/dashboard/students/admission', icon: Plus, hidden: !canAdmit }}
        more={[
          { label: L('Admission requests', 'طلبات التسجيل'), href: '/dashboard/admissions', icon: ClipboardList },
          { label: L('Import from Excel', 'استيراد من Excel'), href: '/dashboard/students/import', icon: FileUp, hidden: !canAdmit },
          { label: L('Who may leave', 'مين ممكن يمشي'), href: '/dashboard/churn', icon: UserX },
        ]}
      />
      {/* S320 / S366: numbers by job title (else role); tapping one filters the list */}
      <ScreenNumbers
        screen="students"
        campusId={campusFilter || undefined}
        pick={(n) => {
          const toggle = (patch: Partial<typeof sf>, on: boolean) => ({ active: on, onClick: () => setF(on ? Object.fromEntries(Object.keys(patch).map((k) => [k, ''])) as Partial<typeof sf> : patch) })
          if (n.key === 'ACTIVE') return toggle({ enrollment: 'ACTIVE' }, enrollmentFilter === 'ACTIVE' && !sf.nogroup)
          if (n.key === 'OVERDUE') return toggle({ fee: 'OVERDUE' }, feeStatusFilter === 'OVERDUE')
          if (n.key === 'PARTIAL') return toggle({ fee: 'PARTIALLY_PAID' }, feeStatusFilter === 'PARTIALLY_PAID')
          if (n.key === 'NEW_MONTH') return toggle({ since: monthStart }, sf.since === monthStart)
          if (n.key === 'NO_GROUP') return toggle({ nogroup: '1' }, sf.nogroup === '1')
          if (n.key === 'AT_RISK') return { href: '/dashboard/churn' }
          return undefined
        }}
      />
      <AttentionLine screen="students" />
      <div className="print:hidden"><DataExchangeButtons dataset="students" /></div>

      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-soft-md overflow-hidden flex flex-col">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 bg-slate-50/50">
          <FilterBar
            search={{ value: search, onChange: handleSearch, placeholder: L('Search name, reg no, father…', 'دوّر بالاسم، رقم القيد، اسم الأب…') }}
            // the numbers above are the quick filters now (active, late paying, paid part…); only «suspended» stays here
            quick={[
              { key: 'suspended', active: enrollmentFilter === 'SUSPENDED', onClick: () => setF({ enrollment: enrollmentFilter === 'SUSPENDED' ? '' : 'SUSPENDED' }), label: L('Suspended', 'موقوف') },
            ]}
            fields={[
              ...(campuses.length > 1 ? [{ key: 'campus', label: L('Branch', 'الفرع'), value: campusFilter, onChange: (campus: string) => setF({ campus, group: '' }), options: campuses.map((c) => ({ value: c.id, label: campusLabel(c) })) }] : []),
              ...(campusFilter ? [{ key: 'group', label: L('Group', 'الجروب'), value: classSectionFilter, onChange: (group: string) => setF({ group }), options: sections.map((x) => ({ value: x.id, label: `${x.className}-${x.sectionName}` })) }] : []),
              { key: 'fee', label: L('Fee status', 'حالة الدفع'), value: feeStatusFilter, onChange: (fee) => setF({ fee }), options: [
                { value: 'PAID', label: L('Paid', 'مدفوع') }, { value: 'PENDING', label: L('Pending', 'مستني') }, { value: 'PARTIALLY_PAID', label: L('Partially paid', 'مدفوع جزء') }, { value: 'OVERDUE', label: L('Overdue', 'متأخر') },
              ] },
              { key: 'enrollment', label: L('Enrollment', 'الحالة'), value: enrollmentFilter, onChange: (enrollment) => setF({ enrollment }), options: [
                { value: 'ACTIVE', label: L('Active', 'نشط') }, { value: 'SUSPENDED', label: L('Suspended', 'موقوف') }, { value: 'GRADUATED', label: L('Graduated', 'اتخرّج') }, { value: 'WITHDRAWN', label: L('Withdrawn', 'انسحب') }, { value: 'ON_LEAVE', label: L('On leave', 'في إجازة') },
              ] },
            ]}
            active={[campusFilter, classSectionFilter, feeStatusFilter, enrollmentFilter, sf.since, sf.nogroup].filter(Boolean).length}
            onReset={() => { resetSf(); setPage(1) }}
          />
        </div>

        {/* S322: cards on a phone, short table + side panel on a tablet, full table on a computer */}
        <div className="p-3 md:p-0">
        {picked.size > 0 && (
          <div data-testid="students-bulk-bar" className="sticky top-0 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm">
            <span className="font-medium text-indigo-900">{L(`${picked.size} ticked`, `${arCount(picked.size, AR_NOUN.student)} متعلّم عليهم`)}</span>
            <Link href={`/dashboard/bulk-messages?ids=${[...picked].slice(0, 300).join(',')}`} data-testid="students-bulk-message"
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">{L('💬 Message their families', '💬 ابعت رسالة لأهاليهم')}</Link>
            <button type="button" onClick={() => setPicked(new Set())} className="ms-auto text-indigo-700 underline">{L('Clear', 'شيل العلامات')}</button>
          </div>
        )}
        <DataList
          testId="students-list"
          loading={isLoading}
          rows={students}
          rowKey={(s) => s.id}
          empty={<ListEmpty failed={isError} onRetry={() => { void refetch() }} icon={ICONS.student} title={L('No students yet', 'لسه مفيش طلاب')} filtered={Object.values(sf).some(Boolean)} onClear={() => resetSf()}
            hint={L('Register the first student — or bring a list from Excel (Import).', 'سجّل أول طالب — أو هات القايمة من Excel (استيراد).')}
            action={canAdmit ? { label: L('Register a student', 'سجّل طالب'), href: '/dashboard/students/admission', icon: Plus } : null} />}
          columns={[
            ...(canBulk ? [{ key: 'pick', compact: true, hideInPanel: true, header: (
              <button type="button" data-testid="students-pick-all" aria-label={L('Tick all', 'علّم على الكل')} onClick={() => setPicked((p) => p.size >= (students?.length ?? 0) ? new Set() : new Set((students ?? []).map((x) => x.id)))}
                className={`h-5 w-5 rounded border ${picked.size && picked.size >= (students?.length ?? 0) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'} text-[11px] leading-none`}>{picked.size && picked.size >= (students?.length ?? 0) ? '✓' : ''}</button>
            ), cell: (student: (typeof students)[number]) => (
              <button type="button" data-testid="students-pick" aria-pressed={picked.has(student.id)} aria-label={L('Tick', 'علّم')} onClick={() => togglePick(student.id)}
                className={`h-5 w-5 rounded border ${picked.has(student.id) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'} text-[11px] leading-none`}>{picked.has(student.id) ? '✓' : ''}</button>
            ) }] : []),
            { key: 'name', compact: true, header: L('Student', 'الطالب'), cell: (student) => (
              <div className="flex items-center gap-3">
                {student.profilePicture ? (
                  <Thumb src={student.profilePicture} size={32} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  <div className="w-8 h-8 shrink-0 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm">
                    {student.firstName[0]}{student.lastName[0]}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 truncate">{student.firstName} {student.lastName}</p>
                  <p className="text-xs text-gray-400 truncate">{student.fatherName}</p>
                </div>
              </div>
            ) },
            { key: 'reg', header: L('Reg. #', 'رقم القيد'), className: 'font-mono text-xs', cell: (student) => student.registrationNumber },
            { key: 'groups', compact: true, header: L('Groups', 'الجروبات'), cell: (student) => (
              // one line only inside the tablet table (the whole name is in the side panel)
              <div title={formatSections(student) || undefined} className="text-sm text-gray-800 [[data-view=compact]_&]:max-w-[11rem] [[data-view=compact]_&]:truncate">{formatSections(student) || <span className="text-gray-400 text-xs">{L('Unassigned', 'مش في جروب')}</span>}</div>
            ) },
            { key: 'campus', header: L('Campus', 'الفرع'), cell: (student) => <span className="font-bold text-blue-600 text-xs">{student.campus.code}</span> },
            { key: 'status', compact: true, header: L('Status', 'الحالة'), cell: (student) => <StatusPill status={student.enrollmentStatus}>{enrollmentWord(student.enrollmentStatus)}</StatusPill> },
            { key: 'fee', compact: true, header: L('Fee', 'الدفع'), cell: (student) => <StatusPill status={student.feeStatus}>{feeWord(student.feeStatus)}</StatusPill> },
            { key: 'contact', header: L('Last contact', 'آخر تواصل'), className: 'text-xs text-gray-500', cell: (student) => student.lastContactAt ? (() => {
              const days = Math.floor((Date.now() - new Date(student.lastContactAt).getTime()) / 86_400_000)
              return <span className={days > 30 ? 'text-amber-700' : ''}>{days === 0 ? L('today', 'النهارده') : `${L('', 'من')} ${L(`${days} day(s) ago`, arCount(days, AR_NOUN.day))}`.trim()}</span>
            })() : <span className="text-gray-300">{L('never', 'ولا مرة')}</span> },
            { key: 'actions', hideInPanel: true, align: 'end', header: L('Actions', 'إجراءات'), cell: (student) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" className="text-blue-600 text-xs" onClick={() => setSelectedStudentId(student.id)}>
                  {L('View →', 'عرض ←')}
                </Button>
                <Link href={`/dashboard/students/${student.id}`}>
                  <Button variant="ghost" size="sm" className="text-xs">{L('Profile', 'الملف')}</Button>
                </Link>
                {canManage && student.enrollmentStatus !== 'SUSPENDED' && (
                  <Button variant="ghost" size="sm" className="text-red-600 p-2 h-8 w-8" aria-label={L('Suspend', 'إيقاف')}
                    disabled={suspendingId === student.id} onClick={() => handleSuspend(student)}>
                    <UserX className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            ) },
          ]}
          panelTitle={(student) => `${student.firstName} ${student.lastName}`}
          panelActions={(student) => (
            <>
              <Link href={`/dashboard/students/${student.id}`} className="flex-1"><Button className="h-11 w-full">{L('Open profile', 'افتح الملف')}</Button></Link>
              <Button variant="outline" className="h-11 flex-1" onClick={() => setSelectedStudentId(student.id)}>{L('Quick View', 'نظرة سريعة')}</Button>
              {canManage && student.enrollmentStatus !== 'SUSPENDED' && (
                <Button variant="outline" className="h-11 gap-1 border-red-200 text-red-600" disabled={suspendingId === student.id} onClick={() => handleSuspend(student)}>
                  <UserX className="h-4 w-4" /> {L('Suspend', 'إيقاف')}
                </Button>
              )}
            </>
          )}
          card={(student) => (
              <div className="rounded-xl border border-slate-100 bg-white p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {student.profilePicture ? (
                      <Thumb src={student.profilePicture} size={40} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm shrink-0">
                        {student.firstName[0]}{student.lastName[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 text-sm truncate">{student.firstName} {student.lastName}</p>
                      <p className="text-xs text-gray-400 truncate">{student.fatherName}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <StatusPill status={student.enrollmentStatus}>{enrollmentWord(student.enrollmentStatus)}</StatusPill>
                    <StatusPill status={student.feeStatus}>{feeWord(student.feeStatus)}</StatusPill>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/80 p-2.5 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-gray-400 text-[10px] block uppercase">{L('Reg No', 'رقم القيد')}</span>
                    <span className="font-mono text-gray-800 font-medium">{student.registrationNumber}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 text-[10px] block uppercase">{L('Class / Section', 'الجروب')}</span>
                    <span className="font-medium text-gray-800 truncate block">
                      {formatSections(student) || L('Unassigned', 'مش في جروب')}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 text-[10px] block uppercase">{L('Campus', 'الفرع')}</span>
                    <span className="font-bold text-blue-600">{student.campus.code}</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button variant="outline" size="sm" className="h-9 text-xs text-blue-600 border-blue-200" onClick={() => setSelectedStudentId(student.id)}>
                    {L('Quick View', 'نظرة سريعة')}
                  </Button>
                  <Link href={`/dashboard/students/${student.id}`}>
                    <Button variant="outline" size="sm" className="h-9 text-xs">{L('Profile', 'الملف')}</Button>
                  </Link>
                  {canManage && student.enrollmentStatus !== 'SUSPENDED' && (
                    <Button variant="ghost" size="sm" className="text-red-600 h-9 w-9 p-0" aria-label={L('Suspend', 'إيقاف')}
                      disabled={suspendingId === student.id} onClick={() => handleSuspend(student)}>
                      <UserX className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
          )}
        />
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 border-t bg-gray-50 gap-2.5">
            <p className="text-xs sm:text-sm text-gray-500">
              {((page - 1) * limit) + 1}–{Math.min(page * limit, pagination.total)} {L('of', 'من')} {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <Button aria-label={L('Previous', 'اللي قبله')} variant="outline" size="sm" className="h-8 w-8 p-0" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </Button>
              <span className="text-xs sm:text-sm font-medium px-2">{page} / {pagination.totalPages}</span>
              <Button aria-label={L('Next', 'اللي بعده')} variant="outline" size="sm" className="h-8 w-8 p-0" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <StudentQuickViewDialog
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
        canEdit={canManage}
      />
    </PageFrame>
  )
}
