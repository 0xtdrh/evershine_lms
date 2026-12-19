'use client'

/**
 * S1285 (owner 18/12) «the month in one minute»: ONE card for the parent built from the monthly report — attendance, skills that
 * went up (+ how many things measured them), the best project, the instructor's words, the next step. «Save as a picture» and
 * «Share» (WhatsApp: the picture itself when the phone allows, else the picture is saved + a WhatsApp message with the report link).
 * Same access as the monthly report (/api/students/[id]/reports). ?group=<classSectionId>
 */
import { use, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, Download, Rocket, Share2, Sparkles, Star, Trophy } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { monthCard, type CardInput } from '@/lib/reports/month-card'
import { ShareMoment } from '@/components/portal/ShareMoment'

type Report = CardInput & { student: { name: string; campus: string }; group?: { course: string | null; level: string | null; cycleNumber: number; label: string } }

function View({ studentId }: { studentId: string }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const [group, setGroup] = useState<string | null>(null)
  useEffect(() => { try { setGroup(new URLSearchParams(window.location.search).get('group')) } catch { /* ignore */ } }, [])
  const { data: r, isLoading, error } = useQuery({ queryKey: ['month-card', studentId, group], queryFn: () => fetchApi<Report>(`/api/students/${studentId}/reports?kind=MONTHLY&group=${group}`), enabled: !!group, retry: false })
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const c = r ? monthCard(r, ar) : null
  const first = r?.student.name.split(/\s+/)[0] ?? ''
  const fileName = `TechNova-${first}-${L('month', 'شهر')}-${r?.group?.cycleNumber ?? ''}.png`
  const picture = async (): Promise<Blob | null> => {
    if (!ref.current) return null
    const { html2canvasSafe } = await import('@/lib/html2canvas-safe')
    const canvas = await html2canvasSafe(ref.current, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
    return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'))
  }
  const save = (b: Blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  const run = async (share: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      const b = await picture()
      if (!b) return
      const file = new File([b], fileName, { type: 'image/png' })
      if (share && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: L(`${first}'s month at TechNova`, `شهر ${first} في TechNova`) }).catch(() => undefined)
        return
      }
      save(b)
      if (share) {
        const link = `${window.location.origin}/reports/student/${studentId}?kind=MONTHLY&group=${group}`
        window.open(`https://wa.me/?text=${encodeURIComponent(L(`${first}'s month at TechNova (the picture is saved on your phone — attach it): ${link}`, `شهر ${first} في TechNova (الصورة اتحفظت على موبايلك — ابعتها معاها): ${link}`))}`, '_blank', 'noopener')
      } else notify.success(L('Saved as a picture', 'اتحفظت صورة'))
    } catch { notify.error(L('Could not make the picture — try again', 'ماعرفناش نعمل الصورة — جرّب تاني')) } finally { setBusy(false) }
  }
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-4" dir={ar ? 'rtl' : 'ltr'}>
      <div className="mx-auto max-w-sm space-y-3">
        <div className="flex items-center justify-between"><a href={`/reports/student/${studentId}?kind=MONTHLY&group=${group ?? ''}`} className="text-sm font-semibold text-indigo-700">{L('Full report', 'التقرير كامل')}</a><LanguageSwitch /></div>
        {(isLoading || !group) && !error && <div className="h-[560px] animate-pulse rounded-3xl bg-white" />}
        {error && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This report is not available.', 'التقرير ده مش متاح.')}</p>}
        {r && c && (
          <>
            <div ref={ref} data-testid="month-card" className="space-y-3 overflow-hidden rounded-3xl bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/bglogo.png" alt="TechNova" className="h-9 w-auto" />
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{L('Month', 'الشهر')} {r.group?.cycleNumber ?? ''}</span>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-slate-900">{first} ✨</p>
                <p className="text-sm text-slate-500">{[r.group?.course, r.group?.level].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-3">
                <CalendarCheck className="h-8 w-8 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-lg font-bold text-emerald-900">{c.attended}/{c.held} {L('lessons', 'حصة')}{c.pct != null ? ` · ${c.pct}%` : ''}</p>
                  <p className="text-xs text-emerald-800">{c.perfect ? L('Perfect attendance 🏅', 'حضور كامل 🏅') : L('Attendance this month', 'حضوره الشهر ده')}</p>
                </div>
              </div>
              {c.skills.length > 0 && (
                <div className="space-y-1.5 rounded-2xl bg-indigo-50 p-3">
                  <p className="flex items-center gap-1 text-xs font-semibold text-indigo-700"><Sparkles className="h-4 w-4" />{L('Skills that grew', 'مهارات اتحسّنت')}</p>
                  {c.skills.map((s) => (
                    <div key={s.name}>
                      <div className="flex justify-between text-sm"><span className="font-semibold text-indigo-950">{s.name}</span><span className="text-indigo-800">{s.percent}%</span></div>
                      <div className="h-2 rounded-full bg-indigo-100"><div className="h-2 rounded-full bg-indigo-500" style={{ width: `${s.percent}%` }} /></div>
                      <p className="text-[11px] text-indigo-700">{L(`measured in ${s.evidence} task(s)`, `من ${s.evidence} مهمة وكويز`)}</p>
                    </div>
                  ))}
                </div>
              )}
              {(c.project || c.stars > 0) && (
                <div className="flex items-center gap-3 rounded-2xl bg-amber-50 p-3">
                  <Trophy className="h-7 w-7 shrink-0 text-amber-600" />
                  <div className="text-sm text-amber-900">
                    {c.project && <p><span className="text-xs text-amber-700">{L('Best project', 'أحسن مشروع')}: </span><b>{c.project}</b></p>}
                    {c.stars > 0 && <p className="flex items-center gap-1 text-xs"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />{L(`${c.stars} star(s) from the instructor`, `${c.stars} نجمة من المدرب`)}</p>}
                  </div>
                </div>
              )}
              {c.words && <p className="rounded-2xl border border-slate-100 p-3 text-sm leading-relaxed text-slate-700">«{c.words}»<span className="block text-xs text-slate-400">— {L('the instructor', 'المدرب')}</span></p>}
              <div className="flex items-start gap-2 rounded-2xl bg-slate-900 p-3 text-white">
                <Rocket className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                <p className="text-sm font-semibold">{c.next.text}</p>
              </div>
              <p className="text-center text-[10px] text-slate-400">{r.student.campus} · TechNova</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => run(true)} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-60"><Share2 className="h-4 w-4" />{busy ? L('Making…', 'بنجهّز…') : L('Share', 'شارك')}</button>
              <button type="button" disabled={busy} onClick={() => run(false)} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 disabled:opacity-60"><Download className="h-4 w-4" />{L('Save picture', 'احفظ صورة')}</button>
            </div>
            {/* S1291: parents only (the button hides itself for others) */}
            <ShareMoment moment="MONTH" child={r.student.name} className="w-full" />
          </>
        )}
      </div>
    </div>
  )
}

export default function MonthCardPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = use(params)
  return <I18nProvider><View studentId={studentId} /></I18nProvider>
}
