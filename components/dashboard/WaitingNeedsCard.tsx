'use client'

/** «أماكن ناقصة» on the manager's home (docs/design-waiting-list.md, batch 5): the queues that make a group now. Nothing ready = no card. */

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { ICONS } from '@/lib/ui/icons'
import type { WaitingNeeds } from '@/lib/waiting/results'

export function WaitingNeedsCard() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const allowed = ready && can('waiting_list', 'read') && can('business_growth', 'read')
  const { data } = useQuery({ queryKey: ['waiting-needs'], queryFn: () => fetchApi<WaitingNeeds>('/api/waiting-list/needs'), enabled: allowed, staleTime: 120_000, retry: false })
  if (!allowed || !data?.total) return null
  const Icon = ICONS.waiting
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="waiting-needs">
      <div className="mb-1 flex items-center gap-2">
        <Icon className="h-5 w-5 text-emerald-600" />
        <h2 className="flex-1 font-bold text-slate-900">{L('Groups we can open now', 'جروبات نقدر نفتحها دلوقتي')}</h2>
        <Link href="/dashboard/waiting-list" className="text-xs font-semibold text-blue-700">{data.total > data.rows.length ? L(`All ${data.total}`, `كل الـ ${data.total}`) : L('Open', 'افتح')}</Link>
      </div>
      <ul className="divide-y">
        {data.rows.map((r) => (
          <li key={r.key}>
            <Link href={`/dashboard/waiting-list?queue=${r.key}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block font-medium text-slate-900">{r.course} — {r.level}</span>
                <span className="text-xs text-slate-500">{r.branch} · {L(r.waiting === 1 ? '1 child waits' : `${r.waiting} children wait`, `${arCount(r.waiting, AR_NOUN.child)} ${r.waiting === 1 ? 'مستني' : 'مستنيين'}`)}</span>
                {r.noTeacher && <span className="block text-xs font-medium text-rose-700">{L('No instructor here is qualified for it', 'مفيش مدرب مؤهل له في المكان ده')}</span>}
              </span>
              {r.income !== null && <span className="shrink-0 text-end"><strong className="text-emerald-700">{egp(r.income)}</strong><span className="block text-xs text-slate-500">{L('a month, expected', 'متوقع في الشهر')}</span></span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
