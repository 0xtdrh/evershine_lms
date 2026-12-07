import { prisma } from '@/lib/prisma'

/**
 * One run at a time for a key (a MySQL named lock, held on its own connection for the whole job; the job itself may use any
 * connection). A second caller waits up to `waitSeconds`, then `onBusy()` answers. Used where «check, then create» must not
 * run twice at once: closing a cycle, billing a group (night hunt 7/12: a double click made two invoices / two next groups).
 */
export async function withNamedLock<T, B = never>(key: string, fn: () => Promise<T>, onBusy: () => B, waitSeconds = 30): Promise<T | B> {
  const name = key.slice(0, 64)
  return prisma.$transaction(async (tx) => {
    const got = await tx.$queryRaw<{ ok: number | bigint | null }[]>`SELECT GET_LOCK(${name}, ${waitSeconds}) AS ok`
    if (Number(got[0]?.ok) !== 1) return onBusy()
    try {
      return await fn()
    } finally {
      await tx.$queryRaw`SELECT RELEASE_LOCK(${name})`.catch(() => undefined)
    }
  }, { timeout: 180_000, maxWait: 30_000 })
}
