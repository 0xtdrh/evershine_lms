'use client'
/** 2-هـ (S2747 / S2060): top of the student page for the team: one line per thing needed now, then small facts from the other screens. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'

interface Line { key: string; tone: 'bad' | 'wait' | 'info'; en: string; ar: string; href: string }
export function StudentNow({ studentId }: { studentId: string }) {
  useI18n()
  const { data } = useQuery({ queryKey: ['student-now', studentId], queryFn: () => fetchApi<{ needs: Line[]; facts: Line[]; siblings: { id: string; name: string }[] }>(`/api/students/${studentId}/now`), retry: false })
  if (!data || !(data.needs.length + data.facts.length + data.siblings.length)) return null
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="student-now">
      <h2 className="text-sm font-bold text-slate-900">{data.needs.length ? L('Needed now', 'المطلوب دلوقتي') : L('Nothing needed now ✓', 'مفيش حاجة مطلوبة دلوقتي ✓')}</h2>
      {data.needs.length > 0 && <ul className="space-y-1.5">{data.needs.map((n, i) => (
        <li key={i}><Link href={n.href} className={`flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium ${n.tone === 'bad' ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{L(n.en, n.ar)}</Link></li>
      ))}</ul>}
      <div className="flex flex-wrap gap-2 text-xs">
        {data.facts.map((n, i) => <Link key={i} href={n.href} className="inline-flex min-h-9 items-center rounded-full border border-slate-200 bg-slate-50 px-3 text-slate-700">{L(n.en, n.ar)}</Link>)}
        {data.siblings.map((b) => <Link key={b.id} href={`/dashboard/students/${b.id}`} className="inline-flex min-h-9 items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 text-indigo-800">{L('Sibling', 'أخ / أخت')}: {b.name}</Link>)}
      </div>
    </section>
  )
}
