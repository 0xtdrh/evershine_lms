'use client'

/**
 * 9-ب batch 1 (10/12): every certificate for the team (problem 6) — search by number / name / registration number,
 * filters, key numbers, and one certificate's sheet: history, revoke with a reason, re-issue «-R1», copy for a lost paper.
 * API: /api/certificates (+ /[id]). RBAC certificates (read / update), places-limited.
 */

import { certTitleIn } from '@/lib/certificates/title'
import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Award, Search, Loader2, X, Ban, RefreshCw, Copy, Printer, ExternalLink, Eye } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { StatusPill } from '@/components/ui/status-pill'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useUrlTab } from '@/hooks/use-url-tab'
import { ApprovalTab, EventTab, StaffTab, GroupTab, RulesTab } from '@/components/certificates/CertTabs'

interface Row {
  id: string; certificateNumber: string; title: string; type: string; issuedDate: string; status: string; isRevealed: boolean
  copies: number; reissueNo: number; holdReason: string | null; studentId: string; studentName: string; registrationNumber: string | null; campus: string | null; course: string | null
}
interface ListData { page: number; pageSize: number; total: number; numbers: { valid: number; hidden: number; revoked: number; approval: number; unpaid: number }; rows: Row[]; can: { update: boolean; export: boolean; approve: boolean; create: boolean } }
interface Detail {
  id: string; certificateNumber: string; title: string; type: string; issuedDate: string; status: string; isRevealed: boolean
  holdReason: string | null; revokedAt: string | null; revokedReason: string | null; revokedByName: string | null; issuedByName: string | null; copies: number; reissueNo: number
  snapshot: { fullNameEn: string; fullNameAr: string | null; courseName: string | null; levelName: string | null; trackName: string | null; campusName: string | null; issuedOn: string } | null
  student: { id: string; firstName: string; lastName: string; registrationNumber: string | null }
  qrCodeUrl: string | null
  replacedBy: { id: string; certificateNumber: string } | null
  replaces: { id: string; certificateNumber: string } | null
  events: { id: string; kind: string; at: string; note: string | null; by: string | null }[]
  can: { update: boolean }
}

const TYPES: Record<string, [string, string]> = {
  COMPLETION: ['Completion', 'إتمام'], ACHIEVEMENT: ['Achievement', 'تفوّق / تقدير'], BONAFIDE: ['Enrolment', 'قيد'],
  PERFORMANCE: ['Performance', 'أداء'], BIRTHDAY: ['Birthday', 'عيد ميلاد'], ID_CARD: ['ID card', 'كارنيه'],
  RESULT_CARD: ['Result card', 'كشف نتيجة'], STUDENT_PROFILE: ['Student profile', 'ملف طالب'],
}
const EVENTS: Record<string, [string, string]> = {
  ISSUE: ['Issued', 'اتصدرت'], REVEAL: ['Revealed', 'اتكشفت'], HIDE: ['Hidden again', 'اتخبّت تاني'], PRINT: ['Printed', 'اتطبعت'],
  COPY: ['Copy printed', 'اتطبعت نسخة'], REVOKE: ['Revoked', 'اتلغت'], REISSUE: ['Re-issued', 'اتعاد إصدارها'], CODE: ['Secret code added', 'اتضاف الكود السري'],
}
const fmtDate = (d: string, withTime = false) =>
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', ...(withTime && { hour: 'numeric', minute: '2-digit' }) }).format(new Date(d))

// S889 (owner 12/12): an internal scope key («RESULT:<id>», «LEVEL:<id>» …) is never shown to staff as it is
function noteText(note: string): string {
  const m = /^(RESULT|LEVEL|TRACK|RECORDED|STAR|EVENT|STAR_MONTH|TRACK_GRADUATION):\S+$/.exec(note.trim())
  if (!m) return note
  const k: Record<string, [string, string]> = { RESULT: ['From the level result', 'من نتيجة المستوى'], LEVEL: ['For the level', 'للمستوى'], TRACK: ['For the track', 'للمسار'], TRACK_GRADUATION: ['Track graduation', 'تخرّج من المسار'], RECORDED: ['Recorded course', 'كورس مسجّل'], STAR: ['Star of the month', 'نجم الشهر'], STAR_MONTH: ['Star of the month', 'نجم الشهر'], EVENT: ['Event', 'فعالية'] }
  return L(k[m[1]][0], k[m[1]][1])
}

