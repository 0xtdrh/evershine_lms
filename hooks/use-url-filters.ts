'use client'

/**
 * S110 (owner 30/11 «الفلاتر مهمه فى كل حته»): the filters of a list live in the page link, so going back / sharing the
 * link / reloading keeps them. Only values different from the defaults are written.
 *   const [f, setF, reset] = useUrlFilters({ q: '', status: 'ALL', from: '' })
 *   setF({ status: 'OVERDUE' })
 * Reads window.location after mount (no useSearchParams → no Suspense needed, no hydration mismatch);
 * writes with history.replaceState (no navigation, no new history entry per key press). The `tab` param is left alone.
 */

import { useCallback, useEffect, useState } from 'react'

export type FilterValues = Record<string, string>

/** S354: fired after a saved view rewrote the link's filters */
export const FILTERS_EVENT = 'tn-filters'

/** pure: the filters a link carries (unknown keys ignored, missing = default) */
export function readFilters<T extends FilterValues>(search: string, defaults: T): T {
  const p = new URLSearchParams(search)
  const out = { ...defaults }
  for (const k of Object.keys(defaults)) {
    const v = p.get(k)
    if (v !== null) (out as FilterValues)[k] = v.slice(0, 200)
  }
  return out
}

/** pure: the link's query with these filters (defaults left out; other params such as `tab` kept) */
export function writeFilters<T extends FilterValues>(search: string, values: T, defaults: T): string {
  const p = new URLSearchParams(search)
  for (const k of Object.keys(defaults)) {
    const v = values[k]
    if (v === undefined || v === '' || v === defaults[k]) p.delete(k)
    else p.set(k, v)
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** pure: how many filters differ from the defaults (the search box is not counted) */
export function activeCount<T extends FilterValues>(values: T, defaults: T, ignore: string[] = ['q']): number {
  return Object.keys(defaults).filter((k) => !ignore.includes(k) && (values[k] ?? '') !== (defaults[k] ?? '')).length
}

export function useUrlFilters<T extends FilterValues>(defaults: T): [T, (patch: Partial<T>) => void, () => void] {
  const [values, setValues] = useState<T>(defaults)
  // defaults are a literal per page: keep the first one
  const [base] = useState(defaults)
  useEffect(() => {
    const read = () => { try { setValues(readFilters(window.location.search, base)) } catch { /* ignore */ } }
    read()
    // S354: a saved view (or the browser's back / forward) changed the link → read the filters again
    window.addEventListener(FILTERS_EVENT, read)
    window.addEventListener('popstate', read)
    return () => { window.removeEventListener(FILTERS_EVENT, read); window.removeEventListener('popstate', read) }
  }, [base])
  const write = useCallback((next: T) => {
    try {
      const q = writeFilters(window.location.search, next, base)
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${q}${window.location.hash}`)
    } catch { /* ignore */ }
  }, [base])
  const set = useCallback((patch: Partial<T>) => {
    setValues((prev) => { const next = { ...prev, ...patch } as T; write(next); return next })
  }, [write])
  const reset = useCallback(() => { setValues(base); write(base) }, [base, write])
  return [values, set, reset]
}
