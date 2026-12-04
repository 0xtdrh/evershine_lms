'use client'

/**
 * Step 4 (owner 4/12): «who may leave» — each learning student with a risk 0–100 and the reasons (attendance falling,
 * absences in a row, late payment, complaint, low rating, not opening the lessons, renewal not answered / NO).
 * HIGH risk makes a call task for the secretary (24 h), then it climbs to the branch manager.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { UserX } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { whatsappLink } from '@/lib/messages/render'

type Row = { studentId: string; name: string; group: string | null; parent: string | null; phone: string | null; risk: number; level: 'HIGH' | 'WATCH' | 'LOW'; reasons: { key: string; en: string; ar: string }[] }
type Data = { counts: Record<'HIGH' | 'WATCH' | 'LOW', number>; rows: Row[] }
const LV: Record<Row['level'], [string, string, string]> = { HIGH: ['High', 'عالي', 'bg-rose-100 text-rose-800'], WATCH: ['Watch', 'راقب', 'bg-amber-100 text-amber-800'], LOW: ['Low', 'قليل', 'bg-emerald-100 text-emerald-800'] }

export default function ChurnPage() {
  useI18n()
  const [level, setLevel] = useState<'HIGH' | 'WATCH' | ''>('HIGH')
  const { data, error, isLoading } = useQuery({ queryKey: ['churn', level], queryFn: () => fetchApi<Data>(`/api/churn${level ? `?level=${level}` : ''}`), retry: false })
  if ((error as { status?: number } | null)?.status === 403) return <AccessDenied title={L('Who may leave', 'مين ممكن يمشي')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><UserX className="h-5 w-5 text-rose-600" /> {L('Who may leave', 'مين ممكن يمشي')}</h1>
        <p className="text-sm text-slate-500">{L('Early signs from attendance, payments, complaints, ratings, the lessons and renewals. High risk makes a call task for the front desk.', 'علامات بدري من الحضور والدفع والشكاوى والتقييمات والدروس والتجديد. الخطر العالي بيعمل مهمة مكالمة للاستقبال.')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {([['HIGH', 'High risk', 'خطر عالي'], ['WATCH', 'Watch', 'راقب'], ['', 'Both', 'الاتنين']] as const).map(([k, en, ar]) => (
          <button key={k || 'all'} type="button" onClick={() => setLevel(k)} className={`min-h-10 rounded-full border px-3 text-sm ${level === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700'}`}>
            {L(en, ar)}{data && k ? ` (${data.counts[k]})` : ''}
          </button>
        ))}
      </div>
      {isLoading && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {data && !data.rows.length && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('Nobody here — good news.', 'مفيش حد هنا — أخبار حلوة.')}</p>}
      <div className="space-y-2" data-testid="churn-list">
        {data?.rows.map((r) => {
          const wa = r.phone ? whatsappLink(r.phone, L(`Hello ${r.parent ?? ''}`, `أهلاً ${r.parent ?? ''}`)) : null
          return (
            <section key={r.studentId} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
              <div className="flex items-center gap-2">
                <Link href={`/dashboard/students/${r.studentId}`} className="flex-1 truncate font-bold text-slate-900">{r.name}</Link>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LV[r.level][2]}`}>{L(LV[r.level][0], LV[r.level][1])} · {r.risk}</span>
              </div>
              <p className="text-xs text-slate-500">{[r.group, r.parent, r.phone].filter(Boolean).join(' · ')}</p>
              <ul className="flex flex-wrap gap-1">{r.reasons.map((x) => <li key={x.key} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{L(x.en, x.ar)}</li>)}</ul>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl bg-green-600 px-3 text-xs font-semibold text-white">WhatsApp</a>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
