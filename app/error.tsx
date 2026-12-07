'use client'

/**
 * app/error.tsx — Route-Level Error Boundary
 *
 * WHY separate from global-error.tsx:
 *  - global-error.tsx catches errors in the root html/body layout shell
 *  - error.tsx catches errors thrown by any page render inside the app
 *
 * Without this file those errors propagate to global-error.tsx, which
 * replaces the entire HTML document — sidebar, header, and layout are lost.
 * With this file, only the page content area is replaced, preserving nav.
 *
 * SECURITY: We NEVER expose error.message, stack traces, or module paths to
 * the browser. All internal detail is only written to console (server logs).
 * End users only ever see a sanitised, friendly message.
 *
 * Handled failure modes:
 *  1. ChunkLoadError / stale-bundle 404 (deployment rollover) → auto-reload
 *  2. API fetch errors that bubble past useQuery boundaries → "try again"
 *  3. Hydration errors, unexpected null-ref → "try again"
 */

import { useEffect, useState } from 'react'
import { AlertTriangle, RefreshCcw, Home } from 'lucide-react'
import Link from 'next/link'
import { AcademyLogo } from '@/components/AcademyLogo'
import { databaseUp } from '@/lib/db/health-client'
import { readLastSessions, type LastSessions } from '@/lib/db/last-seen'
import { L } from '@/lib/i18n/client'

