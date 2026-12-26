/**
 * Phase 1 (2026-11-28): server errors reach the Super Admin (lib/errors/report.ts). Node runtime only (the database
 * client and `crypto` cannot load on the edge): each import sits DIRECTLY inside `if (NEXT_RUNTIME === 'nodejs')` so the
 * bundler drops it from the edge build (webpack failed with an early-return style). Errors of the "not found" / redirect
 * kind are Next's normal flow, not bugs.
 */

import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { watchConsoleErrors, reportError } = await import('./lib/errors/report')
    watchConsoleErrors()
    // S2662: work beside a save that fails is reported too (lib/errors/quiet.ts)
    const { setQuietReporter } = await import('./lib/errors/quiet')
    setQuietReporter(reportError)
    // step 2 (owner 5/12): every notification also goes to the person's phones (Web Push) — Node server only
    const { pushRows } = await import('./lib/push/engine')
    const { setPushSender } = await import('./lib/push/auto')
    setPushSender(pushRows as never)
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const digest = typeof err === 'object' && err !== null && 'digest' in err ? String((err as { digest: unknown }).digest) : ''
    if (/^NEXT_(NOT_FOUND|REDIRECT|HTTP_ERROR_FALLBACK)/.test(digest)) return
    // a text too long / a closed month is the person's to fix and the screen says so: not a fault to report (final test 14/12)
    if (['P2000', 'P2020', 'MONTH_LOCKED'].includes(String((err as { code?: unknown } | null)?.code ?? ''))) return
    const { reportError } = await import('./lib/errors/report')
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    await reportError({ kind: 'SERVER', where: `${request.method} ${request.path}`, message: digest && !(err instanceof Error) ? `${message} (${digest})` : message })
  }
}
