'use client'

/**
 * S637 «your child's week» (owner 9/12): the Friday message opens here — per child: attendance, homework sent / left,
 * the session report of the week, the next session; the weeks before with ‹ ›. Money is never here.
 */

import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, FileText, PencilLine } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useSession } from 'next-auth/react'
import { AccessDenied } from '@/components/AccessDenied'
import { HomeActivityFamily } from '@/components/portal/HomeActivityFamily'
import { cairoToday } from '@/lib/dates/cairo'

interface Kid {
  studentId: string; firstName: string; learning: boolean; media: boolean
  sessions: number; attended: number; homeworkDone: number; homeworkOpen: number
  report: { id: string; date: string } | null
  next: { date: string; time: string; group: string } | null
}
interface Week { friday: string; from: string; to: string; children: Kid[] }

const shift = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })
const wday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })
const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? L('am', 'ص') : L('pm', 'م')}` }

export default function WeekPage() {
  useI18n()
  const { data: session } = useSession()
  const router = useRouter()
  const w = useSearchParams().get('w')
  const allowed = ['PARENT', 'GUARDIAN'].includes(session?.user?.role ?? '')
  const { data, isLoading } = useQuery({ queryKey: ['family-week', w ?? 'last'], queryFn: () => fetchApi<Week>(`/api/guardian-portal/week${w ? `?w=${w}` : ''}`), enabled: allowed })
  if (session && !allowed) return <AccessDenied title={L("Your child's week", 'أسبوع ابنك')} message={L('For parents and guardians.', 'لولي الأمر.')} />
  const go = (n: number) => data && router.replace(`/dashboard/week?w=${shift(data.friday, n * 7)}`)
  const today = cairoToday()
  const lastFri = (() => { const d = new Date(`${today}T00:00:00Z`); return shift(today, -((d.getUTCDay() + 2) % 7)) })()
  return (
    <div className="mx-auto max-w-xl space-y-4 pb-8 lg:max-w-5xl">
      <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><CalendarDays className="h-6 w-6 text-sky-700" aria-hidden />{L("Your children's week", 'أسبوع ولادك')}</h1>
      {data && (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-2 py-1">
          <button type="button" onClick={() => go(-1)} className="inline-flex h-11 w-11 items-center justify-center" aria-label={L('Week before', 'الأسبوع اللي قبله')}><ChevronRight className="h-5 w-5 rtl:rotate-0 ltr:rotate-180" /></button>
          <span className="text-sm font-semibold text-slate-700">{day(data.from)} – {day(data.to)}</span>
          <button type="button" onClick={() => go(1)} disabled={shift(data.friday, 7) > today} className="inline-flex h-11 w-11 items-center justify-center disabled:opacity-30" aria-label={L('Week after', 'الأسبوع اللي بعده')}><ChevronLeft className="h-5 w-5 rtl:rotate-0 ltr:rotate-180" /></button>
        </div>
      )}
      {isLoading && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />}
      {data && !data.children.length && <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{L('No child registered yet.', 'لسه مفيش طفل متسجل.')}</p>}
      {/* laptop review 9/12: two children side by side on a wide screen */}
      <div className="grid items-start gap-4 lg:grid-cols-2">{data?.children.map((k) => (
        <section key={k.studentId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="week-child">
          <h2 className="text-lg font-bold text-slate-900">{k.firstName}</h2>
          {k.learning ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-2"><div className="text-xl font-bold text-slate-900" data-testid="week-attended">{k.attended}/{k.sessions}</div><div className="text-xs text-slate-500">{L('attended', 'حضر')}</div></div>
                <div className="rounded-xl bg-slate-50 p-2"><div className="text-xl font-bold text-emerald-700">{k.homeworkDone}</div><div className="text-xs text-slate-500">{L('homework sent', 'واجب سلّمه')}</div></div>
                <div className="rounded-xl bg-slate-50 p-2"><div className={`text-xl font-bold ${k.homeworkOpen ? 'text-amber-700' : 'text-slate-900'}`}>{k.homeworkOpen}</div><div className="text-xs text-slate-500">{L('homework left', 'واجب فاضل')}</div></div>
              </div>
              {/* night 25/12: it said «no sessions this week» on Friday morning, with today's session written right under it */}
              {!k.sessions && <p className="text-sm text-slate-500">{k.next && data && k.next.date <= data.to ? L('No session held yet this week.', 'لسه مفيش حصص اتعملت الأسبوع ده.') : L('No sessions this week.', 'مفيش حصص الأسبوع ده.')}</p>}
              <div className="flex flex-wrap gap-2">
                {k.report && <Link href={`/reports/session/${k.report.id}?student=${k.studentId}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-sky-700"><FileText className="h-4 w-4" aria-hidden />{L('Session report', 'تقرير الحصة')}</Link>}
                {k.homeworkOpen > 0 && <Link href={`/dashboard/my-children?child=${k.studentId}&tab=level`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-sky-700"><PencilLine className="h-4 w-4" aria-hidden />{L('Homework', 'الواجبات')}</Link>}
                {k.media && k.homeworkDone > 0 && <Link href={`/dashboard/profile?s=${k.studentId}&tab=works`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-sky-700"><ClipboardCheck className="h-4 w-4" aria-hidden />{L('His work', 'شغله')}</Link>}
              </div>
            </>
          ) : <p className="text-sm text-slate-500">{L('The branch follows learning with the other parent.', 'الفرع بيتابع التعليم مع ولي الأمر التاني.')}</p>}
          {k.learning && data.friday === lastFri && <HomeActivityFamily studentId={k.studentId} />}
          {k.next && <p className="text-sm text-slate-700">{L('Next session: ', 'الحصة الجاية: ')}<b>{wday(k.next.date)} · {hm(k.next.time)}</b> <span className="text-slate-500">· {k.next.group}</span></p>}
        </section>
      ))}</div>
    </div>
  )
}
