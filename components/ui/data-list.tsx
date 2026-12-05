'use client'

/**
 * S322 (screens, owner 5/12): ONE list that fits the screen it is on.
 * - phone (< md): a card per row (`card`), the page's own design.
 * - tablet (md → xl, where the sidebar leaves ~500–750px): a short table with the `compact` columns only; tapping a row
 *   opens its details in a side panel (every column as label + value, then `panelActions`) without leaving the page.
 * - computer (≥ xl): the full table.
 * The three are CSS-switched (no flash, no window-size code); the pure parts live in lib/ui/data-list.ts.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { L, useI18n } from '@/lib/i18n/client'
import { compactColumns, panelColumns, type DataColumnBase } from '@/lib/ui/data-list'

export interface DataColumn<T> extends DataColumnBase {
  header: ReactNode
  cell: (row: T) => ReactNode
  className?: string
}

export function DataList<T>({ rows, rowKey, columns, card, panelTitle, panelActions, loading = false, empty, testId = 'data-list' }: {
  rows: T[]
  rowKey: (row: T) => string
  columns: DataColumn<T>[]
  /** the phone card of one row */
  card: (row: T) => ReactNode
  /** the side panel's title (tablet) */
  panelTitle: (row: T) => ReactNode
  /** buttons at the bottom of the side panel (tablet) */
  panelActions?: (row: T) => ReactNode
  loading?: boolean
  empty: ReactNode
  testId?: string
}) {
  const ar = useI18n().locale === 'ar'
  const [openKey, setOpenKey] = useState<string | null>(null)
  const open = openKey ? rows.find((r) => rowKey(r) === openKey) ?? null : null
  const compact = compactColumns(columns)
  const Chevron = ar ? ChevronLeft : ChevronRight

  if (loading) {
    return (
      <div className="space-y-3 p-3" data-testid={`${testId}-loading`}>
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
      </div>
    )
  }
  if (!rows.length) return <div data-testid={`${testId}-empty`}>{empty}</div>

  return (
    <div data-testid={testId}>
      {/* phone */}
      <div className="tn-stagger space-y-3 md:hidden" data-view="cards">
        {rows.map((r) => <div key={rowKey(r)}>{card(r)}</div>)}
      </div>

      {/* tablet: short table + side panel */}
      <div className="hidden w-full overflow-x-auto md:block xl:hidden" data-view="compact">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50">
              {compact.map((c) => <TableHead key={c.key} className={c.align === 'end' ? 'text-end' : undefined}>{c.header}</TableHead>)}
              <TableHead className="w-8"><span className="sr-only">{L('Open', 'افتح')}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={rowKey(r)} role="button" tabIndex={0} data-row={rowKey(r)}
                onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) setOpenKey(rowKey(r)) }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenKey(rowKey(r)) } }}
                className={`cursor-pointer hover:bg-indigo-50/40 ${openKey === rowKey(r) ? 'bg-indigo-50/60' : ''}`}>
                {compact.map((c) => <TableCell key={c.key} className={`${c.className ?? ''} ${c.align === 'end' ? 'text-end' : ''}`}>{c.cell(r)}</TableCell>)}
                <TableCell className="w-8 text-slate-400"><Chevron className="h-4 w-4" /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* computer: the full table */}
      <div className="hidden w-full overflow-x-auto xl:block" data-view="table">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50">
              {columns.map((c) => <TableHead key={c.key} className={c.align === 'end' ? 'text-end' : undefined}>{c.header}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={rowKey(r)} className="transition-colors hover:bg-slate-50/80">
                {columns.map((c) => <TableCell key={c.key} className={`${c.className ?? ''} ${c.align === 'end' ? 'text-end' : ''}`}>{c.cell(r)}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <SidePanel open={!!open} onClose={() => setOpenKey(null)} title={open ? panelTitle(open) : null}>
        {open && (
          <div className="space-y-4" data-testid={`${testId}-panel`}>
            <dl className="grid grid-cols-1 gap-3">
              {panelColumns(columns).map((c) => (
                <div key={c.key} className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5">
                  <dt className="text-[11px] text-slate-500">{c.header}</dt>
                  <dd className="mt-0.5 text-sm text-slate-900">{c.cell(open)}</dd>
                </div>
              ))}
            </dl>
            {panelActions && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">{panelActions(open)}</div>}
          </div>
        )}
      </SidePanel>
    </div>
  )
}

/** A panel that slides in from the reading side (right in English, left in Arabic) — details without leaving the list. */
export function SidePanel({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    setTimeout(() => panel.current?.focus(), 30)
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.() }
  }, [open, onClose])
  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div className="fixed inset-0 z-[140] bg-slate-900/30 motion-safe:animate-in motion-safe:fade-in" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} role="dialog" aria-modal="true" tabIndex={-1} data-testid="side-panel"
        className="absolute inset-y-0 end-0 flex w-[min(26rem,92vw)] flex-col bg-white shadow-2xl outline-none motion-safe:animate-in motion-safe:slide-in-from-right-8 rtl:motion-safe:slide-in-from-left-8 motion-safe:duration-200">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4">
          <div className="min-w-0 text-base font-bold text-slate-900">{title}</div>
          <button type="button" onClick={onClose} aria-label={L('Close', 'اقفل')} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
