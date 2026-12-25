/**
 * Night 25/12: five payments at the same moment froze the system for 20 seconds and were all refused. Each save holds one
 * of the few database connections (lib/db-url.ts: 5, and 3 on Vercel); the change log and the month-close guard then asked for
 * a SECOND one inside it. With every connection held by a save that waits for another, nobody could finish.
 * Two rules, both applied in lib/prisma.ts for the whole system:
 *  1. what a save has to read on the way (old values, closed months) is read on its own connection → `inTx()`;
 *  2. one connection always stays free of saves → `txGate()`; the others wait their turn here, not holding anything.
 * A save started inside another one (a named lock around a save) never waits here: the outer one is waiting for it.
 * Imports nothing (it reaches shared bundles through lib/prisma.ts): lib/permission-context.ts plugs in the store. Without it
 * (scripts) everything works as before.
 */
export interface TxScope { tx: unknown; /** only on the connection of a named lock: the names it holds (lib/db/named-lock.ts) */ locks?: Set<string> }
interface Store { get: () => TxScope | undefined; run: <T>(s: TxScope, fn: () => T) => T }
let store: Store | null = null

export function setTxStore(s: Store) { store = s }
export const hasTxStore = () => store !== null

/** The save this code runs in (undefined = none, or it has already ended). The connection of a named lock is not a save: its
 * job writes on other connections, and what this one reads stays as it was at its first read. */
export function inTx<T = unknown>(): T | undefined {
  const s = store?.get()
  return (s?.tx && !s.locks ? s.tx : undefined) as T | undefined
}

/** The same with its details, while it is open. */
export function txScope(): TxScope | undefined {
  const s = store?.get()
  return s?.tx ? s : undefined
}

/** True inside a save, also right after its end. */
const nested = () => store?.get() !== undefined

/** Runs the body of a save so that `inTx()` finds it, until it ends. */
export async function runInTx<T>(tx: unknown, fn: () => T | Promise<T>): Promise<T> {
  if (!store) return fn()
  const scope: TxScope = { tx }
  try { return await store.run(scope, () => fn()) } finally { scope.tx = null }
}

/** At most `size` outer saves at once in this process; a longer wait than `waitMs` goes on as before (the pool decides). */
export function txGate(size: number) {
  let running = 0
  const queue: (() => void)[] = []
  return async <T>(waitMs: number, job: () => Promise<T>): Promise<T> => {
    if (!store || nested()) return job()
    let counted = true
    if (running < size) running++
    else counted = await new Promise<boolean>((go) => {
      const turn = () => { clearTimeout(late); go(true) } // the place is handed over: `running` stays the same
      const late = setTimeout(() => { queue.splice(queue.indexOf(turn), 1); go(false) }, waitMs)
      queue.push(turn)
    })
    try { return await job() } finally { if (counted) { const next = queue.shift(); if (next) next(); else running-- } }
  }
}
