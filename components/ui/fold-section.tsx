'use client'

/**
 * S119 (owner 30/11): a section of a long page that folds. On a phone it starts folded (unless `openOnPhone`), on a
 * computer open; the person's choice is remembered per section (localStorage, per browser).
 */

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'

const KEY = (id: string) => `tn_fold_${id}`

export function FoldSection({ id, title, hint, children, openOnPhone = false, firstTimeOnly = false }: { id: string; title: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; openOnPhone?: boolean; /** S69: open on the first visit only, folded on every visit after (until the person opens it) */ firstTimeOnly?: boolean }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY(id))
      if (saved === '1' || saved === '0') { setOpen(saved === '1'); return }
      if (firstTimeOnly) { localStorage.setItem(KEY(id), '0'); return } // seen once: folded from the next visit on
    } catch { /* ignore */ }
    if (!openOnPhone && window.matchMedia?.('(max-width: 767px)').matches) setOpen(false)
  }, [id, openOnPhone, firstTimeOnly])
  const toggle = () => setOpen((v) => { try { localStorage.setItem(KEY(id), v ? '0' : '1') } catch { /* ignore */ } return !v })
  return (
    <section className="space-y-3">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center justify-between gap-2 rounded-xl px-1 py-2 text-start active:scale-[0.99]">
        <span>
          <span className="block text-lg font-semibold text-slate-800">{title}</span>
          {hint && <span className="block text-xs text-slate-500">{hint}</span>}
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200">{children}</div>}
    </section>
  )
}
