'use client'

/** S2402: photos in a grid, grouped by session; a tap opens one big with next / previous. Used by the family and the partner. */
import { useEffect, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react'

export interface AlbumPhoto { id: string; date: string; group: string; caption: string | null; url: string; video: boolean }
export const captionOf = (p: { caption: string | null }) => p.caption || L('A photo from the session', 'صورة من الحصة')

export function AlbumGrid({ photos }: { photos: AlbumPhoto[] }) {
  const ar = useI18n().locale === 'ar'
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    if (at === null) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') setAt((i) => (i === null ? i : (i + ((e.key === 'ArrowRight') === !ar ? 1 : -1) + photos.length) % photos.length)) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [at, ar, photos.length])
  const keys = [...new Set(photos.map((p) => `${p.date}|${p.group}`))], big = at === null ? null : photos[at]
  const move = (d: number) => setAt((i) => (i === null ? i : (i + d + photos.length) % photos.length))
  return (
    <div className="space-y-4" data-testid="album-grid">
      {keys.map((k) => (
        <section key={k} className="space-y-2">
          <h4 className="text-xs font-semibold text-slate-600">{shortDay(k.split('|')[0], ar)} · {k.split('|')[1]}</h4>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
            {photos.map((p, i) => `${p.date}|${p.group}` === k && <button key={p.id} type="button" onClick={() => setAt(i)} aria-label={captionOf(p)} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">{p.video ? <><video src={p.url} preload="metadata" muted playsInline className="h-full w-full object-cover" /><Play className="absolute inset-0 m-auto h-8 w-8 fill-white text-white drop-shadow" /></> : <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />}</button>)}
          </div>
        </section>
      ))}
      {big && (
        <div role="dialog" aria-modal="true" aria-label={captionOf(big)} className="fixed inset-0 z-[80] flex flex-col bg-black/95" onClick={() => setAt(null)}>
          <button type="button" autoFocus aria-label={L('Close', 'اقفل')} className="ms-auto flex h-12 w-12 items-center justify-center text-white"><X className="h-6 w-6" /></button>
          {big.video ? <video key={big.id} src={big.url} controls autoPlay playsInline className="min-h-0 flex-1" onClick={(e) => e.stopPropagation()} /> : <img src={big.url} alt={captionOf(big)} className="min-h-0 flex-1 object-contain" onClick={(e) => e.stopPropagation()} />}
          <div className="flex items-center justify-between gap-2 p-3 text-white" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-label={L('Previous', 'اللي قبلها')} onClick={() => move(-1)} className="flex h-12 w-12 items-center justify-center"><ChevronLeft className="h-7 w-7 rtl:rotate-180" /></button>
            <p className="text-center text-sm" dir="auto">{big.caption}</p>
            <button type="button" aria-label={L('Next', 'اللي بعدها')} onClick={() => move(1)} className="flex h-12 w-12 items-center justify-center"><ChevronRight className="h-7 w-7 rtl:rotate-180" /></button>
          </div>
        </div>
      )}
    </div>
  )
}
