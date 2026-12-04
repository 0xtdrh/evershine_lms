/**
 * Screens batch 1 (owner 4/12): the one order of a screen — header → key numbers → «waiting for you» line → filters →
 * the list. `phoneBar` = the header has a main action, which sits in a bar above the phone menu, so the page keeps room
 * for it at the bottom (nothing hides under it).
 */
import type { ReactNode } from 'react'

export function PageFrame({ children, phoneBar = false, width = 'max-w-7xl', className = '' }: { children: ReactNode; phoneBar?: boolean; width?: string; className?: string }) {
  return (
    <div data-testid="page-frame" className={`mx-auto space-y-4 p-3.5 sm:p-6 ${width} ${phoneBar ? 'pb-24 md:pb-6' : ''} ${className}`}>
      {children}
    </div>
  )
}