export default function CertificatesManagePage() {
  useI18n()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [revealed, setRevealed] = useState('')
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string | null>(null)
  const [urlTab, setUrlTab] = useUrlTab()
  const tab = urlTab ?? 'all'

  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 350); return () => clearTimeout(t) }, [q])

  const params = new URLSearchParams({ page: String(page) })
  if (term) params.set('q', term)
  if (type) params.set('type', type)
  if (status) params.set('status', status)
  if (revealed) params.set('revealed', revealed)
  const list = useQuery({ queryKey: ['certificates', params.toString()], queryFn: () => fetchApi<ListData>(`/api/certificates?${params}`) })
  const d = list.data
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1

  const numbers = d ? [
    { key: 'valid', label: L('Valid', 'سليمة'), value: d.numbers.valid, on: () => { setStatus('VALID'); setRevealed(''); setPage(1) } },
    { key: 'hidden', label: L('Waiting for the ceremony', 'مستنية الحفلة'), value: d.numbers.hidden, on: () => { setStatus('VALID'); setRevealed('no'); setPage(1) } },
    { key: 'revoked', label: L('Revoked', 'ملغية'), value: d.numbers.revoked, on: () => { setStatus('REVOKED'); setRevealed(''); setPage(1) } },
    { key: 'approval', label: L('Waiting for approval', 'مستنية موافقة'), value: d.numbers.approval, on: () => setUrlTab('approve') },
  ] : []

  return (
    <PageFrame>
      <PageHeader
        icon={Award}
        title={L('All certificates', 'كل الشهادات')}
        help={L('Search by number, name or registration number. Open a certificate to see its history, revoke it, re-issue it or print a copy.', 'دوّر بالرقم أو الاسم أو رقم القيد. افتح الشهادة تشوف سجلها، أو تلغيها، أو تعيد إصدارها، أو تطبع نسخة.')}
        more={[{ label: L('Certificate reveal', 'كشف الشهادات'), href: '/dashboard/certificate-reveal' }, { label: L('Certificate designer', 'تصميم الشهادات'), href: '/dashboard/certificate-templates' }, ...(d?.can.export ? [{ label: L('Export to Excel', 'تصدير Excel'), href: `/api/certificates?format=xlsx${q ? `&q=${encodeURIComponent(q)}` : ''}` }] : [])]}
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" data-testid="cert-numbers">
        {numbers.map((n) => (
          <button key={n.key} type="button" onClick={n.on} className="tn-press rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-indigo-300">
            <p className="text-xs text-slate-500">{n.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{n.value}</p>
          </button>
        ))}
      </div>

      <Tabs value={tab} onValueChange={setUrlTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="all">{L('All', 'الكل')}</TabsTrigger>
          <TabsTrigger value="approve">{L('Waiting for approval', 'مستنية موافقة')}{d?.numbers.approval ? ` (${d.numbers.approval})` : ''}</TabsTrigger>
          <TabsTrigger value="group">{L('By group', 'حسب الجروب')}</TabsTrigger>
          <TabsTrigger value="event">{L('Events', 'الفعاليات')}</TabsTrigger>
          <TabsTrigger value="staff">{L('Instructors', 'المدربين')}</TabsTrigger>
          <TabsTrigger value="rules">{L('Rules', 'القواعد')}</TabsTrigger>
        </TabsList>
        <TabsContent value="approve" className="pt-3"><ApprovalTab canApprove={!!d?.can.approve} /></TabsContent>
        <TabsContent value="group" className="pt-3"><GroupTab canIssue={!!d?.can.create} canUpdate={!!d?.can.update} /></TabsContent>
        <TabsContent value="event" className="pt-3"><EventTab canIssue={!!d?.can.create} /></TabsContent>
        <TabsContent value="staff" className="pt-3"><StaffTab /></TabsContent>
        <TabsContent value="rules" className="pt-3"><RulesTab /></TabsContent>
        <TabsContent value="all" className="space-y-4 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Number, name or registration no.', 'الرقم أو الاسم أو رقم القيد')}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white ps-9 pe-3 text-sm" aria-label={L('Search', 'بحث')} />
        </label>
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(1) }} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm" aria-label={L('Type', 'النوع')}>
          <option value="">{L('Every type', 'كل الأنواع')}</option>
          {Object.entries(TYPES).slice(0, 5).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm" aria-label={L('State', 'الحالة')}>
          <option value="">{L('Valid + revoked', 'السليمة والملغية')}</option>
          <option value="VALID">{L('Valid', 'سليمة')}</option>
          <option value="REVOKED">{L('Revoked', 'ملغية')}</option>
        </select>
        <select value={revealed} onChange={(e) => { setRevealed(e.target.value); setPage(1) }} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm" aria-label={L('Revealed', 'اتكشفت؟')}>
          <option value="">{L('Revealed or not', 'المكشوفة والمستخبية')}</option>
          <option value="yes">{L('Revealed', 'اتكشفت')}</option>
          <option value="no">{L('Waiting for the ceremony', 'مستنية الحفلة')}</option>
        </select>
        {(type || status || revealed || q) ? (
          <button type="button" onClick={() => { setQ(''); setType(''); setStatus(''); setRevealed(''); setPage(1) }} className="min-h-11 rounded-xl px-3 text-sm text-slate-600 hover:bg-slate-100">
            {L('Clear', 'مسح')}
          </button>
        ) : null}
      </div>

      {list.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : list.isError ? (
        <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{L('Could not load the certificates.', 'مقدرناش نجيب الشهادات.')}</p>
      ) : !d?.rows.length ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">{L('No certificates match.', 'مفيش شهادات بالبحث ده.')}</p>
      ) : (
        <>
        {(() => {
          const printable = d.rows.filter((r) => r.status === 'VALID' && !r.holdReason).map((r) => r.id)
          return printable.length ? (
            <div className="mb-2 flex justify-end">
              <a href={`/reports/certificates?ids=${printable.join(',')}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm hover:bg-slate-50" data-testid="print-page">
                <Printer className="h-4 w-4" />{L(`Print the ${printable.length} on this page`, `اطبع الـ ${printable.length} اللي في الصفحة دي`)}
              </a>
            </div>
          ) : null
        })()}
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white" data-testid="cert-list">
          {d.rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-start hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{r.studentName}</span>
                  <span className="block truncate text-xs text-slate-500">{r.course ?? r.title}{r.campus ? ` · ${r.campus}` : ''}</span>
                </span>
                <span className="font-mono text-xs text-slate-600" dir="ltr">{r.certificateNumber}</span>
                <span className="text-xs text-slate-500">{fmtDate(r.issuedDate)}</span>
                {r.status === 'REVOKED'
                  ? <StatusPill tone="bad">{L('Revoked', 'ملغية')}</StatusPill>
                  : r.holdReason === 'APPROVAL' ? <StatusPill tone="wait">{L('Waiting for approval', 'مستنية موافقة')}</StatusPill>
                  : r.holdReason === 'INVOICE' ? <StatusPill tone="wait">{L('Shown after payment', 'تظهر بعد الدفع')}</StatusPill>
                  : r.isRevealed ? <StatusPill tone="good">{L('Revealed', 'اتكشفت')}</StatusPill> : <StatusPill tone="wait">{L('Waiting', 'مستنية الحفلة')}</StatusPill>}
              </button>
            </li>
          ))}
        </ul>
        </>
      )}

      {d && pages > 1 ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-11 rounded-xl border px-3 disabled:opacity-40">{L('Previous', 'اللي قبل')}</button>
          <span className="text-slate-600">{page} / {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="min-h-11 rounded-xl border px-3 disabled:opacity-40">{L('Next', 'اللي بعد')}</button>
        </div>
      ) : null}

        </TabsContent>
      </Tabs>

      {openId ? <CertificateSheet id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} /> : null}
    </PageFrame>
  )
}

function CertificateSheet({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const qc = useQueryClient()
  const one = useQuery({ queryKey: ['certificate', id], queryFn: () => fetchApi<Detail>(`/api/certificates/${id}`) })
  const [mode, setMode] = useState<null | 'revoke' | 'reissue'>(null)
  const [reason, setReason] = useState('')
  const act = useMutation({
    mutationFn: (body: { action: string; reason?: string }) => fetchApi<{ id?: string; certificateNumber?: string; copies?: number }>(`/api/certificates/${id}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (res, body) => {
      qc.invalidateQueries({ queryKey: ['certificates'] })
      qc.invalidateQueries({ queryKey: ['certificate', id] })
      setMode(null); setReason('')
      if (body.action === 'revoke') notify.success(L('Certificate revoked', 'الشهادة اتلغت'))
      if (body.action === 'reissue' && res?.id) { notify.success(L(`New copy ${res.certificateNumber}`, `اتعملت نسخة جديدة ${res.certificateNumber}`)); onOpen(res.id) }
      if (body.action === 'copy') notify.success(L(`Copy #${res?.copies} recorded — print it now`, `اتسجّلت النسخة رقم ${res?.copies} — اطبعها دلوقتي`))
    },
    onError: (e: Error) => notify.error(e.message),
  })
  // final test 14/12 (S68): show ONE certificate to its family from here (a recorded course has no group on the reveal page)
  const reveal = useMutation({
    mutationFn: () => fetchApi<{ done: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify({ action: 'reveal', ids: [id] }) }),
    onSuccess: (r) => {
      if (r.done) notify.success(L('Shown to the family', 'اتكشفت والعيلة وصلها إشعار')); else notify.error(L('Not shown', 'ماتكشفتش'))
      qc.invalidateQueries({ queryKey: ['certificates'] }); qc.invalidateQueries({ queryKey: ['certificate', id] })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const approve = useMutation({
    mutationFn: () => fetchApi<{ done: number }>('/api/certificates/bulk', { method: 'POST', body: JSON.stringify({ action: 'approve', ids: [id] }) }),
    onSuccess: (r) => { if (r.done) notify.success(L('Approved', 'اتوافق عليها')); else notify.error(L('Not approved (no permission?)', 'ماتوافقش عليها (مفيش صلاحية؟)')); qc.invalidateQueries({ queryKey: ['certificates'] }); qc.invalidateQueries({ queryKey: ['certificate', id] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const c = one.data
  const name = c?.snapshot?.fullNameAr || c?.snapshot?.fullNameEn || (c ? `${c.student.firstName} ${c.student.lastName}` : '')
  const reasonOk = reason.trim().length >= 5

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{L('Certificate', 'الشهادة')}</DialogTitle></DialogHeader>
        {!c ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : (
          <div className="space-y-4 text-sm" data-testid="cert-sheet">
            <div className="flex items-start gap-3">
              {c.qrCodeUrl ? <img src={c.qrCodeUrl} alt="QR" className="h-20 w-20 shrink-0 rounded-lg border" /> : null}
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900">{name}</p>
                <p className="text-slate-600">{certTitleIn(c.title, L('en', 'ar') as 'en' | 'ar')}</p>
                <p className="font-mono text-xs text-slate-500" dir="ltr">{c.certificateNumber}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.status === 'REVOKED' ? <StatusPill tone="bad">{L('Revoked', 'ملغية')}</StatusPill> : c.isRevealed ? <StatusPill tone="good">{L('Revealed', 'اتكشفت')}</StatusPill> : <StatusPill tone="wait">{L('Waiting for the ceremony', 'مستنية الحفلة')}</StatusPill>}
                  {c.copies > 0 ? <StatusPill tone="neutral">{L(`${c.copies} copies`, `${c.copies} نسخة`)}</StatusPill> : null}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
              <div><dt className="text-xs text-slate-500">{L('Type', 'النوع')}</dt><dd>{TYPES[c.type] ? L(TYPES[c.type][0], TYPES[c.type][1]) : c.type}</dd></div>
              <div><dt className="text-xs text-slate-500">{L('Issued', 'تاريخ الإصدار')}</dt><dd>{fmtDate(c.issuedDate)}</dd></div>
              {c.snapshot?.courseName ? <div><dt className="text-xs text-slate-500">{L('Course', 'الكورس')}</dt><dd>{c.snapshot.courseName}{c.snapshot.levelName ? ` — ${c.snapshot.levelName}` : ''}</dd></div> : null}
              {c.snapshot?.campusName ? <div><dt className="text-xs text-slate-500">{L('Branch', 'الفرع')}</dt><dd>{c.snapshot.campusName}</dd></div> : null}
              {c.snapshot?.fullNameEn ? <div className="col-span-2"><dt className="text-xs text-slate-500">{L('Name on the certificate (English)', 'الاسم على الشهادة (إنجليزي)')}</dt><dd dir="ltr" className="text-start">{c.snapshot.fullNameEn}</dd></div> : null}
              <div className="col-span-2"><dt className="text-xs text-slate-500">{L('Issued by', 'أصدرها')}</dt><dd>{c.issuedByName === 'system' ? L('The system (automatic)', 'السيستم (لوحده)') : c.issuedByName ?? '—'}</dd></div>
            </dl>

            {c.status === 'REVOKED' ? (
              <div className="rounded-xl bg-red-50 p-3 text-red-800">
                <p className="font-semibold">{L('Revoked', 'اتلغت')} {c.revokedAt ? fmtDate(c.revokedAt) : ''}{c.revokedByName ? ` · ${c.revokedByName}` : ''}</p>
                {c.revokedReason ? <p className="mt-1">{c.revokedReason}</p> : null}
                <p className="mt-1 text-xs text-red-700">{L('The reason is for the team only — the public check never shows it.', 'السبب للفريق بس — صفحة التأكد العامة مابتعرضهوش.')}</p>
              </div>
            ) : null}
            {c.holdReason === 'APPROVAL' ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-amber-900">
                <span className="flex-1">{L('Waiting for a manager’s approval — the family and the public check do not see it yet.', 'مستنية موافقة المدير — العيلة وصفحة التأكد مش شايفينها لسه.')}</span>
                <button type="button" disabled={act.isPending || approve.isPending} onClick={() => approve.mutate()} className="tn-press inline-flex min-h-11 items-center rounded-xl bg-amber-600 px-3 font-semibold text-white disabled:opacity-50">{L('Approve', 'وافق')}</button>
              </div>
            ) : c.holdReason === 'INVOICE' ? (
              <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{L('Issued — the family sees it once the group invoice is paid.', 'طلعت — العيلة هتشوفها أول ما فاتورة الجروب تتدفع.')}</p>
            ) : null}
            {c.replacedBy ? <button type="button" onClick={() => onOpen(c.replacedBy!.id)} className="text-indigo-700 underline">{L('Replaced by', 'اتبدّلت بـ')} <span dir="ltr">{c.replacedBy.certificateNumber}</span></button> : null}
            {c.replaces ? <button type="button" onClick={() => onOpen(c.replaces!.id)} className="text-indigo-700 underline">{L('Replaces', 'بدل')} <span dir="ltr">{c.replaces.certificateNumber}</span></button> : null}

            <div className="flex flex-wrap gap-2">
              <a href={`/verify/${encodeURIComponent(c.certificateNumber)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 hover:bg-slate-50">
                <ExternalLink className="h-4 w-4" />{L('Public check', 'صفحة التأكد')}
              </a>
              {c.status === 'VALID' && !c.holdReason ? (
                <a href={`/reports/certificates?ids=${c.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 hover:bg-slate-50">
                  <Printer className="h-4 w-4" />{L('Print', 'اطبع')}
                </a>
              ) : null}
              {c.can.update && c.status === 'VALID' ? (
                <>
                  {!c.isRevealed && !c.holdReason && (
                    <button type="button" data-testid="cert-reveal-one" disabled={reveal.isPending} onClick={() => reveal.mutate()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 px-3 text-amber-800 hover:bg-amber-50 disabled:opacity-50">
                      <Eye className="h-4 w-4" />{L('Show it now', 'اكشفها دلوقتي')}
                    </button>
                  )}
                  <button type="button" disabled={act.isPending} onClick={() => act.mutate({ action: 'copy' })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 hover:bg-slate-50 disabled:opacity-50">
                    <Copy className="h-4 w-4" />{L('Copy (lost paper)', 'نسخة (الورقة ضاعت)')}
                  </button>
                  <button type="button" onClick={() => setMode('reissue')} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 hover:bg-slate-50">
                    <RefreshCw className="h-4 w-4" />{L('Re-issue', 'إعادة إصدار')}
                  </button>
                  <button type="button" onClick={() => setMode('revoke')} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 px-3 text-red-700 hover:bg-red-50">
                    <Ban className="h-4 w-4" />{L('Revoke', 'إلغاء')}
                  </button>
                </>
              ) : null}
            </div>

            {mode ? (
              <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">{mode === 'revoke' ? L('Revoke this certificate', 'إلغاء الشهادة') : L('Re-issue (a new number -R)', 'إعادة إصدار (رقم جديد ‎-R)')}</p>
                  <button type="button" onClick={() => { setMode(null); setReason('') }} aria-label={L('Close', 'قفل')}><X className="h-4 w-4" /></button>
                </div>
                <p className="text-xs text-slate-500">{mode === 'revoke'
                  ? L('The public check will say «revoked». The reason stays inside the team.', 'صفحة التأكد هتقول «اتلغت». السبب بيفضل جوه الفريق.')
                  : L('Use it when the name was corrected or the paper was damaged: the old number shows «replaced» and points to the new one.', 'استخدمها لو الاسم اتصلّح أو الورقة باظت: الرقم القديم هيقول «اتبدّلت» ويودّي للجديد.')}</p>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} className="w-full rounded-xl border border-slate-200 p-2" placeholder={L('Reason (required)', 'السبب (لازم)')} />
                <button type="button" disabled={!reasonOk || act.isPending} onClick={() => act.mutate({ action: mode, reason })}
                  className={`tn-press inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 font-semibold text-white disabled:opacity-50 ${mode === 'revoke' ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}>
                  {act.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {mode === 'revoke' ? L('Revoke', 'إلغاء الشهادة') : L('Re-issue', 'إعادة الإصدار')}
                </button>
              </div>
            ) : null}

            <div>
              <p className="mb-2 font-semibold text-slate-800">{L('History', 'السجل')}</p>
              {c.events.length ? (
                <ol className="space-y-1.5" data-testid="cert-history">
                  {c.events.map((e) => (
                    <li key={e.id} className="flex flex-wrap gap-x-2 text-xs">
                      <span className="font-semibold text-slate-800">{EVENTS[e.kind] ? L(EVENTS[e.kind][0], EVENTS[e.kind][1]) : e.kind}</span>
                      <span className="text-slate-500">{fmtDate(e.at, true)}</span>
                      {e.by ? <span className="text-slate-600">· {e.by}</span> : null}
                      {e.note ? <span className="w-full text-slate-500">{noteText(e.note)}</span> : null}
                    </li>
                  ))}
                </ol>
              ) : <p className="text-xs text-slate-500">{L('No history yet (an older certificate).', 'مفيش سجل لسه (شهادة قديمة).')}</p>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
