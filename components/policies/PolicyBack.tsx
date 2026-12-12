'use client'

/** C18 (11/12): «Back» on the public policy pages. Opened in a new tab from the booking window → close it (the booking
 * is still open behind); else go back, or to the home page. */
import { ArrowLeft } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export function PolicyBack() {
  const go = () => {
    if (window.history.length > 1) { window.history.back(); return }
    // a tab with one page (opened by «Read» with rel=noopener) may be closed by script (HTML spec); else the home page
    window.close()
    setTimeout(() => { window.location.href = '/' }, 300)
  }
  return (
    <button type="button" onClick={go} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
      <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {L('Back', 'رجوع')}
    </button>
  )
}
