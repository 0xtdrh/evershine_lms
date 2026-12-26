'use client'

/**
 * S318 (screens batch 1): ONE page header for every screen — section icon + title + one-line help, the main action always in
 * the same place, the rest under «⋯ More». S357: the icon sits in a tile of the section's colour (app/globals.css, ICONS in lib/ui/icons.ts). On a phone (< md) the main action also sits in a bar fixed at the bottom (S353).
 */
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { MoreHorizontal } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export interface HeaderAction { label: string; onClick?: () => void; href?: string; icon?: LucideIcon; hidden?: boolean }

export function PageHeader({ icon: Icon, title, help, primary, more = [], children }: {
  icon?: LucideIcon
  title: string
  help?: string
  primary?: HeaderAction
  more?: HeaderAction[]
  /** small things next to the title (a place picker, a badge) */
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const extra = more.filter((a) => !a.hidden)
  const main = primary && !primary.hidden ? primary : null
  const btn = (a: HeaderAction, cls: string) => {
    const I = a.icon
    const inner = <>{I && <I className="h-4 w-4" />}{a.label}</>
    return a.href
      ? <Link href={a.href} className={cls}>{inner}</Link>
      : <button type="button" onClick={a.onClick} className={cls}>{inner}</button>
  }
  const mainCls = 'tn-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700'
  return (
    <>
      <header data-testid="page-header" className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* S322 (5/12): the title wraps instead of being cut when a tablet's sidebar leaves little room */}
          <h1 className="flex items-center gap-2 text-xl font-bold leading-tight text-slate-900 lg:text-2xl">
            {Icon && <span data-testid="page-icon" className="tn-hub-tile inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"><Icon className="h-5 w-5" /></span>}<span className="min-w-0 break-words">{title}</span>{children}
          </h1>
          {help && <p className="mt-1 text-sm text-slate-500">{help}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {extra.length > 0 && (
            <div className="relative">
              <button type="button" aria-label={L('More', 'المزيد')} aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-700">
                <MoreHorizontal className="h-4 w-4" /><span className="hidden xl:inline">{L('More', 'المزيد')}</span>
              </button>
              {open && (
                <div role="menu" onClick={() => setOpen(false)} className="absolute end-0 z-30 mt-1 min-w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  {extra.map((a) => <div key={a.label} role="menuitem">{btn(a, 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-slate-700 hover:bg-slate-50')}</div>)}
                </div>
              )}
            </div>
          )}
          {main && <span data-testid="page-main-action" className="hidden md:inline-flex">{btn(main, mainCls)}</span>}
        </div>
      </header>
      {main && (
        <>
          <div data-testid="page-main-action-phone" className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white/95 p-2 backdrop-blur md:hidden">
            {btn(main, `${mainCls} w-full`)}
          </div>
        </>
      )}
    </>
  )
}
