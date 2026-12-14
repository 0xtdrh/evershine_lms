'use client'

/**
 * A list that can be opened already searched: /page?q=<words> (a name in another screen links to its row in the list).
 * Same shape as useState(''), read after mount like use-url-tab.ts.
 */

import { useEffect, useState } from 'react'

export function useUrlSearch(): [string, (v: string) => void] {
  const [q, setQ] = useState('')
  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('q')
      if (t) setQ(t.slice(0, 80))
    } catch { /* ignore */ }
  }, [])
  return [q, setQ]
}
