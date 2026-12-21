'use client'
/**
 * Step 2 (owner 5/12): the welcome tour — 5 short cards for the person's role the first time they open the dashboard
 * (kept per browser in localStorage `tn_tour_v<version>`). «Show the tour again» on the user guide page re-opens it.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Banknote, BellRing, BookOpen, ChartColumn, CheckSquare, HelpCircle, House, Smartphone, Star, Users, UsersRound, Wallet, X } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { tourFor, TOUR_VERSION, type TourCard } from '@/lib/guide/tour'
import { TURN, useDialogTurn } from '@/hooks/use-dialog-turn'

const ICONS: Record<TourCard['icon'], typeof House> = { home: House, users: Users, groups: UsersRound, check: CheckSquare, money: Wallet, cash: Banknote, book: BookOpen, chart: ChartColumn, bell: BellRing, help: HelpCircle, phone: Smartphone, star: Star }
const KEY = `tn_tour_v${TOUR_VERSION}`
export const TOUR_EVENT = 'tn-show-tour'

export function StaffTour({ role }: { role: string }) {
  useI18n()
  const cards = tourFor(role)
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const [want, setWant] = useState(false)
  useEffect(() => {
    if (!cards) return
    // S1334 test (18/12): the first automatic tour waited for nothing and covered a form that was already open
    // (e.g. «new group» from ?create=1) — it now waits until no other window is open
    // S851 (owner): the first tour waits its turn behind the agreements, the group rules, late fees… (hooks/use-dialog-turn)
    if (localStorage.getItem(KEY) !== '1') setWant(true)
    const show = () => { setI(0); setOpen(true) }
    window.addEventListener(TOUR_EVENT, show)
    return () => { window.removeEventListener(TOUR_EVENT, show) }
  }, [cards])
  const myTurn = useDialogTurn(TURN.TOUR, want && !open)
  useEffect(() => { if (want && myTurn) { setWant(false); setOpen(true) } }, [want, myTurn])
  if (!cards || !open) return null
  const c = cards[i]
  const Icon = ICONS[c.icon]
  const close = () => { localStorage.setItem(KEY, '1'); setOpen(false) }
  const last = i === cards.length - 1
  return (
    <div data-turn={TURN.TOUR} className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" data-testid="staff-tour">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500">{L(`Welcome to TechNova · ${i + 1} of ${cards.length}`, `أهلًا بيك في TechNova · ${i + 1} من ${cards.length}`)}</p>
          <button type="button" onClick={close} aria-label={L('Close', 'اقفل')} className="rounded-full p-1 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div key={i} className="animate-in fade-in slide-in-from-bottom-2 py-5 text-center duration-300">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700"><Icon className="h-7 w-7" /></span>
          <h2 className="text-lg font-bold text-slate-900">{L(c.en, c.ar)}</h2>
          <p className="mt-1 text-sm text-slate-600">{L(c.bodyEn, c.bodyAr)}</p>
          {c.href && <Link href={c.href} onClick={close} className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-indigo-700 underline">{L('Open it', 'افتحها')}</Link>}
        </div>
        <div className="mb-4 flex justify-center gap-1.5">{cards.map((_, n) => <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? 'w-6 bg-indigo-600' : 'w-1.5 bg-slate-200'}`} />)}</div>
        <div className="flex gap-2">
          {i > 0 && <Button variant="outline" className="flex-1" onClick={() => setI(i - 1)}>{L('Back', 'رجوع')}</Button>}
          <Button className="flex-1" onClick={() => (last ? close() : setI(i + 1))}>{last ? L('Start', 'يلا نبدأ') : L('Next', 'التالي')}</Button>
        </div>
        {!last && <button type="button" onClick={close} className="mt-1 min-h-10 w-full text-center text-sm text-slate-500">{L('Skip', 'تخطّي')}</button>}
      </div>
    </div>
  )
}
