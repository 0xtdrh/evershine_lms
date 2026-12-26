/**
 * Step 2 (owner 5/12): every Notification written anywhere (notifyUsers, notifyFamilies, dispatchNotification, direct
 * creates) is also pushed to the person's phones — after the write, in the background, never breaking it.
 * Wired in lib/prisma.ts — RELATIVE imports only (tsx scripts load it). The sender comes from instrumentation.ts.
 */
import type { PrismaClient } from '@prisma/client'
import { failedQuietly } from '../errors/quiet'

type Row = { userId: string; title: string; message: string; titleAr?: string | null; messageAr?: string | null; type: string; relatedId?: string | null }

/**
 * S2661 (owner 25/12): title / message / titleAr hold 191 letters. About 40 places write notices themselves, many with a reason somebody
 * typed: a long one lost the notice without a word, or cancelled the whole save when it sat in the same transaction (a leave decision).
 * Cut here, once for all; the Arabic text (no such limit) and the phone message stay whole.
 */
const cut = (s: string) => (s.length <= 190 ? s : `${s.slice(0, 189).replace(/[\ud800-\udbff]$/, '')}…`)
export function fitNotice<R extends { title: string; message: string; titleAr?: string | null }>(r: R): R {
  return { ...r, title: cut(r.title), message: cut(r.message), ...(r.titleAr ? { titleAr: cut(r.titleAr) } : {}) }
}

/** S2662: a notice that could not be written is reported (its writers swallow the error on purpose: it never breaks the action). */
async function noted<T>(type: string | undefined, write: () => Promise<T>): Promise<T> {
  try { return await write() } catch (e) { if (type !== 'SYSTEM_ERROR') failedQuietly(`notice ${type ?? ''}`.trim(), e); throw e }
}

export function withPushOnNotify<T extends PrismaClient>(client: T): T {
  return client.$extends({
    query: {
      notification: {
        async create({ args, query }) {
          const out = await noted(args.data.type, () => query({ ...args, data: fitNotice(args.data) }))
          send([args.data as unknown as Row])
          return out
        },
        async createMany({ args, query }) {
          const out = await noted((Array.isArray(args.data) ? args.data[0] : args.data)?.type, () => query({ ...args, data: Array.isArray(args.data) ? args.data.map(fitNotice) : fitNotice(args.data) }))
          send((Array.isArray(args.data) ? args.data : [args.data]) as unknown as Row[])
          return out
        },
      },
    },
  }) as unknown as T
}

type Sender = (rows: Row[]) => Promise<unknown>
/** The sender is registered by instrumentation.ts on the Node server (never imported here: a browser page that pulls
 * lib/prisma must not pull web-push / node:crypto into its bundle). Scripts and tests have no sender = nothing is pushed. */
export function setPushSender(fn: Sender) { (globalThis as { __tnPushSender?: Sender }).__tnPushSender = fn }

function send(rows: Row[]) {
  if (process.env.PUSH_DISABLED === '1' || process.env.VITEST) return
  const fn = (globalThis as { __tnPushSender?: Sender }).__tnPushSender
  if (!fn) return
  setTimeout(() => { fn(rows).catch((e) => console.error('[PUSH_AUTO]', e instanceof Error ? e.message : e)) }, 0)
}
