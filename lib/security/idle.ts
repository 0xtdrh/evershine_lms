/**
 * Idle sign-out maths (Phase 1, 28/11). The warning shows for the last 60 seconds (the last third when the limit is very
 * short, never less than 20 s). Tests: tests/error-alerts.test.ts.
 */
export function warnSeconds(minutes: number): number {
  return Math.max(20, Math.min(60, Math.round((minutes * 60) / 3)))
}

export function idleState(idleMs: number, minutes: number): { state: 'OK' } | { state: 'WARN'; secondsLeft: number } | { state: 'OUT' } {
  if (!minutes || minutes <= 0) return { state: 'OK' }
  const limit = minutes * 60_000
  if (idleMs >= limit) return { state: 'OUT' }
  const left = Math.ceil((limit - idleMs) / 1000)
  return left <= warnSeconds(minutes) ? { state: 'WARN', secondsLeft: left } : { state: 'OK' }
}