// WHY: Chunk errors are a deployment artifact, not an application bug.
// The only correct resolution is a hard reload — not a React reset().
function isChunkError(err: Error): boolean {
  const msg = err?.message ?? ''
  return (
    msg.includes('Failed to load chunk') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk') ||
    msg.includes('from module')
  )
}

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const [countdown, setCountdown] = useState<number | null>(null)
  const isChunk = isChunkError(error)
  // S336: the database is down → a calm page + the last sessions seen on this device, and it comes back by itself
  const [dbDown, setDbDown] = useState(false)
  const [last, setLast] = useState<LastSessions | null>(null)
  useEffect(() => {
    if (isChunk) return
    let stop = false
    void databaseUp().then((up) => { if (!stop && !up) { setDbDown(true); setLast(readLastSessions()) } })
    return () => { stop = true }
  }, [isChunk])
  useEffect(() => {
    if (!dbDown) return
    const t = window.setInterval(async () => { if (await databaseUp()) window.location.reload() }, 20_000)
    return () => window.clearInterval(t)
  }, [dbDown])

  useEffect(() => {
    // Preserve full error detail in server/browser logs for operators.
    // This is the only place the real error.message is ever referenced.
    console.error('[RouteError]', {
      digest: error.digest,
      message: error.message,
      stack: error.stack,
    })

    // Phase 1 (28/11): tell the Super Admin (signed-in people only; the server ignores chunk / network errors)
    try {
      void fetch('/api/errors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ message: `${error?.name ?? 'Error'}: ${error?.message ?? ''}`.slice(0, 1000), path: window.location.pathname.slice(0, 190), digest: error?.digest }) }).catch(() => undefined)
    } catch { /* never break the error page */ }

    // For chunk errors: trigger auto-reload countdown.
    if (isChunk) setCountdown(3)
  }, [error, isChunk])

  // Auto-reload countdown tick
  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      window.location.reload()
      return
    }
    const t = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000)
    return () => clearTimeout(t)
  }, [countdown])

  // User-visible message: generic only — no internal path or module reference.
  const userMessage = isChunk
    ? L('The page needs to reload to load the latest version. This happens automatically after an update.', 'الصفحة محتاجة تتحمّل تاني علشان النسخة الجديدة. ده بيحصل لوحده بعد أي تحديث.')
    : L('We could not load this page safely. Please try again, or return to the dashboard.', 'ماقدرناش نفتح الصفحة دي. جرّب تاني أو ارجع للرئيسية.')

  if (dbDown) return (
    <div className="min-h-[60vh] flex items-center justify-center p-4" data-testid="db-down-page">
      <div className="w-full max-w-lg space-y-4 rounded-[2rem] border border-slate-200 bg-white p-8 text-center shadow-lg">
        <AcademyLogo variant="compact" className="mx-auto h-10 w-10" />
        <h1 className="text-xl font-extrabold text-slate-900">{L('The system is not available right now', 'السيستم مش متاح دلوقتي')}</h1>
        <p className="text-sm leading-relaxed text-slate-500">
          {L('Nothing was lost. The page opens again by itself as soon as the system is back (we check every 20 seconds).',
            'مفيش حاجة ضاعت. الصفحة هتفتح لوحدها أول ما السيستم يرجع (بنجرّب كل 20 ثانية).')}
        </p>
        {last && last.sessions.length > 0 && (
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-start" data-testid="db-down-last-sessions">
            <p className="mb-2 text-xs font-semibold text-slate-600">
              {L(`Today's sessions (last seen at ${last.savedAt})`, `حصص النهارده (آخر تحديث الساعة ${last.savedAt})`)}
            </p>
            <ul className="space-y-1 text-sm">
              {last.sessions.map((x, i) => (
                <li key={i} className="flex gap-3"><span className="w-12 shrink-0 font-mono font-bold text-slate-700" dir="ltr">{x.time}</span><span className="min-w-0 truncate" dir="auto">{x.label}</span></li>
              ))}
            </ul>
          </div>
        )}
        <button onClick={() => window.location.reload()} className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white">
          <RefreshCcw className="h-4 w-4" />{L('Try now', 'جرّب دلوقتي')}
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4 bg-slate-50/50">
      {/* Soft background accent */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-red-100/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
      </div>

      <div className="relative w-full max-w-lg text-center space-y-6 bg-white p-10 rounded-[2rem] border border-slate-200 shadow-lg">
        {/* Status icon */}
        <div
          className="mx-auto w-20 h-20 bg-amber-50 rounded-2xl flex items-center justify-center"
        >
          <AlertTriangle className="w-10 h-10 text-amber-500" />
        </div>

        {/* Heading */}
        <h1
          className="text-2xl font-extrabold text-slate-900"
        >
          {isChunk ? L('Update available', 'فيه تحديث') : L('Page error', 'حصلت مشكلة في الصفحة')}
        </h1>

        {/* Generic user message — never contains internal detail */}
        <p
          className="text-slate-500 leading-relaxed text-sm max-w-sm mx-auto"
        >
          {userMessage}
        </p>

        {/* Countdown pill (chunk errors only) */}
        {isChunk && countdown !== null && (
          <p
            className="rounded-2xl bg-blue-50 border border-blue-100 px-4 py-2.5 text-sm text-blue-700 font-semibold"
          >
            {L(`Reloading automatically in ${countdown}s…`, `هتتحمّل تاني لوحدها بعد ${countdown} ثانية…`)}
          </p>
        )}

        {/* Opaque digest reference for support — safe, contains no stack info */}
        {!isChunk && error.digest && (
          <p
            className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-400 font-mono"
          >
            {L('Reference', 'رقم المرجع')}: {error.digest}
          </p>
        )}

        {/* Recovery actions */}
        <div
          className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2"
        >
          <button
            onClick={() => (isChunk ? window.location.reload() : reset())}
            className="group flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-2.5 rounded-full bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-all active:scale-95 shadow-md"
          >
            <RefreshCcw className="w-4 h-4 transition-transform group-hover:rotate-180 duration-500" />
            {isChunk ? L('Reload now', 'حمّل دلوقتي') : L('Try again', 'جرّب تاني')}
          </button>

          <Link
            href="/dashboard"
            className="group flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-2.5 rounded-full border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all active:scale-95 shadow-sm"
          >
            <Home className="w-4 h-4" />
            {L('Dashboard', 'الرئيسية')}
          </Link>
        </div>

        {/* Academy brand mark */}
        <div className="pt-6 border-t border-slate-100">
          <AcademyLogo variant="compact" className="w-7 h-7 mx-auto opacity-40 grayscale" />
        </div>
      </div>
    </div>
  )
}
