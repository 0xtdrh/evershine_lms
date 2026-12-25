/**
 * S2662 (owner 25/12): work that runs beside a save and must never break it (a notice, points, a partner's report) used to fail
 * without a trace. It still never breaks the save, but the fault is written down and the Super Admin sees it (Security page).
 * No imports: lib/prisma.ts loads it. The reporter is registered by instrumentation.ts; scripts and tests have none.
 */
type Reporter = (e: { kind: 'SERVER'; where: string; message: string }) => Promise<unknown>
const box = globalThis as { __tnQuietReporter?: Reporter }
export function setQuietReporter(fn: Reporter) { box.__tnQuietReporter = fn }

/** A refusal the person is told about (text too long, closed month, the same row twice, two saves at once) is not a fault. */
const NORMAL = ['P2000', 'P2020', 'P2002', 'P2034', 'MONTH_LOCKED']

export function failedQuietly(where: string, err: unknown) {
  if (NORMAL.includes(String((err as { code?: unknown } | null)?.code ?? ''))) return
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
  console.error(`[QUIET] ${where}`, message)
  const report = box.__tnQuietReporter
  if (report) setTimeout(() => { report({ kind: 'SERVER', where, message }).catch(() => undefined) }, 0)
}
/** `.catch(quietly('place', null))` */
export const quietly = <T>(where: string, value: T) => (err: unknown): T => { failedQuietly(where, err); return value }
