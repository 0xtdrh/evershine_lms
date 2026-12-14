'use client'

/** S224 pilot (owner 4/12): the live lessons of the last 30 days — group, lesson, instructor, how many joined, attendance saved,
 *  how long, and the instructor's one-tap opinion. Managers of the places (learning_followup:approve). */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'

interface Row { id: string; group: string; lesson: string; by: string; startedAt: string; minutes: number | null; joined: number; attendanceSaved: boolean; feedback: number | null; feedbackNote: string | null; open: boolean }
const FACE: Record<number, string> = { 3: '😀', 2: '😐', 1: '😞' }
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })

export default function LiveLessonsPage() {
  useI18n()
  const { data, isLoading, error } = useQuery({ queryKey: ['live-list'], queryFn: () => fetchApi<Row[]>('/api/live?days=30') })
  if (isLoading) return <PageSkeleton variant="list" rows={4} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message}</p>
  const rated = data.filter((r) => r.feedback)
  const good = rated.filter((r) => r.feedback === 3).length
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Live lessons', 'الحصص المباشرة')}</h1>
        <p className="text-sm text-slate-500">{L('The last 30 days. The instructor starts one from the group’s lessons (attendance screen).', 'آخر 30 يوم. المدرب بيبدأها من دروس الجروب (شاشة الحضور).')}</p>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{data.length}</p><p className="text-xs text-slate-500">{L('lessons', 'حصة')}</p></div>
        <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{data.length ? Math.round(data.reduce((s, r) => s + r.joined, 0) / data.length) : 0}</p><p className="text-xs text-slate-500">{L('joined on average', 'متوسط اللي دخلوا')}</p></div>
        <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{rated.length ? `${Math.round((good / rated.length) * 100)}%` : '—'}</p><p className="text-xs text-slate-500">{L('instructors happy', 'المدربين مبسوطين')}</p></div>
      </div>
      {!data.length && <p className="py-8 text-center text-sm text-slate-500">{L('No live lessons yet.', 'لسه مفيش حصص مباشرة.')}</p>}
      {data.map((r) => (
        <Link key={r.id} href={`/dashboard/live/${r.id}`} className="block rounded-2xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-300">
          <div className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{r.group}</span><span className="text-xl">{r.feedback ? FACE[r.feedback] : r.open ? '🔴' : ''}</span></div>
          <p className="text-xs text-slate-500">{r.lesson} · {r.by} · {when(r.startedAt)}{r.minutes !== null ? ` · ${L(`${r.minutes} min`, arCount(r.minutes, AR_NOUN.minute))}` : ` · ${L('running now', 'شغالة دلوقتي')}`}</p>
          <p className="mt-1 text-xs text-slate-600">{r.joined} {L('joined', 'دخلوا')} · {r.attendanceSaved ? L('attendance saved', 'الحضور اتحفظ') : L('attendance not saved', 'الحضور لسه ماتحفظش')}</p>
          {r.feedbackNote && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-700">«{r.feedbackNote}»</p>}
        </Link>
      ))}
    </div>
  )
}
