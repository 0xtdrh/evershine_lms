'use client'

import { cycleLabel } from '@/lib/i18n/labels'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FileText, Loader2 } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'

interface SessionEntry { id: string; date: string; status: string; sessionNumber: number | null; star: boolean; group: string; course: string; level: string }
interface Entry { kind: 'MONTHLY' | 'LEVEL'; classSectionId: string; title: string; subtitle: string; date: string | null }

/** Phase C: the student's monthly and level reports (portal tab + student page). */
/** «أولادي» (9/12, S608): `family` = newest first with «جديد» on the last 7 days + «ابعته واتساب» on monthly / level reports. */
export function StudentReportsList({ studentId, family = false }: { studentId: string; family?: boolean }) {
  useI18n() // U10 (12/12): re-render in the screen language («level report» stayed English)
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  const isNew = (d: string | null) => family && !!d && d.slice(0, 10) >= weekAgo && d.slice(0, 10) <= cairoToday()
  // the server sends the title in English («Level 1 — level report»)
  const titleOf = (e: Entry) => L(e.title, cycleLabel(e.title, 'ar').replace(/\blevel report\b/gi, 'تقرير المستوى'))
  const share = (e: Entry) => `https://wa.me/?text=${encodeURIComponent(`${titleOf(e)} — ${typeof location !== 'undefined' ? location.origin : ''}/reports/student/${studentId}?kind=${e.kind}&group=${e.classSectionId}`)}`
  const { data, isLoading } = useQuery({ queryKey: ['student-reports', studentId], queryFn: () => fetchApi<Entry[]>(`/api/students/${studentId}/reports`), enabled: !!studentId })
  const { data: sessions } = useQuery({ queryKey: ['student-session-reports', studentId], queryFn: () => fetchApi<SessionEntry[]>(`/api/students/${studentId}/session-reports`), enabled: !!studentId })
  const monthly = (data ?? []).filter((e) => e.kind === 'MONTHLY')
  const level = (data ?? []).filter((e) => e.kind === 'LEVEL')
  const item = (e: Entry) => (
    <div key={`${e.kind}-${e.classSectionId}`} className="flex items-stretch gap-2">
    <a href={`/reports/student/${studentId}?kind=${e.kind}&group=${e.classSectionId}`} target="_blank" rel="noopener noreferrer"
      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm hover:bg-slate-50">
      <div><p className="font-medium text-slate-800">{titleOf(e)}</p><p className="text-xs text-slate-500">{e.subtitle}{e.date ? ` · ${new Date(`${e.date}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}` : ''}</p></div>
      <span className="text-xs font-semibold text-indigo-700">{isNew(e.date) && <span className="me-2 rounded-full bg-sky-100 px-2 py-0.5 text-sky-800">{L('New', 'جديد')}</span>}{L('Open', 'افتح')}</span>
    </a>
    {/* S1285: the month in one card (picture to share) */}
    {e.kind === 'MONTHLY' && <a href={`/reports/month-card/${studentId}?group=${e.classSectionId}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-16 items-center justify-center rounded-lg border border-indigo-200 px-2 text-xs font-semibold text-indigo-700" data-testid="report-card">{L('Card', 'كارت')}</a>}
    {family && <a href={share(e)} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-16 items-center justify-center rounded-lg border border-emerald-200 px-2 text-xs font-semibold text-emerald-700" data-testid="report-share">{L('WhatsApp', 'واتساب')}</a>}
    </div>
  )
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><FileText className="h-5 w-5 text-indigo-600" /> {L('Reports', 'التقارير')}</CardTitle>
        <CardDescription>{L('A report after each session, at the end of each month and of each level. Open one to print or save it as PDF.', 'تقرير بعد كل حصة، وفي آخر كل شهر وكل مستوى. افتح أي واحد تطبعه أو تحفظه PDF.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!!sessions?.length && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-slate-500">{L('Session reports', 'تقارير الحصص')}</p>
            {sessions.slice(0, 20).map((e) => (
              <a key={e.id} href={`/reports/session/${e.id}?student=${studentId}`} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm hover:bg-slate-50">
                <div>
                  <p className="font-medium text-slate-800">{isNew(e.date) && <span className="me-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] text-sky-800">{L('New', 'جديد')}</span>}{e.star && '⭐ '}{e.course}{e.level ? ` · ${e.level}` : ''}{e.sessionNumber ? ` — ${L('session', 'حصة')} ${e.sessionNumber}` : ''}</p>
                  <p className="text-xs text-slate-500">{e.group} · {new Date(`${e.date}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}{e.status !== 'SENT' ? ` · ${L('draft', 'مسودة')}` : ''}</p>
                </div>
                <span className="text-xs font-semibold text-indigo-700">{L('Open', 'افتح')}</span>
              </a>
            ))}
          </div>
        )}
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : !data?.length ? (sessions?.length ? null : <p className="text-sm text-slate-500">{L('No reports yet.', 'لسه مفيش تقارير.')}</p>) : (
          <>
            {level.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold uppercase text-slate-500">{L('Level reports', 'تقارير المستوى')}</p>{level.map(item)}</div>}
            {monthly.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold uppercase text-slate-500">{L('Monthly reports', 'التقارير الشهرية')}</p>{monthly.map(item)}</div>}
          </>
        )}
      </CardContent>
    </Card>
  )
}
