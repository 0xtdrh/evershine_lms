'use client'
/** S2770: one card at the top of the student's learning page — back to the lesson he left, in one press. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { PlayCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import type { ContinueLesson } from '@/lib/lms/continue'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export function ContinueCard() {
  const { pick } = useI18n()
  const { data: c } = useQuery({ queryKey: ['continue-lesson'], queryFn: () => fetchApi<ContinueLesson | null>('/api/lessons/continue'), retry: false })
  if (!c) return null
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0
  return (
    <Link href={`/dashboard/my-lessons/${c.sessionId}?g=${c.groupId}`} data-testid="continue-lesson" className="flex min-h-16 items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
      <PlayCircle className="h-10 w-10 shrink-0 text-indigo-600" aria-hidden />
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block text-xs font-semibold text-indigo-700">{c.next ? L('Your next lesson', 'الدرس اللي بعده') : L('Carry on from where you stopped', 'كمّل من مكان ما وقفت')}</span>
        <span className="block truncate font-semibold text-slate-900">{c.number}. {pick(c.titleEn, c.titleAr)}</span>
        <span className="block truncate text-xs text-slate-600">{c.course}{c.video && ` · ${L('the video stopped at', 'الفيديو وقف عند')} ${clock(c.video.at)}`}</span>
        {!c.next && c.total > 0 && <span className="block h-1.5 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} /></span>}
      </span>
    </Link>
  )
}
