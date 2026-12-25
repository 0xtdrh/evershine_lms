'use client'
/** S2774: «؟» beside the page name — shows the tour of this screen again. Only on screens that have one. */
import { HelpCircle } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { screenLine } from '@/lib/guide/screens'

export const SCREEN_TOUR_EVENT = 'tn-screen-tour'
export function TourButton({ pathname }: { pathname: string }) {
  useI18n()
  if (!screenLine(pathname)) return null
  return (
    <button type="button" data-testid="tour-button" onClick={() => window.dispatchEvent(new Event(SCREEN_TOUR_EVENT))}
      title={L('What is this screen?', 'الشاشة دي بتعمل إيه؟')} aria-label={L('What is this screen?', 'الشاشة دي بتعمل إيه؟')}
      className="flex h-11 w-9 shrink-0 items-center justify-center text-slate-400 hover:text-indigo-600">
      <HelpCircle className="h-5 w-5" />
    </button>
  )
}
