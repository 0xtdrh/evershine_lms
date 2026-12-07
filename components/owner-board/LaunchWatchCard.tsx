'use client'

/**
 * S446 «launch week» (owner board, Super Admin / Admin): the last 24 hours hour by hour — bookings, payments, complaints,
 * errors — plus what needs the owner's eye now (errors this hour, complaints nobody answered, slow screens). Refreshes every
 * 5 minutes while open. Data: GET /api/owner-board/launch (lib/launch/*).
 */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Rocket, ChevronDown } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import type { HourRow, LaunchTotals } from '@/lib/launch/calc'

type Data = { rows: HourRow[]; totals: LaunchTotals; unansweredComplaints: number; slow: { path: string; kind: string; avgMs: number; count: number }[]; alerts: string[]; at: string }

const ALERT: Record<string, { en: string; ar: string; href: string }> = {
  ERRORS_NOW: { en: 'Errors in the last hour', ar: 'فيه أخطاء في آخر ساعة', href: '/dashboard/admin/security' },
  COMPLAINTS_WAITING: { en: 'Complaints nobody answered yet', ar: 'شكاوى محدش رد عليها لسه', href: '/dashboard/complaints' },
  SLOW_SCREENS: { en: 'Slow screens today (over 3 s)', ar: 'شاشات بطيئة النهارده (أكتر من 3 ثواني)', href: '/dashboard/admin/security' },
}

const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`

export function LaunchWatchCard() {
  useI18n()
  const [open, setOpen] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['launch-watch'],
    queryFn: () => fetchApi<Data>('/api/owner-board/launch'),
    enabled: open,
    refetchInterval: open ? 5 * 60_000 : false,
    staleTime: 60_000,
  })
  const max = Math.max(1, ...(data?.rows ?? []).map((r) => r.bookings + r.payments))

  return (
    <section className="rounded-2xl border border-indigo-200 bg-white" data-testid="launch-watch">
      <button type="button" onClick={() => setOpen(!open)} className="flex min-h-12 w-full items-center gap-2 px-3 text-start">
        <Rocket className="h-5 w-5 text-indigo-600" />
        <span className="flex-1 text-sm font-bold text-slate-900">{L('Launch week — hour by hour', 'أسبوع الإطلاق — ساعة بساعة')}</span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 p-3">
          {isLoading || !data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  [L('Bookings', 'حجوزات'), String(data.totals.bookings), ''],
                  [L('Payments', 'مدفوعات'), String(data.totals.payments), egp(data.totals.money)],
                  [L('Complaints', 'شكاوى'), String(data.totals.complaints), ''],
                  [L('Errors', 'أخطاء'), String(data.totals.errors), ''],
                ].map(([k, v, sub]) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-2">
                    <p className="text-xs text-slate-500">{k} · {L('24 h', '24 ساعة')}</p>
                    <p className="text-lg font-bold tabular-nums text-slate-900">{v}</p>
                    {sub && <p className="text-xs font-semibold tabular-nums text-slate-600">{sub}</p>}
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-1 text-xs text-slate-500">{L('Bookings + payments per hour (Cairo time)', 'الحجوزات + المدفوعات كل ساعة (بتوقيت القاهرة)')}</p>
                <div className="flex h-20 items-end gap-0.5" dir="ltr" data-testid="launch-bars">
                  {data.rows.map((r, i) => {
                    const v = r.bookings + r.payments
                    return (
                      <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${r.hour}:00 — ${r.bookings} / ${r.payments}${r.errors ? ` · ⚠ ${r.errors}` : ''}`}>
                        <div className={`w-full rounded-t ${r.errors ? 'bg-rose-400' : 'bg-indigo-400'}`} style={{ height: `${Math.max(v ? 8 : 2, (v / max) * 100)}%` }} />
                      </div>
                    )
                  })}
                </div>
                <div className="flex justify-between text-[10px] text-slate-400" dir="ltr"><span>{L('24 h ago', 'من 24 ساعة')} ({data.rows[0]?.hour}:00)</span><span>{L('now', 'دلوقتي')} ({data.rows[data.rows.length - 1]?.hour}:00)</span></div>
              </div>
              {data.alerts.length ? (
                <ul className="space-y-1.5" data-testid="launch-alerts">
                  {data.alerts.map((a) => (
                    <li key={a} className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                      <span className="min-w-0 flex-1">{L(ALERT[a]?.en ?? a, ALERT[a]?.ar ?? a)}{a === 'COMPLAINTS_WAITING' ? ` (${data.unansweredComplaints})` : ''}</span>
                      {ALERT[a] && <Link href={ALERT[a].href} className="shrink-0 text-xs font-semibold text-rose-700">{L('Open', 'افتح')}</Link>}
                    </li>
                  ))}
                </ul>
              ) : <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{L('Nothing needs you right now 👌', 'مفيش حاجة محتاجاك دلوقتي 👌')}</p>}
              {!!data.slow.length && (
                <ul className="space-y-1 text-xs text-slate-600">
                  {data.slow.map((s) => <li key={s.kind + s.path} className="flex gap-2" dir="ltr"><span className="min-w-0 flex-1 truncate font-mono">{s.path}</span><span className="tabular-nums">{(s.avgMs / 1000).toFixed(1)} s × {s.count}</span></li>)}
                </ul>
              )}
              <p className="text-[11px] text-slate-400">{L('Updates by itself every 5 minutes while open.', 'بيتحدّث لوحده كل 5 دقايق وهو مفتوح.')}</p>
            </>
          )}
        </div>
      )}
    </section>
  )
}
