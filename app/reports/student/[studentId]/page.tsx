'use client'

/** Phase C: printable monthly / level report (outside the dashboard so it prints clean). ?kind=MONTHLY|LEVEL&group=<id> */

import { use } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { ArrowLeft, Printer } from 'lucide-react'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { ReportLmsPart, type LmsPart, type ReportEvent, PlayPart, type ReportPlay } from '@/components/reports/ReportLmsPart'
import { PaperFoot } from '@/components/prints/PaperFoot'

interface Row { n: number; of: number; date: string; status: string; excuseReason: string | null }
interface Stats { sessions: number; present: number; late: number; absent: number; excused: number; pct: number | null }
interface Result { homeworkScore: number | null; taskScore: number | null; instructorScore: number | null; projectScore: number | null; mcqScore: number | null; finalScore: number | null; passed: boolean | null; instructorFeedback: string | null; certificate: string | null }
interface GroupSummary { label: string; course: string | null; level: string | null; cycleNumber: number; cyclesInLevel: number }
interface Report {
  kind: 'MONTHLY' | 'LEVEL'
  student: { name: string; registrationNumber: string; campus: string }
  group?: GroupSummary
  sessions?: Row[]
  stats: Stats
  perfect?: boolean
  sessionRatings: { average: number | null; count: number; outOf: number }
  result: Result | null
  course?: string | null
  level?: string
  months?: (GroupSummary & { stats: Stats; perfect: boolean; sessions: Row[] })[]
  recommendation?: { action: string; text: string; textAr?: string } | null
  lms?: LmsPart | null
  events?: ReportEvent[]
  play?: ReportPlay | null
  nextLevel?: { nextLevel: string | null; asked: boolean } | null
  viewer?: string
}

// translation 2-ب (8/12): the parent's monthly / level report follows the chosen language
const statusText = (s: string) => ({ PRESENT: L('Present', 'حاضر'), LATE: L('Late', 'متأخر'), ABSENT: L('Absent', 'غايب'), EXCUSED: L('Absent (excused)', 'غايب (بعذر)') } as Record<string, string>)[s] ?? s
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
const score = (v: number | null) => (v == null ? '—' : `${Math.round(v)}`)

