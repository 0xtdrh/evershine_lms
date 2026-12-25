'use client'

/** 3-أ (S208): the practical work the child did in class, after the instructor accepted it. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'

interface Work { id: string; kind: string; text: string | null; at: string; titleAr: string; titleEn: string; stars: number | null }
export function PracticeWorks({ studentId }: { studentId: string }) {
  const { pick } = useI18n()
  const { data } = useQuery({ queryKey: ['practice', studentId], queryFn: () => fetchApi<Work[]>(`/api/students/practice?studentId=${studentId}`), retry: false })
  if (!data?.length) return null
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
      <h2 className="font-semibold text-slate-900">🛠️ {L('My practical work in class', 'شغلي العملي في الحصة')}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {data.map((w) => (
          <figure key={w.id} className="space-y-1 rounded-xl bg-slate-50 p-2 text-xs">
            {w.kind === 'PHOTO' ? <a href={`/api/live/evidence/${w.id}`} target="_blank" rel="noopener noreferrer"><img src={`/api/live/evidence/${w.id}`} alt={pick(w.titleEn, w.titleAr)} loading="lazy" className="aspect-video w-full rounded-lg object-cover" /></a>
              : w.kind === 'LINK' ? <a href={w.text ?? '#'} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-indigo-700 underline">{L('Open the project', 'افتح المشروع')}</a>
              : <pre dir="ltr" className="max-h-28 overflow-auto">{w.text}</pre>}
            <figcaption className="text-slate-600">{pick(w.titleEn, w.titleAr)}{w.stars !== null ? ` · ⭐ ${w.stars}%` : ''}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}
