'use client'

/**
 * S328 (screens, owner 5/12): an empty list is never a dead end. It says WHY it is empty and WHAT TO DO next, with the
 * button for it: «no students yet → register the first one», «nothing with these filters → clear the filters», «no open
 * complaints 👌» (good news, no button). The button shows only when the person may do it (the caller decides).
 */
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { FilterX, RefreshCw, WifiOff } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export interface EmptyAction { label: string; href?: string; onClick?: () => void; icon?: LucideIcon }

export function ListEmpty({ icon: Icon, title, hint, action, filtered, onClear, good, compact, failed, onRetry }: {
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
  /** S959 (owner 15/12): the list did NOT load — never say «nothing here» then */
  failed?: boolean
  onRetry?: () => void
}) {
  const btn = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold'
  const A = action?.icon
  if (failed) return <LoadFailed compact={compact} onRetry={onRetry} />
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

/** S959: the place of a list that did not load — «it did not load», a retry button, never «nothing here». */
export function LoadFailed({ onRetry, compact }: { onRetry?: () => void; compact?: boolean }) {
  return (
    <div data-testid="load-failed" role="alert"
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-amber-300 bg-amber-50 text-center ${compact ? 'px-4 py-6' : 'px-6 py-10'}`}>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><WifiOff className="h-6 w-6" /></span>
      <p className="font-semibold text-slate-800">{L('This did not load', 'ماحمّلش')}</p>
      <p className="mt-1 max-w-sm text-sm text-slate-600">{L('The list may not be empty: the connection or the server did not answer.', 'القايمة ممكن ماتكونش فاضية: النت أو السيستم ماردّش.')}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} data-testid="load-retry"
          className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700">
          <RefreshCw className="h-4 w-4" />{L('Try again', 'جرّب تاني')}
        </button>
      )}
    </div>
  )
}
