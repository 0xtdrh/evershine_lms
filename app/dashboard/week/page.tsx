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
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notificationHref } from '@/lib/notifications/links'
import { useSession } from 'next-auth/react'
import { AccessDenied } from '@/components/AccessDenied'
import { HomeActivityFamily } from '@/components/portal/HomeActivityFamily'
import { cairoToday } from '@/lib/dates/cairo'

interface Kid {
  studentId: string; firstName: string; learning: boolean; media: boolean
  sessions: number; attended: number; homeworkDone: number; homeworkOpen: number
  report: { id: string; date: string } | null
  next: { date: string; time: string; group: string } | null
  mark: number | null; nova: { points: number; badges: string[] } | null; gym: { days: number; pct: number } | null; photo: { url: string; caption: string | null } | null
}
interface Week { friday: string; from: string; to: string; children: Kid[]; more: { id: string; title: string; titleAr: string | null; message: string; messageAr: string | null; type: string; relatedId: string | null }[] }

const shift = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })
const wday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })
const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? L('am', 'ص') : L('pm', 'م')}` }

export default function WeekPage() {
  const ar = useI18n().locale === 'ar'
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
              {(k.mark !== null || k.nova || k.gym) && <ul className="space-y-1 text-sm text-slate-700" data-testid="week-extras">
                {k.mark !== null && <li>{L('Homework mark', 'درجة الواجب')}: <b>{k.mark}%</b></li>}
                {k.nova && <li>{L('Nova', 'نوفا')}: {k.nova.points > 0 && <b>+{k.nova.points} {L('points', 'نقطة')}</b>}{k.nova.badges.length > 0 && <> {L('new badge', 'شارة جديدة')}: <b>{k.nova.badges.join('، ')}</b></>}</li>}
                {k.gym && <li>{L('Brain gym', 'جيم المخ')}: <b>{L(`${k.gym.days} day(s)`, arCount(k.gym.days, AR_NOUN.day))}</b> · {k.gym.pct}% {L('right', 'صح')}</li>}
              </ul>}
              {k.photo && <figure><img src={k.photo.url} alt={k.photo.caption ?? k.firstName} loading="lazy" className="max-h-64 w-full rounded-xl object-cover" />{k.photo.caption && <figcaption className="mt-1 text-xs text-slate-600">{k.photo.caption}</figcaption>}</figure>}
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
      {!!data?.more.length && <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid="week-more"><h2 className="mb-1 font-bold text-slate-900">{L('Also this week', 'كمان الأسبوع ده')}</h2><ul className="divide-y divide-slate-100">{data.more.map((m) => { const href = notificationHref(m.type, m.relatedId, session?.user?.role), text = <><span className="block font-semibold text-slate-800">{ar ? m.titleAr ?? m.title : m.title}</span><span className="block text-xs text-slate-600">{ar ? m.messageAr ?? m.message : m.message}</span></>; return <li key={m.id}>{href ? <Link href={href} className="block min-h-11 py-2">{text}</Link> : <div className="min-h-11 py-2">{text}</div>}</li> })}</ul></section>}
    </div>
  )
}
