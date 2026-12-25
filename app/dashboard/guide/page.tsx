'use client'

/**
 * User guide — the steps of the signed-in person's role (admins see every role, to train others), with search and a
 * link to each screen. Content: lib/guide/content.ts (Arabic, with English technical words). Printable.
 */

import { TourSettings } from '@/components/onboarding/TourSettings'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { L, useI18n } from '@/lib/i18n/client'
import { sectionsFor } from '@/lib/guide/content'
import { matchesSearch } from '@/lib/navigation/sections'
import { BookOpenCheck, ExternalLink, PlayCircle, Printer } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { askText } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { stepKey, videoKind, type GuideVideos } from '@/lib/guide/videos'

export default function GuidePage() {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const role = useSession().data?.user?.role ?? ''
  const all = useMemo(() => sectionsFor(role), [role])
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  // S476 (fix batch 22/12): ▶ «watch» next to a step that has a video; the owner pastes the links here
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const canEditVideos = can('platform_settings', 'update')
  const { data: videos } = useQuery({ queryKey: ['guide-videos'], queryFn: () => fetchApi<GuideVideos>('/api/guide/videos'), staleTime: 300_000 })
  const [playing, setPlaying] = useState<{ title: string; url: string } | null>(null)
  const setVideo = async (key: string, now?: string) => {
    const url = await askText(L('Paste the video link (YouTube, Drive, Cloudinary…). Empty = remove it.', 'حط لينك الفيديو (يوتيوب، درايف، Cloudinary…). فاضي = امسحه.'), { value: now ?? '', placeholder: 'https://' })
    if (url === null) return
    try { await fetchApi('/api/guide/videos', { method: 'PUT', body: JSON.stringify({ key, url: url.trim() || null }) }); qc.invalidateQueries({ queryKey: ['guide-videos'] }); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) }
  }
  const sections = all
    .map((s) => ({ ...s, steps: q ? s.steps.filter((st) => matchesSearch(q, st.title, st.body)) : s.steps }))
    .filter((s) => s.steps.length)
  const current = open ?? (q ? null : all[0]?.key ?? null)
  // S306: staying on the guide for 20 seconds counts as «read the guide» (one onboarding step; staff only).
  useEffect(() => {
    if (!role || ['PARENT', 'GUARDIAN', 'STUDENT'].includes(role)) return
    const t = setTimeout(() => { fetch('/api/staff/me/guide-read', { method: 'POST' }).catch(() => undefined) }, 20_000)
    return () => clearTimeout(t)
  }, [role])

  // S2774: forget which screens were explained; each one explains itself again when it is opened
  const showTours = async () => {
    try {
      await fetchApi('/api/me/tours', { method: 'PUT', body: JSON.stringify({ act: 'reset' }) })
      await qc.invalidateQueries({ queryKey: ['me', 'tours'] })
      notify.success(L('Every screen will explain itself again when you open it', 'كل شاشة هتشرح نفسها تاني لما تفتحها'))
    } catch (e) { notify.error((e as Error).message) }
  }
  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BookOpenCheck className="h-7 w-7 text-indigo-600" /> {L('User guide', 'دليل الاستخدام')}</h1>
          <p className="mt-1 text-sm text-slate-500">{L('What to do in TechNova, step by step, for your role. The guide is written in Arabic.', 'تعمل إيه في TechNova خطوة بخطوة حسب دورك. دوس على أي خطوة تروح للشاشة بتاعتها.')}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          {!['PARENT', 'GUARDIAN', 'STUDENT'].includes(role) && <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new Event('tn-show-tour'))}>{L('Show the tour again', 'اعرض الجولة تاني')}</Button>}
          <Button size="sm" variant="outline" data-testid="tour-reset" onClick={showTours}>{L('Explain every screen again', 'اشرحلي الشاشات من الأول')}</Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="me-1 h-4 w-4" /> {L('Print', 'طباعة')}</Button>
        </div>
      </div>
      <TourSettings />
      <Input className="max-w-md print:hidden" placeholder={L('Search the guide…', 'دوّر في الدليل…')} value={q} onChange={(e) => setQ(e.target.value)} />
      {all.length > 1 && !q && (
        <div className="flex flex-wrap gap-2 print:hidden">
          {all.map((s) => (
            <button key={s.key} type="button" onClick={() => setOpen(s.key)} className={`rounded-full border px-3 py-1 text-sm ${current === s.key ? 'border-indigo-400 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
              {ar ? s.ar : s.en}
            </button>
          ))}
        </div>
      )}
      {!sections.length && <p className="text-sm text-slate-500">{L('Nothing found.', 'مفيش نتايج.')}</p>}
      {sections.filter((s) => q || s.key === current).map((s) => (
        <Card key={s.key}>
          <CardContent className="space-y-3 pt-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{L(s.en, s.ar)}</h2>
              {s.who && L(s.who, '') && <p className="text-xs text-slate-500" dir="ltr">{s.who}</p>}
            </div>
            <ol className="space-y-3">
              {s.steps.map((st, i) => (
                <li key={st.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      {st.title}
                      {st.href && <Link href={st.href} className="ms-2 inline-flex items-center gap-1 text-xs font-normal text-indigo-600 hover:underline print:hidden">{L('Open', 'افتح')} <ExternalLink className="h-3 w-3" /></Link>}
                    </p>
                    <p className="text-sm leading-relaxed text-slate-600">{st.body}</p>
                    {(() => {
                      const key = stepKey(s.key, st.title)
                      const url = videos?.[key]
                      return (url || canEditVideos) ? (
                        <div className="mt-1 flex flex-wrap gap-2 print:hidden">
                          {url && <button type="button" data-testid="guide-play" onClick={() => setPlaying({ title: st.title, url })} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"><PlayCircle className="h-4 w-4" />{L('Watch', 'اتفرّج')}</button>}
                          {canEditVideos && <button type="button" onClick={() => setVideo(key, url)} className="inline-flex min-h-9 items-center rounded-full border border-dashed border-slate-300 px-3 text-xs text-slate-500 hover:bg-slate-50">🎬 {url ? L('Change video', 'غيّر الفيديو') : L('Add a video', 'ضيف فيديو')}</button>}
                        </div>
                      ) : null
                    })()}
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ))}
      {playing && (() => {
        const v = videoKind(playing.url)
        return (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/70 p-3 print:hidden" role="dialog" aria-modal="true" onMouseDown={(e) => { if (e.target === e.currentTarget) setPlaying(null) }}>
            <div className="w-full max-w-2xl space-y-2 rounded-2xl bg-white p-3">
              <div className="flex items-center justify-between gap-2"><p className="truncate font-semibold text-slate-900">{playing.title}</p><Button size="sm" variant="outline" onClick={() => setPlaying(null)}>{L('Close', 'اقفل')}</Button></div>
              {v.kind === 'FILE' ? <video src={v.src} controls autoPlay playsInline className="aspect-video w-full rounded-xl bg-black" />
                : v.kind === 'YOUTUBE' ? <iframe src={v.src} title={playing.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className="aspect-video w-full rounded-xl" />
                : <a href={v.src} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 font-semibold text-white">{L('Open the video', 'افتح الفيديو')} <ExternalLink className="ms-1 h-4 w-4" /></a>}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
