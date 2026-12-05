'use client'

/**
 * S328 (screens, owner 5/12): an empty list is never a dead end. It says WHY it is empty and WHAT TO DO next, with the
 * button for it: «no students yet → register the first one», «nothing with these filters → clear the filters», «no open
 * complaints 👌» (good news, no button). The button shows only when the person may do it (the caller decides).
 */
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { FilterX } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export interface EmptyAction { label: string; href?: string; onClick?: () => void; icon?: LucideIcon }

export function ListEmpty({ icon: Icon, title, hint, action, filtered, onClear, good, compact }: {
  icon?: LucideIcon
  /** what is (not) here */
  title: string
  /** the next step, in one sentence */
  hint?: string
  /** the button for that step (only when the person may do it) */
  action?: EmptyAction | null
  /** the list is empty because of the filters / search */
  filtered?: boolean
  onClear?: () => void
  /** empty is good news (nothing late, nothing waiting) */
  good?: boolean
  compact?: boolean
}) {
  const btn = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold'
  const A = action?.icon
  return (
    <div data-testid="list-empty" data-filtered={filtered ? '1' : undefined}
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 text-center ${compact ? 'px-4 py-6' : 'px-6 py-10'}`}>
      {(Icon || filtered) && (
        <span className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${good ? 'bg-emerald-50 text-emerald-600' : 'tn-hub-tile'}`}>
          {filtered ? <FilterX className="h-6 w-6" /> : Icon && <Icon className="h-6 w-6" />}
        </span>
      )}
      <p className="font-semibold text-slate-800">{filtered ? L('Nothing with these filters', 'مفيش حاجة بالفلاتر دي') : title}</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">
        {filtered ? L('Clear the filters or search for something else.', 'امسح الفلاتر أو دوّر على حاجة تانية.') : hint}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {filtered && onClear && <button type="button" onClick={onClear} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50`}><FilterX className="h-4 w-4" />{L('Clear the filters', 'امسح الفلاتر')}</button>}
        {!filtered && action && (action.href
          ? <Link href={action.href} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}>{A && <A className="h-4 w-4" />}{action.label}</Link>
          : <button type="button" onClick={action.onClick} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}>{A && <A className="h-4 w-4" />}{action.label}</button>)}
      </div>
    </div>
  )
}
