/**
 * withOnce(handler): the server half of ./once-rules.ts, for routes that create money or a seat. Outermost wrapper:
 *   export const POST = withOnce(withMonthLock(POST_))
 * The first request with a key writes its row (RequestOnce) and runs. The same key again:
 *   saved → the saved answer · still running → waits a little, then 409 · stopped in the middle → 409 «look at the list first»
 *   another person, address or body → refused.
 * A refusal (4xx) saved nothing, so its row goes away. An error (5xx) may have saved a part: the row stays as «stopped».
 * A request without a key (an old open page, a script) runs as before.
 */
import { createHash } from 'crypto'
import type { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors } from '@/lib/api-response'
import { goodKey, KEEP_DAYS, KEY_MISMATCH, NOT_FINISHED, ONCE_HEADER, STILL_RUNNING, withoutSecrets } from './once-rules'

/** how long a repeat waits for the first one */
const WAIT_MS = 6_000
const STEP_MS = 300
/** longer than any request may run (a named lock is 30 s of waiting + 180 s of work): after this the first one is dead */
export const ALIVE_MS = 4 * 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const dbCode = (e: unknown) => (e as { code?: string } | null)?.code

/** The row after the work: tried twice, and never turns a saved payment into an error (a row left RUNNING answers «not finished»). */
async function settle(write: () => Promise<unknown>) {
  for (let i = 0; i < 2; i++) {
    try { await write(); return } catch (e) { console.error('[REQUEST_ONCE]', e); if (i === 0) await sleep(200) }
  }
}

/** null = this request is the first: run it. A Response = the answer of a repeat. */
async function claim(key: string, me: { userId: string; route: string; bodyHash: string }): Promise<Response | null> {
  const until = Date.now() + WAIT_MS
  for (;;) {
    const row = await prisma.requestOnce.findUnique({ where: { key } })
    if (!row) {
      try { await prisma.requestOnce.create({ data: { key, ...me, status: 'RUNNING', createdAt: new Date() } }); return null } catch (e) { if (dbCode(e) !== 'P2002') throw e }
    } else {
      if (row.userId !== me.userId || row.route !== me.route || row.bodyHash !== me.bodyHash) return errorResponse(KEY_MISMATCH, 'This request does not match the first one. Reload the page and try again · الطلب ده مش زي الأول. حدّث الصفحة وجرّب تاني', 409)
      if (row.status === 'DONE') return new Response(row.answer ?? '{"success":true,"data":null}', { status: row.httpStatus ?? 200, headers: { 'content-type': 'application/json', 'x-request-repeated': '1' } })
      if (row.status !== 'RUNNING' || Date.now() - row.createdAt.getTime() > ALIVE_MS) return errorResponse(NOT_FINISHED, 'The first try stopped in the middle, so it may be saved. Look at the list first; if it is not there, press again · المحاولة الأولى وقفت في النص، وممكن تكون اتسجّلت. بص على القايمة الأول، ولو مش موجودة دوس تاني', 409)
    }
    if (Date.now() >= until) return errorResponse(STILL_RUNNING, 'It is still being saved. Look at the list first, then try again in a moment · لسه بيتسجّل. بص على القايمة الأول، وجرّب تاني بعد شوية', 409)
    await sleep(row ? STEP_MS : 20)
  }
}

export function withOnce<A extends [NextRequest, ...unknown[]]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const request = args[0], key = request.headers.get(ONCE_HEADER)
    if (!key) return handler(...args)
    if (!goodKey(key)) return errors.badRequest('Reload the page and try again · حدّث الصفحة وجرّب تاني')
    const userId = (await auth())?.user?.id
    if (!userId) return handler(...args) // the route itself answers «sign in»
    const route = `${request.method} ${new URL(request.url).pathname}`.slice(0, 190)
    const bodyHash = createHash('sha256').update(await request.clone().text()).digest('hex')
    let first: Response | null
    try { first = await claim(key, { userId, route, bodyHash }) } catch (e) {
      console.error('[REQUEST_ONCE]', e)
      if (dbCode(e) === 'P2021') return handler(...args) // the new code is up a moment before its table: taking money goes on as before
      return errors.internal() // nothing ran
    }
    if (first) return first
    const stopped = () => settle(() => prisma.requestOnce.updateMany({ where: { key }, data: { status: 'STOPPED' } }))
    let res: Response
    try { res = await handler(...args) } catch (e) { await stopped(); throw e }
    if (res.status >= 500) await stopped()
    else if (!res.ok) await settle(() => prisma.requestOnce.deleteMany({ where: { key } }))
    else {
      const answer = await res.clone().json().then((j) => JSON.stringify(withoutSecrets(j)), () => null)
      await settle(() => prisma.requestOnce.updateMany({ where: { key }, data: { status: 'DONE', httpStatus: res.status, answer } }))
    }
    return res
  }
}

/** Daily job: answers older than two days (the browser forgot their keys a day before). */
export const cleanOldRequests = () => prisma.requestOnce.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } })
