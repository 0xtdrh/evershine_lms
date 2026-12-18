'use client'

import { FilterBar } from '@/components/ui/filter-bar'
import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Thumb } from '@/components/ui/thumb'
import { ask } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Plus, ChevronLeft, ChevronRight, Users, Phone, Mail, Trash2, MapPin, FileText, UserX, MoreHorizontal } from 'lucide-react'
import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from 'next-auth/react'
import { AccessDenied } from '@/components/AccessDenied'
import { notify } from '@/lib/notify'
// S445: the PDF library (jsPDF + html2canvas, ~100 KB) loads only when a PDF is made, not with the page
import { motion } from 'framer-motion'
import { fadeUp, staggerContainer } from '@/lib/animations'
import { EmptyState } from '@/components/shared/empty-state'
import { useMemo } from 'react'
import { designationLabel } from '@/lib/i18n/designations'
import { getDesignationBadge } from '@/lib/constants/staff-designations'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { egp } from '@/lib/i18n/money'
import { useUrlSearch } from '@/hooks/use-url-search'
import { useSearchParams } from 'next/navigation'
import { TeacherAccessSettings } from '@/components/teachers/TeacherAccessSettings'

interface Teacher {
  id: string
  employeeId: string
  firstName: string
  lastName: string
  designation: string
  specialization?: string
  /** S1118: set = a partner body's own teacher (never paid by TechNova) */
  partnerId?: string | null
  qualification: string
  experienceYears: number
  phoneNumber: string
  email: string
  profilePicture?: string
  isActive: boolean
  joiningDate: string
  campus: { id: string; name: string; code: string }
  batch?: { id: string; name: string }
  house?: { id: string; name: string }
}

