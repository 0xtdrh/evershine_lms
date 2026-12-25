'use client'
import { askText } from '@/components/ui/confirm-dialog'

/**
 * Landing Page Leads Hub — Unified management for all three landing page data tracks:
 * 1. Visitor Inquiries (contact form)
 * 2. Student Admissions (existing AdmissionRequest)
 * 3. Staff Applications (new StaffApplicationRequest)
 *
 * Three-tab layout with status-filtered views, inline actions, and Excel export.
 * Who: admissions:read (the APIs check it); the Excel of the requests is for the admins.
 */

import { useState, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchPaginatedApi, fetchApi } from '@/lib/api-client'
import {
  Inbox,
  GraduationCap,
  Briefcase,
  Download,
  Search,
  Eye,
  CheckCircle,
  XCircle,
  MessageSquare,
  Calendar,
  Loader2,
  Ban,
  Pause,
  RotateCcw,
} from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { notify } from '@/lib/notify'
import { KIND_LABEL, REQUEST_KINDS, type RequestKind } from '@/lib/site/request-rules'
import { useMyPermissions } from '@/hooks/use-my-permissions'

// ── Types ────────────────────────────────────────────────────────────────────

interface Inquiry {
  id: string
  name: string
  phone: string
  email: string | null
  message: string
  source: string
  status: string
  adminReply: string | null
  createdAt: string
  kind: string | null
  organisation: string | null
  topic: string | null
  page: string | null
  partnerId: string | null
}

interface StaffApp {
  id: string
  fullName: string
  cnic: string
  phone: string
  email: string
  applicantType: string
  qualification: string
  specialization: string
  experienceYears: number
  preferredShift: string | null
  status: string
  interviewDate: string | null
  createdAt: string
}

interface LeadCounts {
  inquiries: number
  admissions: number
  staffApplications: number
}

/** Names of the statuses and job kinds (the stored codes stay as they are). */
const statusName = (s: string) => ({
  ALL: L('All statuses', 'كل الحالات'), NEW: L('New', 'جديد'), PENDING: L('Waiting', 'مستني'), SEEN: L('Seen', 'اتقرا'), UNDER_REVIEW: L('Under review', 'بيتراجع'),
  REPLIED: L('Replied', 'اترد عليه'), INTERVIEW_SCHEDULED: L('Interview set', 'ليه مقابلة'), RESOLVED: L('Done', 'خلص'), APPROVED: L('Accepted', 'اتقبل'),
  DECLINED: L('Declined', 'اترفض'), SPAM: L('Spam', 'سبام'), ON_HOLD: L('On hold', 'متأجل'),
} as Record<string, string>)[s] ?? s.replace(/_/g, ' ')
const typeName = (t: string) => ({ TEACHER: L('Instructor', 'مدرب'), ACCOUNTANT: L('Accountant', 'محاسب'), ADMIN_STAFF: L('Admin', 'إداري') } as Record<string, string>)[t] ?? t
const dayOf = (iso: string, ar: boolean) => new Date(iso).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })

// ── Status Badge Component ───────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    NEW: 'bg-amber-100 text-amber-800',
    PENDING: 'bg-amber-100 text-amber-800',
    SEEN: 'bg-blue-100 text-blue-800',
    UNDER_REVIEW: 'bg-blue-100 text-blue-800',
    REPLIED: 'bg-indigo-100 text-indigo-800',
    INTERVIEW_SCHEDULED: 'bg-purple-100 text-purple-800',
    RESOLVED: 'bg-green-100 text-green-800',
    APPROVED: 'bg-green-100 text-green-800',
    DECLINED: 'bg-red-100 text-red-800',
    SPAM: 'bg-gray-100 text-gray-800',
    ON_HOLD: 'bg-gray-100 text-gray-600',
  }
  const label = statusName(status)
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${colors[status] || 'bg-gray-100 text-gray-600'}`}>
      {label}
    </span>
  )
}

// ── Type Badge for Staff ─────────────────────────────────────────────────────

function TypeBadge({ type }: { type: string }) {
  const colors: Record<string, string> = {
    TEACHER: 'bg-emerald-100 text-emerald-800',
    ACCOUNTANT: 'bg-teal-100 text-teal-800',
    ADMIN_STAFF: 'bg-indigo-100 text-indigo-800',
  }
  const label = typeName(type)
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${colors[type] || 'bg-gray-100 text-gray-600'}`}>
      {label}
    </span>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

