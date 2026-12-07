'use client'

/**
 * S110 (owner 30/11): ONE filter bar for every list.
 *  - search box (optional)
 *  - quick filters = chips with one tap («Overdue», «Today», «This week» …), each may show a count
 *  - fields = drop-downs (place / track / course / instructor / status …) and dates (from / to)
 *  - «n filters on» + «Clear all»
 * On a computer the fields sit in the bar; on a phone they open in a sheet from the bottom (the chips stay in the bar,
 * scrolling sideways). Pair it with hooks/use-url-filters.ts so the choice lives in the link.
 */

import { useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { L } from '@/lib/i18n/client'
import { SavedViews } from '@/components/ui/saved-views'

export type FilterOption = { value: string; label: string }
export type FilterField =
  | { key: string; label: string; kind?: 'select'; value: string; onChange: (v: string) => void; options: FilterOption[]; allLabel?: string; allValue?: string }
  | { key: string; label: string; kind: 'date'; value: string; onChange: (v: string) => void }
export type QuickFilter = { key: string; label: string; active: boolean; onClick: () => void; count?: number; tone?: 'red' | 'amber' | 'green' }

const TONE = { red: 'bg-red-600 text-white border-red-600', amber: 'bg-amber-500 text-white border-amber-500', green: 'bg-emerald-600 text-white border-emerald-600' }

export function FilterBar({ search, quick = [], fields = [], active = 0, onReset, children }: {
  search?: { value: string; onChange: (v: string) => void; placeholder?: string }
  quick?: QuickFilter[]
  fields?: FilterField[]
  /** how many filters are on (shown on the phone button and next to «Clear all») */
  active?: number
  onReset?: () => void
  /** anything else that belongs in the bar (e.g. an export button) */
  children?: React.ReactNode
}) {
  const [sheet, setSheet] = useState(false)
  const anyOn = active > 0 || !!search?.value // a page counts its own quick filters in `active` (a status chip that is always on is not a filter)
  return (
    <div className="space-y-2" data-filter-bar="">
      <div className="flex items-center gap-2">
        {search && (
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              // empty = the page's direction (the Arabic hint read right-to-left, not cut under the icon); typed text picks its own
              dir={search.value ? 'auto' : undefined}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              placeholder={search.placeholder ?? L('Search…', 'ابحث…')}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-9 text-sm outline-none transition focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100"
            />
          </label>
        )}
        {fields.length > 0 && (
          <button
            type="button"
            onClick={() => setSheet(true)}
            className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition active:scale-[0.97] md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" /> {L('Filters', 'فلاتر')}
            {active > 0 && <span className="rounded-full bg-indigo-600 px-1.5 text-[11px] font-bold text-white">{active}</span>}
          </button>
        )}
        {children}
      </div>

      {(quick.length > 0 || fields.length > 0) && (
        <div className="flex items-center gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:pb-1 md:flex-wrap [&::-webkit-scrollbar]:hidden">
          {quick.map((q) => (
            <button
              key={q.key}
              type="button"
              aria-pressed={q.active}
              onClick={q.onClick}
              className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition active:scale-[0.97] ${
                q.active ? (q.tone ? TONE[q.tone] : 'border-indigo-600 bg-indigo-600 text-white') : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
              }`}
            >
              {q.label}
              {typeof q.count === 'number' && <span className={`rounded-full px-1.5 text-[10px] ${q.active ? 'bg-white/25' : 'bg-slate-100 text-slate-500'}`}>{q.count}</span>}
            </button>
          ))}
          <div className="hidden items-center gap-2 md:flex md:flex-wrap">
            {fields.map((f) => <Field key={f.key} f={f} compact />)}
          </div>
          {anyOn && onReset && (
            <button type="button" onClick={onReset} className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs text-slate-500 hover:text-red-600">
              <X className="h-3.5 w-3.5" /> {L('Clear all', 'امسح الكل')}{active > 0 ? ` (${active})` : ''}
            </button>
          )}
        </div>
      )}

      <SavedViews anyOn={active > 0} />

      <BottomSheet open={sheet} onClose={() => setSheet(false)} title={L('Filters', 'فلاتر')}>
        <div className="space-y-3">
          {fields.map((f) => <Field key={f.key} f={f} />)}
          <div className="flex gap-2 pt-1">
            {onReset && (
              <button type="button" onClick={() => { onReset(); setSheet(false) }} className="h-11 flex-1 rounded-xl border border-slate-200 text-sm font-medium text-slate-600">
                {L('Clear all', 'امسح الكل')}
              </button>
            )}
            <button type="button" onClick={() => setSheet(false)} className="h-11 flex-[2] rounded-xl bg-indigo-600 text-sm font-semibold text-white active:scale-[0.97]">
              {L('Show results', 'اعرض النتايج')}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  )
}

function Field({ f, compact = false }: { f: FilterField; compact?: boolean }) {
  const on = f.kind === 'date' ? !!f.value : f.value !== (f.allValue ?? '')
  const box = `rounded-xl border bg-white text-sm outline-none transition focus:ring-4 focus:ring-indigo-100 ${on ? 'border-indigo-300 text-indigo-700' : 'border-slate-200 text-slate-700'} ${compact ? 'h-8 px-2 text-xs' : 'h-11 w-full px-3'}`
  const input = f.kind === 'date'
    ? <input type="date" aria-label={f.label} value={f.value} onChange={(e) => f.onChange(e.target.value)} className={box} />
    : (
      <select aria-label={f.label} value={f.value} onChange={(e) => f.onChange(e.target.value)} className={box}>
        <option value={f.allValue ?? ''}>{f.allLabel ?? `${f.label}: ${L('All', 'الكل')}`}</option>
        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
  if (compact) return f.kind === 'date' ? <label className="flex items-center gap-1 text-xs text-slate-500">{f.label}{input}</label> : input
  return <label className="block space-y-1 text-xs font-medium text-slate-600"><span>{f.label}</span>{input}</label>
}