export default function TeachersPage() {
  useI18n() // re-render on a language switch
  const [search, setSearch] = useUrlSearch()
  // S997: opened from «no qualified instructor» on the waiting list
  const qualify = useSearchParams().get('qualify') === '1'
  const [page, setPage] = useState(1)
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null)
  const [deletingTeacherId, setDeletingTeacherId] = useState<string | null>(null)

  const { data: session, status } = useSession()
  const queryClient = useQueryClient()
  const role = session?.user?.role as string | undefined
  const { can } = useMyPermissions()
  const canAdd = can('teachers', 'create') // same permission as POST /api/teachers
  const canViewTeachers = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'BRANCH_MANAGER' || role === 'SECRETARY'
  const limit = 20

  const handleDelete = async (id: string, name: string) => {
    if (!(await ask(L(`Stop ${name}'s file? The sign-in closes; the records stay.`, `توقّف ملف ${name}؟ الدخول هيتقفل، والسجلات هتفضل.`)))) return
    setDeletingTeacherId(id)
    try {
      await fetchApi(`/api/teachers/${id}`, { method: 'DELETE' })
      notify.success(L(`${name}: stopped`, `${name}: اتوقف`))
      queryClient.invalidateQueries({ queryKey: ['teachers'] })
    } catch (err: any) {
      notify.error(L('Failed to deactivate staff member', 'إيقاف الموظف فشل'), { description: err.message })
    } finally {
      setDeletingTeacherId(null)
    }
  }

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('limit', String(limit))
  if (search) params.set('search', search)

  const { data, isLoading } = useQuery({
    queryKey: ['teachers', page, search],
    queryFn: () => fetchPaginatedApi<Teacher>(`/api/teachers?${params.toString()}`),
    staleTime: 30_000,
    enabled: canViewTeachers,
  })

  const teachers = data?.data ?? []
  const pagination = data?.pagination

  // Route guard: only SUPER_ADMIN and ADMIN can manage staff records
  if (status === 'loading') return null
  if (!canViewTeachers) {
    return (
      <AccessDenied
        title={L('Staff Directory Restricted', 'دليل الموظفين مقفول')}
        message="The staff directory is restricted to administrators. You can view your own profile from the Staff HR Portal."
      />
    )
  }

  return (
    <PageFrame phoneBar={canAdd}>
      {/* screens (owner 5/12): the same frame as every list — title, main action, the rest under «⋯» */}
      <PageHeader
        icon={ICONS.instructor}
        title={L('Staff Directory', 'دليل المدربين')}
        help={pagination ? L(`${pagination.total.toLocaleString('en-US')} staff members · their places, groups and pay`, `${arCount(pagination.total, AR_NOUN.staff)} · أماكنهم وجروباتهم وحسابهم`) : undefined}
        primary={{ label: L('Add instructor', 'ضيف مدرب'), href: '/dashboard/teachers/new', icon: Plus, hidden: !canAdd }}
        more={[
          { label: L('Add a secretary / branch manager / admin / marketing', 'ضيف سكرتارية / مدير فرع / إداري / تسويق'), href: '/dashboard/settings?tab=admins&add=1', hidden: role !== 'SUPER_ADMIN' },
          { label: L('Add an accountant', 'ضيف محاسب'), href: '/dashboard/admin/credential-management#accountant', hidden: role !== 'SUPER_ADMIN' },
          { label: L('All staff', 'كل الموظفين'), href: '/dashboard/staff' },
        ]}
      />
      {qualify && (
        <p data-testid="qualify-hint" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {L('To qualify an instructor for a level: open «⋯» next to the instructor → «Capabilities» → add the track, course or level.', 'علشان تأهّل مدرب لمستوى: افتح «⋯» جنب المدرب ← «المؤهلات» ← ضيف التراك أو الكورس أو المستوى.')}
        </p>
      )}
      <div className="print:hidden"><DataExchangeButtons dataset="instructors" /></div>
      {(role === 'SUPER_ADMIN' || role === 'ADMIN') && <TeacherAccessSettings />}

      <motion.div variants={fadeUp(0.2)} className="bg-white rounded-2xl border border-slate-200/60 shadow-soft-md overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50">
          {/* S319: the same filter bar as every list */}
          <FilterBar search={{ value: search, onChange: (v) => { setSearch(v); setPage(1) }, placeholder: L('Search name, employee ID, specialization...', 'دوّر بالاسم، الرقم الوظيفي، التخصص...') }} />
        </div>

        <div className="relative w-full overflow-x-auto min-h-[400px]">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50">
                <TableHead>{L('Staff Member', 'الموظف')}</TableHead>
                <TableHead>{L('Employee ID', 'الرقم الوظيفي')}</TableHead>
                <TableHead>{L('Designation', 'الوظيفة')}</TableHead>
                <TableHead>{L('Campus', 'الفرع')}</TableHead>
                <TableHead>{L('Qualification', 'المؤهل')}</TableHead>
                <TableHead>{L('Experience', 'الخبرة')}</TableHead>
                <TableHead>{L('Status', 'الحالة')}</TableHead>
                <TableHead className="text-right">{L('Action', 'إجراء')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 8 }).map((__, j) => (
                      <TableCell key={j}><Skeleton className="h-4 w-16" /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : teachers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-64">
                    <EmptyState 
                      icon={UserX}
                      title={L('No staff members found', 'مفيش موظفين')}
                      description={search ? L('Try adjusting your search criteria.', 'جرّب تغيّر البحث.') : L('There are no staff members registered in the system yet.', 'لسه مفيش موظفين متسجلين.')}
                    />
                  </TableCell>
                </TableRow>
              ) : (
                teachers.map((t) => (
                  <TableRow key={t.id} className="hover:bg-slate-50/80 transition-colors group">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {t.profilePicture ? (
                          <Thumb src={t.profilePicture} size={36} alt={t.firstName} className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-sm flex-shrink-0">
                            {t.firstName[0]}{t.lastName[0]}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-gray-900">{t.firstName} {t.lastName}{t.partnerId && <span className="ms-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-normal text-amber-800" title={L('Teaches only her school’s groups; not paid by TechNova', 'بتدرّس في جروبات مدرستها بس، ومش بتاخد أجر من TechNova')}>{L('School teacher', 'مدرّسة جهة')}</span>}</p>
                          {t.specialization && <p className="text-xs text-gray-400 truncate">{t.specialization}</p>}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-gray-600">{t.employeeId}</TableCell>
                    <TableCell className="text-sm">
                      {(() => {
                        const badge = getDesignationBadge(t.designation)
                        return (
                          <span className={`inline-flex text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}>
                            {designationLabel(t.designation)}
                          </span>
                        )
                      })()}
                    </TableCell>
                    <TableCell>
                      <span className="text-xs font-bold text-blue-600" title={t.campus.code}>{t.campus.name}</span>
                    </TableCell>
                    <TableCell className="text-sm text-gray-600">{t.qualification}</TableCell>
                    <TableCell className="text-sm">{L(`${t.experienceYears}y`, arCount(t.experienceYears, AR_NOUN.year))}</TableCell>
                    <TableCell>
                      <span className={`inline-flex text-xs px-2 py-0.5 rounded-full font-medium ${t.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {t.isActive ? L('Active', 'شغال') : L('Suspended', 'موقوف')}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-xs text-blue-600 hover:bg-blue-50"
                          onClick={() => setSelectedTeacherId(t.id)}
                        >
                          {L('View →', 'عرض ←')}
                        </Button>
                        {can('teachers', 'delete') && (
                          <Button aria-label={L('Delete', 'امسح')}
                            variant="ghost"
                            size="sm"
                            className="text-xs text-destructive hover:bg-destructive/10 p-2 h-8 w-8"
                            disabled={deletingTeacherId === t.id}
                            onClick={() => handleDelete(t.id, `${t.firstName} ${t.lastName}`)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50">
            <p className="text-sm text-slate-500 font-medium">
              {L('Showing', 'عرض')} {((page - 1) * limit) + 1}–{Math.min(page * limit, pagination.total)} {L('of', 'من')} {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <Button aria-label={L('Previous', 'اللي قبله')} variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="h-8 w-8 p-0 border-slate-200">
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </Button>
              <span className="text-sm font-semibold px-2">{page} / {pagination.totalPages}</span>
              <Button aria-label={L('Next', 'اللي بعده')} variant="outline" size="sm" onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))} disabled={page >= pagination.totalPages} className="h-8 w-8 p-0 border-slate-200">
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}
      </motion.div>

      <TeacherDetailsDialog 
        teacherId={selectedTeacherId} 
        onClose={() => setSelectedTeacherId(null)} 
      />
    </PageFrame>
  )
}

function TeacherDetailsDialog({ teacherId, onClose }: { teacherId: string | null; onClose: () => void }) {
  const [exportingPdf, setExportingPdf] = useState(false)
  const { can } = useMyPermissions()
  const { data: teacherRaw, isLoading } = useQuery({
    queryKey: ['teacher-detail', teacherId],
    queryFn: () => fetchApi<any>(`/api/teachers/${teacherId}`),
    enabled: !!teacherId,
  })

  const teacher = teacherRaw?.data ?? teacherRaw

  const handleExportPDF = async () => {
    if (!teacher) return
    setExportingPdf(true)
    try {
      await (await import('@/lib/pdf')).generateTeacherProfile({
        employeeId: teacher.employeeId,
        firstName: teacher.firstName,
        lastName: teacher.lastName,
        designation: teacher.designation,
        specialization: teacher.specialization,
        qualification: teacher.qualification,
        experienceYears: teacher.experienceYears,
        phoneNumber: teacher.phoneNumber,
        email: teacher.email,
        cnic: teacher.cnic,
        emergencyContact: teacher.emergencyContact,
        address: teacher.address,
        city: teacher.city,
        monthlySalary: teacher.monthlySalary,
        joiningDate: teacher.joiningDate,
        isActive: teacher.isActive,
        campusName: teacher.campus?.name,
        batchName: undefined, // batches / houses are switched off
        houseName: undefined,
        classes: teacher.classes,
        photo: teacher.profilePicture,
      })
      notify.success(L('PDF Profile downloaded successfully', 'ملف الـ PDF اتنزّل'))
    } catch (err: any) {
      notify.error(L('Failed to generate profile PDF', 'عمل الـ PDF فشل'), { description: err.message })
    } finally {
      setExportingPdf(false)
    }
  }

  return (
    <Dialog open={!!teacherId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto p-6 rounded-xl border shadow-lg bg-white">
        <DialogHeader className="pb-4 border-b flex flex-row items-center justify-between gap-4">
          <div>
            <DialogTitle className="text-lg font-black text-gray-900">{L('Staff Profile Detail', 'ملف الموظف')}</DialogTitle>
            <DialogDescription className="text-xs text-gray-500">{L('Official staff record for TechNova.', 'السجل الرسمي للموظف في TechNova.')}</DialogDescription>
          </div>
          {!isLoading && teacher && (
            <div className="flex gap-2 flex-shrink-0 flex-wrap">
              <Link href={`/dashboard/teachers/${teacher.id}/edit`}>
                <Button size="sm" variant="outline" className="text-xs h-8 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold px-3">
                  {L('Edit Profile', 'عدّل الملف')}
                </Button>
              </Link>
              <Link href={`/dashboard/teachers/${teacher.id}/attendance`}>
                <Button size="sm" variant="outline" className="text-xs h-8 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold px-3">
                  {L('Attendance', 'الحضور')}
                </Button>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost" className="text-xs h-8 px-2 gap-1"><MoreHorizontal className="w-4 h-4" />{L('More', 'المزيد')}</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {can('salaries', 'read') && <DropdownMenuItem asChild><Link href={`/dashboard/teachers/${teacher.id}/compensation`}>{L('Pay rule', 'قاعدة الأجر')}</Link></DropdownMenuItem>}
                  <DropdownMenuItem asChild><Link href={`/dashboard/teachers/${teacher.id}/work-hours`}>{L('Working hours', 'ساعات العمل')}</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href={`/dashboard/teachers/${teacher.id}/capabilities`}>{L('Capabilities', 'المؤهلات')}</Link></DropdownMenuItem>
                  <DropdownMenuItem disabled={exportingPdf} onClick={handleExportPDF}><FileText className="w-3.5 h-3.5 me-2" />{exportingPdf ? L('Exporting…', 'بيتعمل…') : L('Profile PDF', 'الملف PDF')}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </DialogHeader>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-gray-500 font-medium">{L('Fetching complete staff profile...', 'بيحمّل ملف الموظف...')}</p>
          </div>
        ) : !teacher ? (
          <p className="py-6 text-center text-sm text-gray-400">{L('Staff profile not found', 'ملف الموظف مش موجود')}</p>
        ) : (
          <div className="space-y-6 pt-4 text-gray-700">
            {/* Header info */}
            <div className="flex flex-col sm:flex-row items-center gap-5 bg-gray-50 p-4 rounded-xl border border-gray-100">
              {teacher.profilePicture ? (
                <img 
                  src={teacher.profilePicture} 
                  alt={teacher.firstName} 
                  className="w-20 h-20 rounded-xl object-cover border border-gray-200 shadow-sm flex-shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-blue-100 flex items-center justify-center text-blue-700 font-black text-2xl shadow-sm flex-shrink-0">
                  {teacher.firstName?.[0] || '?'}{teacher.lastName?.[0] || ''}
                </div>
              )}
              <div className="text-center sm:text-left min-w-0">
                <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                  <h3 className="text-lg font-black text-gray-900">{teacher.firstName} {teacher.lastName}</h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${teacher.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {teacher.isActive ? L('Active', 'شغال') : L('Suspended', 'موقوف')}
                  </span>
                </div>
                <p className="text-xs text-gray-500 font-semibold">{designationLabel(teacher.designation)}{teacher.specialization ? ` • ${teacher.specialization}` : ''} • {teacher.campus?.name}</p>
                <p className="text-[10px] font-mono text-gray-400 mt-1">{L('Employee ID:', 'الرقم الوظيفي:')} {teacher.employeeId}</p>
              </div>
            </div>

            {/* owner 21/11: the instructor's real groups (the old template classes are gone from here) */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-900 tracking-wider">{L('Groups', 'الجروبات')} ({teacher.groups?.length ?? 0})</h4>
              <div className="flex flex-wrap gap-1.5">
                {teacher.groups?.length ? teacher.groups.map((g: { id: string; name: string; campus: string }) => (
                  <Link key={g.id} href={`/dashboard/groups?group=${g.id}`} className="inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded bg-blue-50 text-blue-700 border border-blue-100 hover:bg-blue-100">
                    {g.name}{g.campus && g.campus !== teacher.campus?.name ? <span className="ms-1 text-amber-600">· {g.campus}</span> : null}
                  </Link>
                )) : <span className="text-xs text-gray-400 font-medium">{L('No active groups', 'مفيش جروبات شغالة')}</span>}
              </div>
            </div>

            {/* Contact & Personal details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-900 tracking-wider">{L('Contact & Personal Details', 'التواصل والبيانات الشخصية')}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 p-3 rounded-lg border border-gray-100 text-xs">
                <div>
                  <span className="text-gray-500 block font-medium">{L('Phone Number', 'التليفون')}</span>
                  <span className="font-bold text-gray-800">{teacher.phoneNumber}</span>
                </div>
                <div>
                  <span className="text-gray-500 block font-medium">{L('Email Address', 'الإيميل')}</span>
                  <span className="font-bold text-gray-800">{teacher.email}</span>
                </div>
                {teacher.cnic && (
                  <div>
                    <span className="text-gray-500 block font-medium">{L('CNIC Number', 'الرقم القومي')}</span>
                    <span className="font-bold text-gray-800">{teacher.cnic}</span>
                  </div>
                )}
                {teacher.emergencyContact && (
                  <div>
                    <span className="text-gray-500 block font-medium">{L('Emergency Contact', 'رقم الطوارئ')}</span>
                    <span className="font-bold text-gray-800">{teacher.emergencyContact}</span>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <span className="text-gray-500 block font-medium">{L('Address', 'العنوان')}</span>
                  <span className="font-bold text-gray-800">{[teacher.address, teacher.city].filter(Boolean).join('، ') || '—'}</span>
                </div>
              </div>
            </div>

            {/* Professional & Salary */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-900 tracking-wider">{L('Professional & Financial Details', 'البيانات المهنية والمالية')}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg border border-gray-100 text-xs">
                <div>
                  <span className="text-gray-500 block font-medium">{L('Qualification', 'المؤهل')}</span>
                  <span className="font-bold text-gray-800 truncate block">{teacher.qualification}</span>
                </div>
                <div>
                  <span className="text-gray-500 block font-medium">{L('Experience', 'الخبرة')}</span>
                  <span className="font-bold text-gray-800">{teacher.experienceYears} {L('Years', 'سنين')}</span>
                </div>
                {Number(teacher.monthlySalary) > 0 && (
                  <div>
                    <span className="text-gray-500 block font-medium">{L('Monthly Salary', 'المرتب الشهري')}</span>
                    <span className="font-bold text-gray-800">{egp(Number(teacher.monthlySalary))}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
