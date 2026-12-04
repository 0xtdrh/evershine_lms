'use client'

/**
 * S369 (screens batch 1): ONE line above a list — «what is waiting for you here» — the first today task (lib/today) that
 * belongs to this screen (lib/screens/numbers.ts ATTENTION) and has a count. Shares the home page's cache ('today-tasks').
 */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { BellRing, ChevronLeft, ChevronRight } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { useI18n } from '@/lib/i18n/client'
import { attentionFor, type Screen } from '@/lib/screens/numbers'

interface Task { key: string; en: string; ar: string; href: string; urgent: boolean; count: number }

export function AttentionLine({ screen }: { screen: Screen }) {
  const ar = useI18n().locale === 'ar'
  const { data } = useQuery({ queryKey: ['today-tasks'], queryFn: () => fetchApi<{ tasks: Task[] }>('/api/today'), staleTime: 60_000 })
  const t = data ? attentionFor(screen, data.tasks) as Task | null : null
  if (!t) return null
  const Arrow = ar ? ChevronLeft : ChevronRight
  return (
    <Link href={t.href} data-testid="attention-line"
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition hover:shadow-sm ${t.urgent ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
      <BellRing className="h-4 w-4 shrink-0" />
      <span className={`flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-xs font-bold text-white ${t.urgent ? 'bg-rose-600' : 'bg-amber-600'}`}>{t.count > 99 ? '99+' : t.count}</span>
      <span className="min-w-0 flex-1 truncate">{ar ? t.ar : t.en}</span>
      <Arrow className="h-4 w-4 shrink-0" />
    </Link>
  )
}
