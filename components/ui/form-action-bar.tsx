'use client'

/**
 * S353 + S360 (screens, owner 5/12): a form's buttons stay under the thumb on a phone / tablet — a bar fixed above the
 * bottom menu (in place at the end of the form on a computer) — with the save state next to them («Draft saved ✓ 5 s
 * ago»). `DraftBanner` offers an earlier draft back.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, History } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { savedAgo } from '@/lib/ui/form-draft'
import type { FormDraft } from '@/hooks/use-form-draft'

export function FormActionBar({ children, status }: { children: ReactNode; status?: ReactNode }) {
  // the page scrolls the window (the frame grows with the page), so the bar is FIXED on phones / tablets — above the
  // bottom menu on a phone, beside the sidebar on a tablet — with a spacer so the form's end is never hidden under it
  return (
    <>
      <div aria-hidden className="h-32 sm:h-20 lg:hidden" />
      <div data-testid="form-action-bar"
        className="z-30 flex flex-col gap-2 border-t border-slate-200 bg-white/95 py-3 backdrop-blur max-lg:fixed max-lg:inset-x-0 max-lg:px-4 max-lg:shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.15)] max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:max-lg:bottom-0 md:max-lg:start-64 sm:flex-row sm:items-center sm:justify-between">
        <div className="order-2 min-w-0 text-xs text-slate-500 sm:order-1">{status}</div>
        <div className="tn-press-all order-1 flex gap-2 sm:order-2 [&>*]:flex-1 sm:[&>*]:flex-none">{children}</div>
      </div>
    </>
  )
}

export function SaveStatus({ draft, hint }: { draft: FormDraft; hint?: ReactNode }) {
  const ar = useI18n().locale === 'ar'
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(id) }, [])
  if (!draft.savedAt) return <>{hint}</>
  const a = savedAgo(draft.savedAt, now)
  return (
    <span className="inline-flex items-center gap-1 text-emerald-700" data-testid="draft-saved">
      <CheckCircle2 key={draft.savedAt} className="tn-pop h-3.5 w-3.5" />{L('Draft saved on this device', 'المسودة اتحفظت على الجهاز ده')} · {ar ? a.ar : a.en}
    </span>
  )
}

export function DraftBanner({ draft }: { draft: FormDraft }) {
  const ar = useI18n().locale === 'ar'
  const [now] = useState(() => Date.now())
  if (!draft.waiting) return null
  const a = savedAgo(draft.waiting.savedAt, now)
  return (
    <div data-testid="draft-banner" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <History className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{L('You have an unfinished form from', 'عندك فورم مكمّلتوش من')} {ar ? a.ar : a.en}.</span>
      <button type="button" onClick={draft.restore} className="h-8 rounded-lg bg-amber-500 px-3 text-xs font-semibold text-white">{L('Continue it', 'كمّله')}</button>
      <button type="button" onClick={draft.discard} className="h-8 rounded-lg border border-amber-300 px-3 text-xs text-amber-800">{L('Start fresh', 'ابدأ من جديد')}</button>
    </div>
  )
}
