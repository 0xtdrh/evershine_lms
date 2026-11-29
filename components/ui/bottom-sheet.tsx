'use client'

/**
 * Phase 2 item 7-ب (29/11): ONE bottom sheet for the phone screens (centred window on wider screens) — same slide-up,
 * a grab handle, closes with the ✕, a tap outside, Escape or a swipe down on the handle; the page behind does not scroll;
 * focus moves into the sheet and back when it closes. Rendered in a portal so a parent's overflow / transform never cuts it.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export function BottomSheet({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(0)
  const startY = useRef<number | null>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    setTimeout(() => { if (!panel.current?.contains(document.activeElement)) panel.current?.focus() }, 30) // keep a field's autoFocus
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; before?.focus?.() }
  }, [open, onClose])
  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-slate-900/50 motion-safe:animate-in motion-safe:fade-in sm:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} role="dialog" aria-modal="true" tabIndex={-1}
        style={drag ? { transform: `translateY(${drag}px)` } : undefined}
        className={`max-h-[88vh] w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl outline-none motion-safe:animate-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-200 sm:rounded-2xl`}>
        {/* grab handle: swipe down to close (phones) */}
        <div className="-mt-1 mb-2 flex justify-center sm:hidden"
          onTouchStart={(e) => { startY.current = e.touches[0].clientY }}
          onTouchMove={(e) => { if (startY.current != null) setDrag(Math.max(0, e.touches[0].clientY - startY.current)) }}
          onTouchEnd={() => { if (drag > 90) onClose(); setDrag(0); startY.current = null }}>
          <span className="h-1.5 w-10 rounded-full bg-slate-300" aria-hidden />
        </div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0 text-base font-bold text-slate-900">{title}</div>
          <button type="button" onClick={onClose} aria-label={L('Close', 'اقفل')} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
