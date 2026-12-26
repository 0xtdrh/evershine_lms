'use client'

/** S157 (owner 3/12): my open tasks that fall in the calendar's week / month, next to the sessions. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { shortDay } from '@/lib/dates/session-day'
import { taskTitleIn } from '@/lib/work/auto-title'

interface T { id: string; title: string; autoKind?: string | null; status: string; dueDate: string | null; priority: string; late: boolean }

export function CalendarTasks({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['work', 'MINE', 'calendar'], queryFn: () => fetchApi<{ tasks: T[] }>('/api/work/tasks?scope=MINE&status=OPEN'), retry: false })
  if (!data) return null
  const today = cairoToday()
  const list = data.tasks.filter((t) => t.dueDate && ((t.dueDate >= from && t.dueDate <= to) || (t.dueDate < today && t.late))).sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
  if (!list.length) return null
  return (
    <section className="no-print space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900">✅ {L('My tasks in this period', 'مهامي في الفترة دي')}</h2>
        <Link href="/dashboard/work" className="text-xs text-indigo-600">{L('All tasks', 'كل المهام')}</Link>
      </div>
      {list.map((t) => (
        <Link key={t.id} href="/dashboard/work" className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 hover:bg-slate-50">
          <span className="min-w-0 flex-1 truncate">{t.priority === 'URGENT' ? '🔥 ' : ''}{taskTitleIn(t.title, t.autoKind, L('en', 'ar') as 'en' | 'ar')}</span>
          <span className={`shrink-0 text-xs ${t.late ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{t.late ? L('late', 'متأخرة') + ' · ' : ''}{shortDay(t.dueDate!, L('en', 'ar') === 'ar')}</span>
        </Link>
      ))}
    </section>
  )
}
