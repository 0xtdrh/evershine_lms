'use client'

/** Phase C: student and parent ratings — averages per instructor, latest surveys, low ratings. */

import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Loader2, Star } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { sessionDay } from '@/lib/dates/session-day'
import { CourseRatingsPanel } from '@/components/ratings/CourseRatingsPanel'
import { RatingQuestionsCard } from '@/components/ratings/RatingQuestionsCard'

interface Overview {
  since: string
  questions?: { id: string; en: string; ar: string; count: number; average: number | null }[]
  totals: { sessionFaces: number | null; sessionCount: number; instructor: number | null; sessionsQ: number | null; company: number | null; surveyCount: number }
  byTeacher: { teacherId: string; name: string; sessionFaces: number | null; sessionCount: number; instructor: number | null; sessionsQ: number | null; company: number | null; surveyCount: number }[]
  latestSurveys: { id: string; student: string; studentId: string; group: string; kind: string; instructor: string; sessionsRating: number; teacherRating: number; companyRating: number; comment: string | null; createdAt: string }[]
  lowSessions: { id: string; student: string; studentId: string; group: string; date: string; rating: number; comment: string | null; byRole: string }[]
}

const n = (v: number | null, of: number) => (v == null ? '—' : `${v} / ${of}`)
const tone = (v: number | null, of: number) => (v == null ? '' : v / of < 0.5 ? 'text-rose-600' : v / of < 0.75 ? 'text-amber-600' : 'text-emerald-700')

