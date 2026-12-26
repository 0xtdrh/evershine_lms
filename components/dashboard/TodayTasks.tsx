'use client'

/**
 * 5-C "Your work today" on the home page: one line per job waiting for this person (count + a button to the page).
 * Urgent ones first (red). Data: /api/today (lib/today/*). Refreshes every 2 minutes.
 * Training note 19 (16/12): 14 equal boxes were too many — the first 4 (urgent first) are big tiles, the rest sit in a
 * quiet list under «More». Non-urgent counts are grey, never red, so «90 data to fix» does not look like an alarm.
 */

import Link from 'next/link'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTodayTasks } from '@/hooks/use-pulse'
import { gatherDecisions } from '@/lib/today/catalog'
import { L, useI18n } from '@/lib/i18n/client'
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ListTodo } from 'lucide-react'

const TOP = 4

interface Task { key: string; en: string; ar: string; href: string; urgent: boolean; count: number }

export function TodayTasks() {
  const ar = useI18n().locale === 'ar'
  const { data, isLoading } = useTodayTasks<Task>()
  const [more, setMore] = useState(false)
  const role = useSession().data?.user?.role
  if (isLoading || !data) return null
  const tasks = gatherDecisions(data.tasks, role).sort((a, b) => Number(b.urgent) - Number(a.urgent))
  const top = tasks.slice(0, TOP)
  const rest = tasks.slice(TOP)
  const Arrow = ar ? ChevronLeft : ChevronRight
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-slate-900"><ListTodo className="h-5 w-5 text-indigo-600" />{L('Your work today', 'المطلوب منك النهارده')}</h2>
      {!tasks.length ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />{L('Nothing waiting for you. Great!', 'مفيش حاجة مستنياك. عظيم!')}</p>
      ) : (
        <>
          <div className="tn-stagger grid grid-cols-1 gap-2 sm:grid-cols-2">
            {top.map((t) => (
              <Link key={t.key} href={t.href}
                className={`flex min-h-14 min-w-0 items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition hover:shadow-sm ${t.urgent ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-slate-200 bg-white text-slate-800'}`}>
                <span className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-8 min-w-[32px] items-center justify-center rounded-full px-2 text-sm font-bold ${t.urgent ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t.count > 99 ? '99+' : t.count}</span>
                  <span className="line-clamp-2">{ar ? t.ar : t.en}</span>
                </span>
                <Arrow className="h-4 w-4 flex-shrink-0 opacity-50" />
              </Link>
            ))}
          </div>
          {rest.length > 0 && (
            <div className="mt-2">
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-10 items-center gap-1 text-sm font-semibold text-indigo-700">
                <ChevronDown className={`h-4 w-4 transition ${more ? 'rotate-180' : ''}`} />
                {more ? L('Show less', 'اعرض أقل') : L(`More (${rest.length})`, `المزيد (${rest.length})`)}
              </button>
              {more && (
                <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {rest.map((t) => (
                    <li key={t.key}>
                      <Link href={t.href} className="flex min-h-10 items-center justify-between gap-2 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                        <span className="truncate">{ar ? t.ar : t.en}</span>
                        <span className={`shrink-0 text-xs font-bold ${t.urgent ? 'text-rose-700' : 'text-slate-500'}`}>{t.count > 99 ? '99+' : t.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