type Tab = 'inquiries' | 'admissions' | 'staff'

export default function LeadsPage() {
  useI18n() // re-render on a language switch
  const { can, role } = useMyPermissions()
  const [activeTab, setActiveTab] = useState<Tab>('inquiries')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [page, setPage] = useState(1)

  // Badge counts for tab headers
  const { data: counts } = useQuery({
    queryKey: ['lead-counts'],
    queryFn: () => fetchApi<LeadCounts>('/api/dashboard/lead-counts'),
    refetchInterval: 30000,
  })

  // Reset filters on tab change
  const handleTabChange = useCallback((tab: Tab) => {
    setActiveTab(tab)
    setStatusFilter('ALL')
    setSearchQuery('')
    setPage(1)
  }, [])

  const tabs = [
    {
      id: 'inquiries' as Tab,
      label: L('Requests', 'الاستفسارات'),
      icon: Inbox,
      count: counts?.inquiries ?? 0,
      statuses: ['ALL', 'NEW', 'SEEN', 'REPLIED', 'RESOLVED', 'SPAM'],
    },
    {
      id: 'admissions' as Tab,
      label: L('Admissions', 'طلبات الالتحاق'),
      icon: GraduationCap,
      count: counts?.admissions ?? 0,
      statuses: ['ALL', 'PENDING', 'APPROVED', 'DECLINED'],
    },
  ]

  const currentTab = tabs.find(t => t.id === activeTab)!

  // The Excel button only for who the file really opens for (the front desk has no export, owner 23/11)
  const mayExport = activeTab === 'admissions' ? can('admissions', 'export') : ['SUPER_ADMIN', 'ADMIN'].includes(role ?? '')

  // Export URL builder
  const getExportUrl = () => {
    const params = new URLSearchParams()
    if (statusFilter !== 'ALL') params.set('status', statusFilter)
    if (activeTab === 'inquiries') return `/api/landing/inquiries/export?${params}`
    if (activeTab === 'admissions') return `/api/admissions/export?${params}`
    return `/api/staff-applications/export?${params}`
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{L('Landing Page Leads', 'طلبات الموقع')}</h1>
          <p className="text-sm text-gray-500 mt-1">{L('Manage inquiries, student admissions, and staff applications from the landing page.', 'استفسارات الموقع وطلبات التسجيل وطلبات التوظيف.')}</p>
        </div>
        {mayExport && <a
          href={getExportUrl()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
        >
          <Download className="w-4 h-4" />
          {L('Download Excel', 'نزّل Excel')}
        </a>}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all ${
              activeTab === tab.id
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span>{tab.label}</span>
            {tab.count > 0 && (
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                activeTab === tab.id ? 'bg-blue-100 text-blue-700' : 'bg-gray-200 text-gray-600'
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
            placeholder={L('Search by name, email, phone, CNIC...', 'دوّر بالاسم، الإيميل، التليفون، الرقم القومي...')}
            className="w-full ps-9 pe-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}
          className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
        >
          {currentTab.statuses.map((s) => (
            <option key={s} value={s}>{statusName(s)}</option>
          ))}
        </select>
      </div>

      {/* Content */}
      {activeTab === 'inquiries' && (
        <InquiriesTable searchQuery={searchQuery} statusFilter={statusFilter} page={page} setPage={setPage} />
      )}
      {activeTab === 'admissions' && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 text-center text-gray-500">
          <GraduationCap className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p className="font-semibold">{L('Student Admissions', 'طلبات التسجيل')}</p>
          <p className="text-sm mt-1">{L('Admissions are managed from the', 'طلبات التسجيل بتتدار من')} <a href="/dashboard/admissions" className="text-blue-600 hover:underline font-medium">{L('Admissions page', 'صفحة التسجيل')}</a>{mayExport && L('. Use the Download Excel button above to export all admission data.', '. استخدم زرار «نزّل Excel» علشان تصدّر كل البيانات.')}</p>
        </div>
      )}
      {activeTab === 'staff' && (
        <StaffTable searchQuery={searchQuery} statusFilter={statusFilter} page={page} setPage={setPage} />
      )}
    </div>
  )
}

// ── Inquiries Table ──────────────────────────────────────────────────────────

function InquiriesTable({ searchQuery, statusFilter, page, setPage }: {
  searchQuery: string; statusFilter: string; page: number; setPage: (p: number) => void
}) {
  const { locale } = useI18n()
  const { can } = useMyPermissions()
  const [kind, setKind] = useState('ALL')
  const [open, setOpen] = useState<Inquiry | null>(null)
  const params = new URLSearchParams({ page: String(page), limit: '20' })
  if (statusFilter !== 'ALL') params.set('status', statusFilter)
  if (searchQuery) params.set('q', searchQuery)
  if (kind !== 'ALL') params.set('kind', kind)

  const makePartner = async (id: string) => {
    const res = await fetch(`/api/landing/inquiries/${id}/partner`, { method: 'POST' })
    const json = await res.json().catch(() => null)
    if (!res.ok || !json?.success) { notify.error(json?.error?.message ?? L('Could not create the partner', 'معرفتش أعمل الشريك')); return }
    notify.success(json.data.existing ? L('Linked to the partner that already exists', 'اتربط بالشريك الموجود') : L('Possible partner created (stopped until a deal)', 'اتعمل شريك محتمل (موقوف لحد ما نتفق)'))
    refetch()
  }
  const waLink = (phone: string) => `https://wa.me/${phone.startsWith('+') ? phone.slice(1) : phone.startsWith('0') ? `2${phone}` : phone}`
  const kindName = (k: string | null) => (k && k in KIND_LABEL ? (locale === 'ar' ? KIND_LABEL[k as RequestKind].ar : KIND_LABEL[k as RequestKind].en) : L('Old contact form', 'فورم التواصل القديم'))

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['inquiries', page, statusFilter, searchQuery, kind],
    queryFn: () => fetchPaginatedApi<Inquiry>(`/api/landing/inquiries?${params}`),
  })

  const inquiries = data?.data ?? []
  const totalPages = data?.pagination?.totalPages ?? 1

  // opening a request shows the whole message and marks it as seen
  const openOne = async (inq: Inquiry) => {
    setOpen(inq)
    if (inq.status === 'NEW') await fetchApi(`/api/landing/inquiries/${inq.id}`).then(() => refetch()).catch(() => {})
  }

  const handleAction = async (id: string, action: string, replyText?: string) => {
    try {
      await fetchApi(`/api/landing/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ action, replyText }) })
      setOpen(null)
      refetch()
    } catch (e) { notify.error((e as Error).message) }
  }

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
  }

  const kindFilter = (
    <div className="flex flex-wrap gap-1.5 mb-3">
      {(['ALL', ...REQUEST_KINDS, 'OLD'] as string[]).map((k) => (
        <button key={k} type="button" onClick={() => { setKind(k); setPage(1) }} className={`rounded-full border px-3 py-1 text-xs font-semibold ${kind === k ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
          {k === 'ALL' ? L('All', 'الكل') : kindName(k === 'OLD' ? null : k)}
        </button>
      ))}
    </div>
  )

  if (inquiries.length === 0) {
    return (<>{kindFilter}
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-500">
        <Inbox className="w-12 h-12 mx-auto mb-3 text-gray-300" />
        <p className="font-semibold">{L('No inquiries found', 'مفيش استفسارات')}</p>
        <p className="text-sm mt-1">{L('Visitor inquiries from the contact form will appear here.', 'استفسارات الزوار من فورم التواصل هتظهر هنا.')}</p>
      </div></>
    )
  }

  return (<>{kindFilter}
    <BottomSheet open={!!open} onClose={() => setOpen(null)} title={open?.name}>
      {open && (
        <div className="space-y-3 text-sm text-gray-700">
          <p className="font-semibold text-sky-800">{kindName(open.kind)}{open.topic ? ` · ${open.topic}` : ''}</p>
          {open.organisation && <p>{open.organisation}</p>}
          <p className="whitespace-pre-wrap rounded-xl bg-gray-50 p-3">{open.message || L('No message.', 'من غير رسالة.')}</p>
          <p className="text-xs text-gray-500">{dayOf(open.createdAt, locale === 'ar')}{open.email ? ` · ${open.email}` : ''}</p>
          <div className="grid grid-cols-2 gap-2">
            <a href={waLink(open.phone)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center rounded-xl bg-green-600 font-semibold text-white">{L('WhatsApp', 'واتساب')}</a>
            <a href={`tel:${open.phone}`} className="flex min-h-11 items-center justify-center rounded-xl border border-gray-200 font-semibold" dir="ltr">{open.phone}</a>
            <a href={`/dashboard/crm?q=${open.phone.replace(/\D/g, '').slice(-10)}`} className="flex min-h-11 items-center justify-center rounded-xl border border-gray-200 font-semibold">{L('Customer file', 'ملف العميل')}</a>
            {open.status !== 'RESOLVED' && open.status !== 'SPAM' && <button type="button" onClick={() => handleAction(open.id, 'resolve')} className="min-h-11 rounded-xl border border-gray-200 font-semibold">{L('Done', 'خلص')}</button>}
          </div>
        </div>
      )}
    </BottomSheet>
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="tn-rows-as-cards w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Name', 'الاسم')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Request', 'الطلب')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Phone', 'التليفون')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600 hidden md:table-cell">{L('Message', 'الرسالة')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Status', 'الحالة')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Date', 'التاريخ')}</th>
              <th className="text-end px-4 py-3 font-semibold text-gray-600">{L('Actions', 'إجراءات')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {inquiries.map((inq) => (
              <tr key={inq.id} className="hover:bg-gray-50/50">
                <td className="px-4 py-3">
                  <button type="button" onClick={() => openOne(inq)} className="text-start font-medium text-blue-700 hover:underline">{inq.name}</button>
                  {inq.organisation && <p className="text-xs font-semibold text-gray-700">{inq.organisation}</p>}
                  {inq.email && <p className="text-xs text-gray-500">{inq.email}</p>}
                </td>
                <td className="px-4 py-3">
                  <span className="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">{kindName(inq.kind)}</span>
                  {inq.topic && <p className="mt-1 text-xs text-gray-600">{inq.topic}</p>}
                  {inq.page && <p className="text-[11px] text-gray-400">{L('from', 'من')}: {inq.page}</p>}
                </td>
                <td className="px-4 py-3 text-gray-700">
                  <a href={`tel:${inq.phone}`} className="hover:text-blue-600">{inq.phone}</a>
                </td>
                <td className="px-4 py-3 text-gray-600 hidden md:table-cell max-w-[200px] truncate">{inq.message}</td>
                <td className="px-4 py-3"><StatusBadge status={inq.status} /></td>
                <td className="px-4 py-3 text-gray-500 text-xs">{dayOf(inq.createdAt, locale === 'ar')}</td>
                <td className="px-4 py-3 text-end">
                  <div className="flex items-center justify-end gap-1">
                    <a href={waLink(inq.phone)} target="_blank" rel="noopener noreferrer" className="rounded-md px-2 py-1 text-xs font-semibold text-green-700 hover:bg-green-50" title={L('Reply on WhatsApp', 'رد على الواتساب')}>{L('WhatsApp', 'واتساب')}</a>
                    {inq.partnerId ? (
                      <a href={`/dashboard/partners/${inq.partnerId}`} className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{L('Partner', 'الشريك')}</a>
                    ) : inq.kind && ['SCHOOL', 'PARTNER', 'SOLUTION'].includes(inq.kind) && can('partners', 'create') ? (
                      <button type="button" onClick={() => makePartner(inq.id)} className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{L('Make a partner', 'اعمله شريك')}</button>
                    ) : null}
                    {inq.status !== 'RESOLVED' && inq.status !== 'SPAM' && (
                      <button
                        onClick={() => handleAction(inq.id, 'resolve')}
                        className="p-1.5 rounded-md hover:bg-green-50 text-green-600 transition-colors"
                        title={L('Mark Resolved', 'اتحلت')}
                      >
                        <CheckCircle className="w-4 h-4" />
                      </button>
                    )}
                    {inq.status !== 'SPAM' && (
                      <button
                        onClick={() => handleAction(inq.id, 'spam')}
                        className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 transition-colors"
                        title={L('Mark as Spam', 'سبام')}
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <button
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            {L('Previous', 'السابق')}
          </button>
          <span className="text-sm text-gray-500">{L('Page', 'صفحة')} {page} {L('of', 'من')} {totalPages}</span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            {L('Next', 'التالي')}
          </button>
        </div>
      )}
    </div></>
  )
}

// ── Staff Applications Table ─────────────────────────────────────────────────

function StaffTable({ searchQuery, statusFilter, page, setPage }: {
  searchQuery: string; statusFilter: string; page: number; setPage: (p: number) => void
}) {
  const { locale } = useI18n()
  const params = new URLSearchParams({ page: String(page), limit: '20' })
  if (statusFilter !== 'ALL') params.set('status', statusFilter)
  if (searchQuery) params.set('q', searchQuery)

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['staff-applications', page, statusFilter, searchQuery],
    queryFn: () => fetchPaginatedApi<StaffApp>(`/api/staff-applications?${params}`),
  })

  const apps = data?.data ?? []
  const totalPages = data?.pagination?.totalPages ?? 1

  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const handleReview = async (id: string, action: string, extra?: Record<string, unknown>) => {
    setActionLoading(id)
    try {
      await fetch(`/api/staff-applications/${id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      })
      refetch()
    } catch { /* silent */ }
    setActionLoading(null)
  }

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
  }

  if (apps.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-500">
        <Briefcase className="w-12 h-12 mx-auto mb-3 text-gray-300" />
        <p className="font-semibold">{L('No staff applications found', 'مفيش طلبات توظيف')}</p>
        <p className="text-sm mt-1">{L('Teacher, accountant, and admin staff applications from the landing page will appear here.', 'طلبات التوظيف من الموقع هتظهر هنا.')}</p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Name', 'الاسم')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Type', 'النوع')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600 hidden md:table-cell">{L('Qualification', 'المؤهل')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600 hidden lg:table-cell">{L('Experience', 'الخبرة')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Status', 'الحالة')}</th>
              <th className="text-start px-4 py-3 font-semibold text-gray-600">{L('Date', 'التاريخ')}</th>
              <th className="text-end px-4 py-3 font-semibold text-gray-600">{L('Actions', 'إجراءات')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {apps.map((app) => (
              <tr key={app.id} className="hover:bg-gray-50/50">
                <td className="px-4 py-3">
                  <p className="font-medium text-gray-900">{app.fullName}</p>
                  <p className="text-xs text-gray-500">{app.email}</p>
                </td>
                <td className="px-4 py-3"><TypeBadge type={app.applicantType} /></td>
                <td className="px-4 py-3 text-gray-700 hidden md:table-cell">{app.qualification}</td>
                <td className="px-4 py-3 text-gray-700 hidden lg:table-cell">{L(`${app.experienceYears} ${app.experienceYears === 1 ? 'yr' : 'yrs'}`, arCount(app.experienceYears, AR_NOUN.year))}</td>
                <td className="px-4 py-3"><StatusBadge status={app.status} /></td>
                <td className="px-4 py-3 text-gray-500 text-xs">{dayOf(app.createdAt, locale === 'ar')}</td>
                <td className="px-4 py-3 text-end">
                  <div className="flex items-center justify-end gap-1">
                    {actionLoading === app.id ? (
                      <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                    ) : (
                      <>
                        {!['APPROVED', 'DECLINED'].includes(app.status) && (
                          <button
                            onClick={async () => {
                              const reason = await askText(L('Decline: the reason', 'الرفض: السبب'), { min: 1, danger: true })
                              if (reason) handleReview(app.id, 'decline', { reason })
                            }}
                            className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                            title={L('Decline', 'رفض')}
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        {!['APPROVED', 'DECLINED'].includes(app.status) && (
                          <button
                            onClick={async () => {
                              const date = await askText(L('Interview date (YYYY-MM-DD)', 'ميعاد المقابلة (سنة-شهر-يوم)'), { min: 10, placeholder: '2026-12-31' })
                              if (date) handleReview(app.id, 'schedule_interview', { interviewDate: date })
                            }}
                            className="p-1.5 rounded-md hover:bg-purple-50 text-purple-500 transition-colors"
                            title={L('Schedule Interview', 'حدد مقابلة')}
                          >
                            <Calendar className="w-4 h-4" />
                          </button>
                        )}
                        {app.status === 'ON_HOLD' && (
                          <button
                            onClick={() => handleReview(app.id, 'reopen')}
                            className="p-1.5 rounded-md hover:bg-blue-50 text-blue-500 transition-colors"
                            title={L('Reopen', 'افتح تاني')}
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        {!['APPROVED', 'DECLINED', 'ON_HOLD'].includes(app.status) && (
                          <button
                            onClick={() => handleReview(app.id, 'hold')}
                            className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 transition-colors"
                            title={L('Put on Hold', 'أجّل')}
                          >
                            <Pause className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <button
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            {L('Previous', 'السابق')}
          </button>
          <span className="text-sm text-gray-500">{L('Page', 'صفحة')} {page} {L('of', 'من')} {totalPages}</span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            {L('Next', 'التالي')}
          </button>
        </div>
      )}
    </div>
  )
}
