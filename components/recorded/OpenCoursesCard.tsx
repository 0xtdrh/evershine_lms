'use client'

/**
 * 9-ب (owner 24/11 + «تطوير» 29/11): free courses open to every student, in «My lessons». One press opens it (no booking,
 * no invoice). Joined ones show the progress; from half way «liked it? book the full course».
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Gift, PlayCircle } from 'lucide-react'

interface Item { levelId: string; title: string; lessons?: number | null; until?: string | null; groupId?: string; progress?: { pct: number } | null; upsell?: { levelId: string; title: string } | null }
interface Child { studentId: string; child: string; available: Item[]; joined: Item[] }

const day = (d: string) => new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

export function OpenCoursesCard({ parent = false }: { parent?: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['open-courses'], queryFn: () => fetchApi<Child[]>('/api/recorded/open'), retry: false })
  const join = useMutation({
    mutationFn: (x: { studentId: string; levelId: string }) => fetchApi('/api/recorded/open/join', { method: 'POST', body: JSON.stringify(x) }),
    onSuccess: () => { notify.success(L('Opened — the lessons are below', 'اتفتح — الدروس تحت')); qc.invalidateQueries({ queryKey: ['open-courses'] }); qc.invalidateQueries({ queryKey: ['my-lessons'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const rows = (data ?? []).filter((c) => c.available.length || c.joined.length)
  if (!rows.length) return null
  return (
    <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900"><Gift className="h-4 w-4" aria-hidden /> {L('Free courses for you', 'كورسات هدية ليك')}</p>
      {rows.map((c) => (
        <div key={c.studentId} className="space-y-2">
          {parent && <p className="text-xs font-semibold text-slate-600">{c.child}</p>}
          {c.available.map((a) => (
            <div key={a.levelId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
              <span className="min-w-0 text-sm"><b className="block text-slate-900">{a.title}</b><span className="text-xs text-slate-500">{a.lessons ? L(`${a.lessons} lessons`, `${arCount(a.lessons, AR_NOUN.lesson)}`) : ''}{a.until ? L(` · open until ${day(a.until)}`, ` · مفتوح لحد ${day(a.until)}`) : ''}</span></span>
              <Button className="min-h-10 gap-1" disabled={join.isPending} onClick={() => join.mutate({ studentId: c.studentId, levelId: a.levelId })}><PlayCircle className="h-4 w-4" /> {L('Start', 'ابدأ')}</Button>
            </div>
          ))}
          {c.joined.map((j) => (
            <div key={j.levelId} className="space-y-2 rounded-xl bg-white p-3 text-sm">
              <div className="flex items-center justify-between gap-2"><b className="text-slate-900">{j.title}</b><span className="text-xs font-semibold text-emerald-700">{j.progress?.pct ?? 0}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, j.progress?.pct ?? 0)}%` }} /></div>
              {j.upsell && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
                  <span>{L(`Liked it? The full course: ${j.upsell.title}`, `عجبك؟ الكورس الكامل: ${j.upsell.title}`)}</span>
                  <Link href={parent ? '/dashboard/my-family' : '/dashboard/learning'} className="font-semibold underline">{parent ? L('Book', 'احجز') : L('Tell your parent', 'قول لولي أمرك')}</Link>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
