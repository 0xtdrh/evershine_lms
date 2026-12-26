'use client'

import { L } from '@/lib/i18n/client'

/**
 * Phase 2 item 7-أ (29/11): one loading shape for every page instead of a lone spinner — the page's outline appears at once
 * (title, a few cards / rows) so nothing jumps when the data arrives. Respects «reduce motion» (no pulse).
 * variant: list = rows (lists, tables) · cards = a grid of cards · detail = a header card + sections · form = labels + fields.
 */

export function PageSkeleton({ variant = 'list', rows = 5, title = true }: { variant?: 'list' | 'cards' | 'detail' | 'form'; rows?: number; title?: boolean }) {
  const bar = 'rounded-lg bg-slate-200 motion-safe:animate-pulse'
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">{L('Loading…', 'بيحمّل…')}</span>
      {title && (
        <div className="space-y-2">
          <div className={`h-7 w-56 max-w-[70%] ${bar}`} />
          <div className={`h-4 w-80 max-w-[90%] ${bar}`} />
        </div>
      )}
      {variant === 'cards' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: rows }, (_, i) => <div key={i} className={`h-32 ${bar} rounded-2xl`} />)}
        </div>
      )}
      {variant === 'list' && (
        <div className="space-y-2">
          <div className={`h-10 ${bar}`} />
          {Array.from({ length: rows }, (_, i) => <div key={i} className={`h-14 ${bar} rounded-xl`} style={{ opacity: 1 - i * 0.12 }} />)}
        </div>
      )}
      {variant === 'detail' && (
        <>
          <div className={`h-40 ${bar} rounded-3xl`} />
          <div className="grid grid-cols-3 gap-2">{Array.from({ length: 3 }, (_, i) => <div key={i} className={`h-16 ${bar} rounded-xl`} />)}</div>
          {Array.from({ length: Math.max(1, rows - 3) }, (_, i) => <div key={i} className={`h-24 ${bar} rounded-2xl`} />)}
        </>
      )}
      {variant === 'form' && (
        <div className="space-y-3">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="space-y-1.5"><div className={`h-3 w-28 ${bar}`} /><div className={`h-10 ${bar}`} /></div>
          ))}
          <div className={`h-10 w-32 ${bar}`} />
        </div>
      )}
    </div>
  )
}
