import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { txScope } from './tx-scope'

/**
 * One run at a time for a key (a MySQL named lock, held on its own connection for the whole job; the job itself may use any
 * connection). A second caller waits up to `waitSeconds`, then `onBusy()` answers. Used where «check, then create» must not
 * run twice at once: closing a cycle, billing a group (night hunt 7/12: a double click made two invoices / two next groups).
 */
export async function withNamedLock<T, B = never>(key: string, fn: () => Promise<T>, onBusy: () => B, waitSeconds = 30): Promise<T | B> {
  const name = key.slice(0, 64)
  // night 25/12: a lock taken inside another one is held on the same connection (they are few, lib/db/tx-scope.ts). Not when
  // that connection already holds this very name: MySQL would give it twice, and two jobs of one request would run together.
  const outer = txScope()
  if (outer?.locks && !outer.locks.has(name)) return hold(outer.tx as Prisma.TransactionClient, outer.locks)
  return prisma.$transaction((tx) => {
    const scope = txScope(), locks = new Set<string>()
    if (scope) scope.locks = locks
    return hold(tx, locks)
  }, { timeout: 180_000, maxWait: 30_000 })

  async function hold(tx: Prisma.TransactionClient, locks: Set<string>): Promise<T | B> {
    locks.add(name)
    try {
      const got = await tx.$queryRaw<{ ok: number | bigint | null }[]>`SELECT GET_LOCK(${name}, ${waitSeconds}) AS ok`
      if (Number(got[0]?.ok) !== 1) return onBusy()
      try {
        return await fn()
      } finally {
        await tx.$queryRaw`SELECT RELEASE_LOCK(${name})`.catch(() => undefined)
      }
    } finally { locks.delete(name) }
  }
}