export default function RatingsPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const role = session?.user?.role
  const { can, ready: permsReady } = useMyPermissions() // effective permissions (Permissions page + overrides)
  const [days, setDays] = useState('90')
  const allowed = can('ratings', 'read')
  const { data, isLoading } = useQuery({ queryKey: ['ratings-overview', days], queryFn: () => fetchApi<Overview>(`/api/ratings/overview?days=${days}`), enabled: allowed })
  if (!role) return null
  if (role && !permsReady) return null
  if (!allowed) return <AccessDenied title={L('Ratings', 'التقييمات')} message="You don't have access to ratings." />
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Star className="h-7 w-7 fill-amber-400 text-amber-400" /> {L('Ratings', 'التقييمات')}</h1>
          <p className="mt-1 text-sm text-slate-500">{L('After each session students answer a few short questions (stars; for young children the parent answers with faces). Parents rate the sessions, the instructor and TechNova at the end of each month. Instructors only see their own averages.', 'بعد كل حصة الطالب بيجاوب على أسئلة قصيرة بنجوم، والطفل الصغير ولي أمره بيجاوب بوجوه. وأولياء الأمور بيقيّموا الحصص والمدرب وTechNova آخر كل شهر. والمدرب بيشوف متوسطاته بس.')}</p>
        </div>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{[['30', L('Last 30 days', 'آخر 30 يوم')], ['90', L('Last 3 months', 'آخر 3 شهور')], ['180', L('Last 6 months', 'آخر 6 شهور')], ['365', L('Last year', 'آخر سنة')]].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {isLoading || !data ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              [L('Sessions (students)', 'الحصص (الطلاب)'), data.totals.sessionFaces, 4, data.totals.sessionCount],
              [L('Instructors (parents)', 'المدربين (أولياء الأمور)'), data.totals.instructor, 5, data.totals.surveyCount],
              [L('Sessions (parents)', 'الحصص (أولياء الأمور)'), data.totals.sessionsQ, 5, data.totals.surveyCount],
              [L('TechNova (parents)', 'TechNova (أولياء الأمور)'), data.totals.company, 5, data.totals.surveyCount],
            ].map(([label, v, of, count]) => (
              <Card key={label as string}><CardContent className="pt-5">
                <p className="text-xs text-slate-500">{label as string}</p>
                <p className={`text-2xl font-bold ${tone(v as number | null, of as number)}`}>{n(v as number | null, of as number)}</p>
                <p className="text-xs text-slate-400">{count as number} {L('answers', 'رد')}</p>
              </CardContent></Card>
            ))}
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">{L('By instructor', 'حسب المدرب')}</CardTitle><CardDescription>{L('Lowest first.', 'الأقل الأول.')}</CardDescription></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">{L('Instructor', 'المدرب')}</th><th>{L('Sessions (students)', 'الحصص (الطلاب)')}</th><th>{L('Instructor (parents)', 'المدرب (أولياء الأمور)')}</th><th>{L('Sessions (parents)', 'الحصص (أولياء الأمور)')}</th><th>{L('TechNova (parents)', 'TechNova (أولياء الأمور)')}</th></tr></thead>
                <tbody>
                  {data.byTeacher.map((t) => (
                    <tr key={t.teacherId} className="border-t border-slate-100">
                      <td className="py-1.5 font-medium">{t.name}</td>
                      <td className={tone(t.sessionFaces, 4)}>{n(t.sessionFaces, 4)} <span className="text-xs text-slate-400">({t.sessionCount})</span></td>
                      <td className={tone(t.instructor, 5)}>{n(t.instructor, 5)} <span className="text-xs text-slate-400">({t.surveyCount})</span></td>
                      <td className={tone(t.sessionsQ, 5)}>{n(t.sessionsQ, 5)}</td>
                      <td className={tone(t.company, 5)}>{n(t.company, 5)}</td>
                    </tr>
                  ))}
                  {!data.byTeacher.length && <tr><td colSpan={5} className="py-4 text-center text-slate-500">{L('No ratings yet.', 'لسه مفيش تقييمات.')}</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">{L('Latest parent surveys', 'آخر استبيانات أولياء الأمور')}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.latestSurveys.map((s) => (
                  <div key={s.id} className={`rounded-lg border p-2.5 text-sm ${Math.min(s.sessionsRating, s.teacherRating, s.companyRating) <= 2 ? 'border-rose-200 bg-rose-50/40' : 'border-slate-100'}`}>
                    <div className="flex flex-wrap justify-between gap-2">
                      <Link href={`/dashboard/students/${s.studentId}`} className="font-medium text-indigo-700 hover:underline">{s.student}</Link>
                      <span className="text-xs text-slate-400">{new Date(s.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))} · {s.kind === 'LEVEL' ? L('level', 'نهاية مستوى') : L('month', 'نهاية شهر')}</span>
                    </div>
                    <p className="text-xs text-slate-500">{s.group} · {s.instructor}</p>
                    <p className="text-xs">{L('Sessions', 'الحصص')} {s.sessionsRating}{L('/5 · Instructor', '/5 · المدرب')} {s.teacherRating}/5 · TechNova {s.companyRating}/5</p>
                    {s.comment && <p className="mt-1 text-slate-700">“{s.comment}”</p>}
                  </div>
                ))}
                {!data.latestSurveys.length && <p className="text-sm text-slate-500">{L('No surveys yet.', 'لسه مفيش استبيانات.')}</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">{L('Sessions rated 🙁', 'حصص اتقيّمت 🙁')}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.lowSessions.map((s) => (
                  <div key={s.id} className="rounded-lg border border-rose-100 p-2.5 text-sm">
                    <Link href={`/dashboard/students/${s.studentId}`} className="font-medium text-indigo-700 hover:underline">{s.student}</Link>
                    <p className="text-xs text-slate-500">{s.group} · {L(sessionDay(s.date, false), sessionDay(s.date, true))} {L('· by', '· من')} {s.byRole === 'PARENT' ? L('parent', 'ولي الأمر') : L('student', 'الطالب')}</p>
                    {s.comment && <p className="mt-1 text-slate-700">“{s.comment}”</p>}
                  </div>
                ))}
                {!data.lowSessions.length && <p className="text-sm text-slate-500">{L('None. 👌', 'مفيش. 👌')}</p>}
              </CardContent>
            </Card>
          </div>
          <CourseRatingsPanel days={days} />
          <RatingQuestionsCard averages={data.questions ?? []} />
        </>
      )}
    </div>
  )
}
