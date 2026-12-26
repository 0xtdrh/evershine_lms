'use client'

/** N1: Nova Daily card for the parent («أولادي ← مستواه») — streak, last day played, the skills (the child vs itself). Nothing while off. */
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { SKILL_NAMES, type Skill } from '@/lib/daily/rules'
import { MonthReport } from './MonthReport'

type S = null | { streak: { days: number; playedToday: boolean }; skills: { skill: Skill; level: number }[]; total: number; lastDay: string | null }

export function DailyCard({ studentId, self }: { studentId?: string; self?: boolean }) {
  const { data } = useQuery({ queryKey: ['daily-card', studentId ?? 'me'], queryFn: () => fetchApi<S | { allowed: boolean; streak?: unknown }>(studentId ? `/api/daily?studentId=${studentId}` : '/api/daily'), staleTime: 60_000, retry: false })
  if (!data || ('allowed' in data && !data.allowed)) return null
  const d = data as Exclude<S, null>
  const top = [...d.skills].filter((s) => s.level > 0).sort((a, b) => b.level - a.level).slice(0, 3)
  return (
    <section data-testid="daily-card" className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white p-4">
      <div className="flex items-center justify-between"><p className="text-sm font-bold">🧠 Nova Daily</p><span className="text-lg font-extrabold">🔥 {d.streak.days}</span></div>
      <p className="mt-1 text-xs text-slate-600">{d.streak.playedToday ? L('Played today ✅', 'لعب النهارده ✅') : L('Not played today yet', 'لسه مالعبش النهارده')}</p>
      {top.length > 0 && <ul className="mt-2 flex flex-wrap gap-1 text-xs">{top.map((s) => <li key={s.skill} className="rounded-full bg-white px-2 py-0.5 border">{L(SKILL_NAMES[s.skill][0], SKILL_NAMES[s.skill][1])} {'●'.repeat(s.level)}</li>)}</ul>}
      {!self && studentId && <div className="mt-3"><MonthReport studentId={studentId} /></div>}
      {self && <Link href="/dashboard/daily" className="mt-3 inline-flex h-10 items-center rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white">{L('Play today\'s game', 'العب لعبة النهارده')}</Link>}
    </section>
  )
}
