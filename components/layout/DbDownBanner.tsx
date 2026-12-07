'use client'

/**
 * S336: when a request answers 503 DB_UNAVAILABLE (lib/db/down.ts), a calm bar shows at the top of every screen — «the system is
 * not available right now, nothing was lost» — and /api/health is asked every 20 s. When the database is back the bar says so
 * for a moment and every screen reloads its data (no page reload, nothing typed is lost).
 */
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, CheckCircle2 } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { DB_DOWN_EVENT, DB_UP_EVENT, databaseUp, setDbDownShown } from '@/lib/db/health-client'

const CHECK_MS = 20_000

export function DbDownBanner() {
  useI18n()
  const qc = useQueryClient()
  const [state, setState] = useState<'ok' | 'down' | 'back'>('ok')

  useEffect(() => {
    const onDown = () => { setDbDownShown(true); setState('down') }
    const onUp = () => setState((s) => (s === 'down' ? 'back' : s))
    window.addEventListener(DB_DOWN_EVENT, onDown)
    window.addEventListener(DB_UP_EVENT, onUp)
    return () => { window.removeEventListener(DB_DOWN_EVENT, onDown); window.removeEventListener(DB_UP_EVENT, onUp) }
  }, [])

  useEffect(() => {
    if (state === 'back') { void qc.invalidateQueries(); const t = window.setTimeout(() => setState('ok'), 4000); return () => window.clearTimeout(t) }
    if (state !== 'down') return
    let stop = false
    const t = window.setInterval(async () => {
      if (stop || !(await databaseUp())) return
      setDbDownShown(false)
      setState('back')
    }, CHECK_MS)
    return () => { stop = true; window.clearInterval(t) }
  }, [state, qc])

  if (state === 'ok') return null
  return (
    <div role="status" data-testid="db-down-banner"
      className={`sticky top-0 z-50 flex items-center gap-2 px-4 py-2 text-sm font-semibold ${state === 'down' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>
      {state === 'down' ? <CloudOff className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
      <span className="min-w-0 flex-1">
        {state === 'down'
          ? L('The system is not available right now — nothing was lost. We check again every 20 seconds; what you typed stays on the screen.',
            'السيستم مش متاح دلوقتي — مفيش حاجة ضاعت. بنجرّب تاني كل 20 ثانية، واللي كتبته فاضل على الشاشة.')
          : L('The system is back.', 'السيستم رجع.')}
      </span>
    </div>
  )
}
