'use client'

import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { L, useI18n } from '@/lib/i18n/client'

/** Sun / moon button that switches the whole system between light and dark. */
export function ThemeToggle({ className }: { className?: string }) {
  useI18n() // re-render on a language switch
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const dark = mounted && resolvedTheme === 'dark'

  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? L('Switch to light mode', 'الوضع الفاتح') : L('Switch to dark mode', 'الوضع الغامق')}
      title={dark ? L('Light mode', 'الوضع الفاتح') : L('Dark mode', 'الوضع الغامق')}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900',
        className
      )}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  )
}
