'use client'

/**
 * Step 8 / S339 (owner 8/12): «who saw what» — every opening of a medical note, a parent's full phone, an export and a
 * child's money page. Super Admin only. Data: GET /api/admin/sensitive-log.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { Eye } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { detailAr } from '@/lib/sensitive/detail-words'
import { PageHeader } from '@/components/ui/page-header'
import { AccessDenied } from '@/components/AccessDenied'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'

type Row = { id: string; at: string; kind: string; detail: string | null; viewerId: string; viewer: string; studentId: string | null; student: string | null }
type Data = { total: number; page: number; pages: number; counts: Record<string, number>; rows: Row[] }

const KINDS: Record<string, { en: string; ar: string; tone: string }> = {
  MEDICAL: { en: 'Medical note', ar: 'ملاحظة طبية', tone: 'bg-rose-100 text-rose-800' },
  PHONE: { en: 'Parent phone', ar: 'رقم ولي أمر', tone: 'bg-amber-100 text-amber-800' },
  EXPORT: { en: 'Export', ar: 'تصدير', tone: 'bg-indigo-100 text-indigo-800' },
  PAYMENTS: { en: 'Payments page', ar: 'صفحة فلوس', tone: 'bg-emerald-100 text-emerald-800' },
}

const when = (iso: string) => new Date(iso).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function SensitiveLogPage() {
  useI18n()
  const { data: session } = useSession()
  const [kind, setKind] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [viewerId, setViewerId] = useState<string | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const isSa = session?.user?.role === 'SUPER_ADMIN'
  const qs = new URLSearchParams({ page: String(page), ...(kind && { kind }), ...(from && { from }), ...(to && { to }), ...(viewerId && { viewerId }), ...(studentId && { studentId }) })
  const { data, isLoading } = useQuery({
    queryKey: ['sensitive-log', qs.toString()],
    queryFn: () => fetchApi<Data>(`/api/admin/sensitive-log?${qs}`),
    enabled: isSa,
  })
  if (session && !isSa) return <AccessDenied />

  return (
    <PageFrame width="max-w-4xl">
      <PageHeader icon={Eye} title={L('Who saw what', 'مين فتح إيه')} help={L('Every opening of a medical note, a parent’s full phone number, an export and a child’s money page — who and when.', 'كل مرة حد فتح ملاحظة طبية أو رقم ولي أمر كامل أو صدّر قايمة أو فتح صفحة فلوس طفل — مين وإمتى.')} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.entries(KINDS).map(([k, v]) => (
          <button key={k} type="button" onClick={() => { setKind(kind === k ? '' : k); setPage(1) }}
            className={`rounded-xl border p-3 text-start ${kind === k ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
            <p className="text-xs text-slate-500">{L(v.en, v.ar)}</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{data?.counts?.[k] ?? 0}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">{L('From', 'من')}</span><input type="date" dir="ltr" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} className="h-10 rounded-lg border border-slate-200 px-2" /></label>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">{L('To', 'لحد')}</span><input type="date" dir="ltr" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} className="h-10 rounded-lg border border-slate-200 px-2" /></label>
        {(viewerId || studentId || kind || from || to) && (
          <button type="button" onClick={() => { setKind(''); setFrom(''); setTo(''); setViewerId(null); setStudentId(null); setPage(1) }} className="h-10 rounded-lg px-3 text-xs font-semibold text-indigo-700">{L('Clear filters', 'شيل الفلاتر')}</button>
        )}
      </div>

      {isLoading || !data ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100" /> : !data.rows.length ? (
        <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">{L('Nothing recorded for these filters.', 'مفيش حاجة متسجلة بالفلاتر دي.')}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white" data-testid="sensitive-rows">
          {data.rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${KINDS[r.kind]?.tone ?? 'bg-slate-100 text-slate-700'}`}>{KINDS[r.kind] ? L(KINDS[r.kind].en, KINDS[r.kind].ar) : r.kind}</span>
              <button type="button" onClick={() => { setViewerId(r.viewerId); setPage(1) }} className="min-w-0 break-words font-semibold text-slate-900 hover:text-indigo-700" dir="auto">{r.viewer}</button>
              {r.student && r.studentId && (
                <span className="flex min-w-0 items-center gap-1 text-slate-600">
                  ←
                  <button type="button" onClick={() => { setStudentId(r.studentId); setPage(1) }} className="break-words hover:text-indigo-700" dir="auto">{r.student}</button>
                  <Link href={`/dashboard/students/${r.studentId}`} className="text-[11px] text-indigo-600">{L('open', 'افتح')}</Link>
                </span>
              )}
              {r.detail && <span className="min-w-0 break-words text-xs text-slate-400" dir="auto">{L(r.detail, detailAr(r.detail))}</span>}
              <span className="ms-auto shrink-0 text-xs tabular-nums text-slate-500">{when(r.at)}</span>
            </li>
          ))}
        </ul>
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">{L('Newer', 'الأحدث')}</button>
          <span className="tabular-nums text-slate-500">{page} / {data.pages}</span>
          <button type="button" disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">{L('Older', 'الأقدم')}</button>
        </div>
      )}
    </PageFrame>
  )
}
