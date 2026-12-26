'use client'
/**
 * S2774 (owner 25/12): the first time a person opens a screen — up to four small bubbles (lib/guide/screen-tour.ts). It never
 * blocks the page: a small box at the side, waiting until the welcome tour, the agreements and any open window are closed.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { TURN, useDialogTurn } from '@/hooks/use-dialog-turn'
import { screenLine } from '@/lib/guide/screens'
import { TARGETS, applyTourAct, bubblesFor, showsByItself, type Bubble, type TourAct, type TourState } from '@/lib/guide/screen-tour'
import { SCREEN_TOUR_EVENT } from './TourButton'

interface Mine { on: boolean; today: string; state: TourState }
const KEY = ['me', 'tours']

const seen = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && e.getClientRects().length > 0) ?? null
/** what the page has right now */
const look = () => ({ action: seen(TARGETS.action)?.textContent?.trim().slice(0, 40) || null, attention: !!seen(TARGETS.attention), numbers: !!seen(TARGETS.numbers) })

export function ScreenTour({ role, pathname }: { role: string; pathname: string }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const qc = useQueryClient()
  const known = !!screenLine(pathname)
  const { data } = useQuery({ queryKey: KEY, queryFn: () => fetchApi<Mine>('/api/me/tours'), staleTime: Infinity, enabled: known })
  const [bubbles, setBubbles] = useState<Bubble[] | null>(null)
  const [i, setI] = useState(0)

  const start = useCallback(() => {
    const name = document.querySelector('[data-testid="page-header"] h1, main h1')?.textContent?.trim() || L('This screen', 'الشاشة دي')
    setI(0)
    setBubbles(bubblesFor({ role, page: pathname, name, ar, found: look() }))
  }, [role, pathname, ar])

  // another page: whatever was open belongs to the old one
  useEffect(() => { setBubbles(null) }, [pathname])
  useEffect(() => {
    window.addEventListener(SCREEN_TOUR_EVENT, start)
    return () => window.removeEventListener(SCREEN_TOUR_EVENT, start)
  }, [start])
  const wants = !!data?.on && showsByItself(data.state, pathname, data.today)
  const myTurn = useDialogTurn(TURN.SCREEN_TOUR, wants || !!bubbles)
  useEffect(() => {
    if (!wants || !myTurn || bubbles) return
    // the page's own numbers and buttons arrive first; a person who is already typing is left alone
    const t = setTimeout(() => { if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')) start() }, 1500)
    return () => clearTimeout(t)
  }, [wants, myTurn, bubbles, start])

  const b = bubbles?.[i]
  const show = !!b && myTurn
  const [top, setTop] = useState(false)
  useEffect(() => {
    if (!show || !b?.target) { setTop(false); return }
    const el = seen(b.target)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const before = [el.style.outline, el.style.outlineOffset, el.style.borderRadius]
    Object.assign(el.style, { outline: '3px solid #6366f1', outlineOffset: '3px', borderRadius: el.style.borderRadius || '12px' })
    const t = setTimeout(() => setTop(el.getBoundingClientRect().top > window.innerHeight / 2), 350)
    return () => { clearTimeout(t); [el.style.outline, el.style.outlineOffset, el.style.borderRadius] = before }
  }, [show, b])

  const act = useCallback((a: TourAct) => {
    setBubbles(null)
    qc.setQueryData<Mine>(KEY, (m) => (m ? { ...m, state: applyTourAct(m.state, a, m.today) } : m))
    fetch('/api/me/tours', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) }).catch(() => undefined)
  }, [qc])
  const more = useMemo(() => b?.key === 'how', [b])
  if (!show || !bubbles || !b) return null
  const last = i === bubbles.length - 1
  return (
    <div data-turn={TURN.SCREEN_TOUR} role="dialog" aria-live="polite" aria-label={b.title[ar ? 1 : 0]} data-testid="screen-tour" data-bubble={b.key}
      className={`fixed inset-x-3 z-40 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none sm:inset-x-auto sm:end-6 sm:w-96 print:hidden ${top ? 'top-20' : 'bottom-36 md:bottom-6'}`}>
      <p className="text-xs font-medium text-indigo-700">{i + 1} / {bubbles.length}</p>
      <h2 className="mt-0.5 text-base font-bold text-slate-900">{b.title[ar ? 1 : 0]}</h2>
      <p className="mt-1 max-h-40 overflow-y-auto text-sm leading-relaxed text-slate-600">{b.body[ar ? 1 : 0]}</p>
      {more && <Link href="/dashboard/guide" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 underline">{L('More in the user guide', 'التفاصيل في دليل الاستخدام')}</Link>}
      <div className="mt-3 flex gap-2">
        <Button className="min-h-11 flex-1" onClick={() => (last ? act({ act: 'done', page: pathname }) : setI(i + 1))}>{last ? L('Got it', 'فهمت') : L('Next', 'اللي بعده')}</Button>
        <Button variant="outline" className="min-h-11" onClick={() => act({ act: 'later', page: pathname })}>{L('Later', 'بعدين')}</Button>
      </div>
      <button type="button" onClick={() => act({ act: 'off' })} className="mt-1 min-h-11 w-full text-center text-xs text-slate-500">{L('Do not show me these again (the ? above opens them)', 'متظهرليش تاني لوحدها (علامة ؟ فوق بتفتحها)')}</button>
    </div>
  )
}