function SessionsTable({ rows }: { rows: Row[] }) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead><tr className="border-b border-black text-start"><th className="py-1">{L('Session', 'الحصة')}</th><th>{L('Date', 'التاريخ')}</th><th>{L('Attendance', 'الحضور')}</th></tr></thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.date} className="border-b border-gray-200">
            <td className="py-1">{s.n} {L('of', 'من')} {s.of}</td>
            <td>{fmt(s.date)}</td>
            <td>{statusText(s.status)}{s.excuseReason ? ` — ${s.excuseReason}` : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function StatsLine({ s, perfect }: { s: Stats; perfect?: boolean }) {
  return (
    <p className="my-2 text-sm">
      {L('Attendance', 'الحضور')} <strong>{s.pct ?? '—'}%</strong> · {L('present', 'حاضر')} {s.present} · {L('late', 'متأخر')} {s.late} · {L('absent', 'غايب')} {s.absent} · {L('excused', 'بعذر')} {s.excused}
      {perfect && <span className="ms-2 rounded-full border border-amber-500 px-2 py-0.5 text-xs font-bold text-amber-700">★ {L('Perfect attendance', 'حضور كامل')}</span>}
    </p>
  )
}

function ReportView({ studentId }: { studentId: string }) {
  const sp = useSearchParams()
  const { locale, dir } = useI18n()
  const ar = locale === 'ar'
  const kind = sp.get('kind') ?? 'MONTHLY'
  const group = sp.get('group') ?? ''
  const { data: r, error, isLoading } = useQuery({
    queryKey: ['student-report', studentId, kind, group],
    queryFn: () => fetchApi<Report>(`/api/students/${studentId}/reports?kind=${kind}&group=${group}`),
    retry: false,
  })
  if (error) return <div className="p-6 text-sm"><p className="mb-2 text-red-600">{(error as Error).message}</p><Link href={`/login?callbackUrl=${encodeURIComponent(typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search)}`} className="text-blue-600 underline">{L('Sign in', 'تسجيل الدخول')}</Link></div>
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <style>{'@media print { @page { size: A4; margin: 12mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap justify-center gap-2 px-4 print:hidden">
        <Button variant="outline" onClick={() => (history.length > 1 ? history.back() : (window.location.href = '/dashboard'))}><ArrowLeft className="me-2 h-4 w-4 rtl:rotate-180" /> {L('Back', 'رجوع')}</Button>
        <Button onClick={() => window.print()}><Printer className="me-2 h-4 w-4" /> {L('Print / save as PDF', 'اطبع / احفظ PDF')}</Button>
        <LanguageSwitch />
      </div>
      {isLoading || !r ? <p className="text-center text-sm text-gray-500">{L('Loading…', 'بيحمّل…')}</p> : (
        <div className="mx-auto max-w-3xl bg-white p-6 text-sm text-black shadow print:shadow-none">
          <div className="mb-3 flex items-start justify-between border-b-2 border-black pb-2">
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/bglogo.png" alt="TechNova" className="h-10 w-auto" />
              <div><div className="text-lg font-bold">TechNova</div><div className="text-xs">STEM · Robotics · Programming</div></div>
            </div>
            <div className="text-end">
              <div className="font-bold">{r.kind === 'LEVEL' ? 'LEVEL REPORT · تقرير المستوى' : 'MONTHLY REPORT · التقرير الشهري'}</div>
              <div className="text-xs">{new Date().toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo' })}</div>
            </div>
          </div>
          <p className="mb-1 text-base"><strong>{r.student.name}</strong> · {r.student.registrationNumber} · {r.student.campus}</p>

          {r.kind === 'MONTHLY' && r.group && (
            <>
              <p className="mb-2 text-gray-700">{r.group.course}{r.group.level ? ` · ${r.group.level}` : ''} · {L('month', 'شهر')} {r.group.cycleNumber} {L('of', 'من')} {r.group.cyclesInLevel} · {r.group.label}</p>
              <StatsLine s={r.stats} perfect={r.perfect} />
              <SessionsTable rows={r.sessions ?? []} />
            </>
          )}

          {r.kind === 'LEVEL' && (
            <>
              <p className="mb-2 text-gray-700">{r.course} · {r.level}</p>
              <h3 className="mt-3 border-b border-gray-400 font-bold">{L('Attendance', 'الحضور')}</h3>
              <StatsLine s={r.stats} />
              {(r.months ?? []).map((m) => (
                <div key={m.label + m.cycleNumber} className="mb-3">
                  <p className="text-xs font-semibold">{m.cyclesInLevel > 1 ? `${L('Month', 'شهر')} ${m.cycleNumber}` : m.label} — {m.stats.pct ?? '—'}%{m.perfect ? ` ★ ${L('perfect attendance', 'حضور كامل')}` : ''}</p>
                  <SessionsTable rows={m.sessions} />
                </div>
              ))}
            </>
          )}

          <h3 className="mt-4 border-b border-gray-400 font-bold">{L('How the sessions felt', 'الحصص كانت عاملة إزاي')}</h3>
          <p className="my-1">{r.sessionRatings.count ? L(`Average ${r.sessionRatings.average} / ${r.sessionRatings.outOf} from ${r.sessionRatings.count} session rating(s).`, `المتوسط ${r.sessionRatings.average} / ${r.sessionRatings.outOf} من ${r.sessionRatings.count} تقييم حصة.`) : L('No session ratings yet.', 'لسه مفيش تقييمات للحصص.')}</p>

          {r.result && (
            <>
              <h3 className="mt-4 border-b border-gray-400 font-bold">{L('Result', 'النتيجة')}</h3>
              <table className="my-1 w-full text-xs">
                <tbody>
                  <tr><td>{L('Homework', 'الواجب')}</td><td>{score(r.result.homeworkScore)}</td><td>{L('Tasks', 'المهام')}</td><td>{score(r.result.taskScore)}</td><td>{L('Project', 'المشروع')}</td><td>{score(r.result.projectScore)}</td></tr>
                  <tr><td>{L('Instructor', 'المدرب')}</td><td>{score(r.result.instructorScore)}</td><td>{L('Quiz', 'الكويز')}</td><td>{score(r.result.mcqScore)}</td><td className="font-bold">{L('Final', 'النهائي')}</td><td className="font-bold">{score(r.result.finalScore)}{r.result.passed != null ? (r.result.passed ? ` — ${L('passed', 'نجح')}` : ` — ${L('not passed', 'مانجحش')}`) : ''}</td></tr>
                </tbody>
              </table>
              {r.result.instructorFeedback && <p className="my-1"><strong>{L('Instructor:', 'المدرب:')}</strong> {r.result.instructorFeedback}</p>}
              {r.result.certificate && <p className="my-1"><strong>{L('Certificate:', 'الشهادة:')}</strong> {r.result.certificate}</p>}
            </>
          )}

          {r.recommendation && (
            <>
              <h3 className="mt-4 border-b border-gray-400 font-bold">{L('Recommendation', 'التوصية')}</h3>
              <p className="my-1">{ar && r.recommendation.textAr ? r.recommendation.textAr : r.recommendation.text}</p>
            </>
          )}
          <PlayPart play={r.play} ar={ar} />
          <ReportLmsPart lms={r.lms} events={r.events} kind={r.kind} nextLevel={r.nextLevel} studentId={studentId} groupId={group} isParent={r.viewer === 'PARENT'} />
          <PaperFoot paper="studentMonth" />
          <p className="mt-4 text-[11px] text-gray-500">{L('This report is prepared automatically from attendance, ratings, results, homework, quizzes and the session reports.', 'التقرير ده بيتعمل لوحده من الحضور والتقييمات والنتايج والواجبات والكويزات وتقارير الحصص.')}</p>
        </div>
      )}
    </div>
  )
}

export default function StudentReportPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = use(params)
  return <I18nProvider><ReportView studentId={studentId} /></I18nProvider>
}
