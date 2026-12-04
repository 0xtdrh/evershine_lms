'use client'

/** S334: starts the «screen speed» timer on every address change (lib/perf/client.ts). Renders nothing. */
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { perfPageStart } from '@/lib/perf/client'

export function PerfWatch() {
  const pathname = usePathname()
  useEffect(() => {
    if (pathname) perfPageStart(pathname)
  }, [pathname])
  return null
}
