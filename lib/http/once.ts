/**
 * withOnce(handler): the server half of ./once-rules.ts, for routes that create money or a seat. Outermost wrapper:
 *   export const POST = withOnce(withMonthLock(POST_), may)
 * `may` = the route's own rights (permission + place), asked again before a saved answer is given: the job may have changed since.
 * The first request with a key writes its row (RequestOnce) and runs. The same key again:
 *   saved → the saved answer · still running → waits a little, then 409 · stopped in the middle → 409 «look at the list first»
 *   another person, address or body → refused.
 * A refusal (4xx) saved nothing, so its row goes away. An error (5xx) may have saved a part: the row stays as «stopped».
 * A request without a key (an old open page, a script) runs as before.
 * No transaction and no named lock is held while the route runs (S2618: held connections froze the system): the row is the mark.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import type { Role } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors } from '@/lib/api-response'
import { ENDED_HEADER, goodKey, KEEP_DAYS, KEY_MISMATCH, newRequestKey, NOT_FINISHED, ONCE_HEADER, REPEATED_HEADER, STILL_RUNNING, withoutSecrets } from './once-rules'

/** how long a repeat waits for the first one */
const WAIT_MS = 6_000
const STEP_MS = 300
/** longer than any request may run (a named lock is 30 s of waiting + 180 s of work): after this the first one is dead */
export const ALIVE_MS = 4 * 60_000

export interface Replay { user: { id: string; role: Role }; params: Record<string, string>; body: any; answer: any } // eslint-disable-line @typescript-eslint/no-explicit-any
type May = (r: Replay) => boolean | Promise<boolean>
/**
 * The saved answer can carry a gift link or an event ticket whose own table keeps only its hash. So it is locked with the browser's
 * key, which the row does not have (it has its sha256): only the same press can read it again.
 */
const lockOf = (sent: string) => createHash('sha256').update(`answer\n${sent}`).digest()
export function seal(sent: string, text: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', lockOf(sent), iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function unseal(sent: string, sealed: string): string {
  const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', lockOf(sent), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}
/** The row's id. A hash and not the key itself: MySQL compares text without looking at capital letters, a hash is compared exactly. */
export const rowKey = (key: string) => createHash('sha256').update(key).digest('hex')

/** Tells the browser that this press is over (once-rules.ts, pressEnded). */
const over = (r: Response) => { r.headers.set(ENDED_HEADER, '1'); return r }
/** a mark is renewed this often while its job runs */
const RENEW_MS = 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const dbCode = (e: unknown) => (e as { code?: string } | null)?.code

/** The row after the work: tried twice, and never turns a saved payment into an error (a row left RUNNING answers «not finished»). */
async function settle(write: () => Promise<unknown>) {
  for (let i = 0; i < 2; i++) {
    try { await write(); return } catch (e) { console.error('[REQUEST_ONCE]', e); if (i === 0) await sleep(200) }
  }
}

/** The saved answer, or null when it cannot be opened (cut or changed in the table). */
function opened(sent: string, sealed: string | null): string | null {
  if (!sealed) return '{"success":true,"data":null}'
  try { const text = unseal(sent, sealed); JSON.parse(text); return text } catch (e) { console.error('[REQUEST_ONCE] answer', e); return null }
}
const notFinished = () => over(errorResponse(NOT_FINISHED, 'The first try stopped in the middle, so it may be saved. Look at the list first; if it is not there, press again · المحاولة الأولى وقفت في النص، وممكن تكون اتسجّلت. بص على القايمة الأول، ولو مش موجودة دوس تاني', 409))

/** null = this request is the first: run it. A Response = the answer of a repeat. */
async function claim(sent: string, key: string, me: { userId: string; route: string; bodyHash: string }, may: (answer: unknown) => Promise<boolean>): Promise<Response | null> {
  const until = Date.now() + WAIT_MS
  for (;;) {
    const row = await prisma.requestOnce.findUnique({ where: { key } })
    if (!row) {
      try { await prisma.requestOnce.create({ data: { key, ...me, status: 'RUNNING', createdAt: new Date() } }); return null } catch (e) { if (dbCode(e) !== 'P2002') throw e }
    } else {
      if (row.userId !== me.userId || row.route !== me.route || row.bodyHash !== me.bodyHash) return over(errorResponse(KEY_MISMATCH, 'The first try was sent by another account, so it may be saved already. Look at the list first; if it is not there, press again · المحاولة الأولى اتبعتت من حساب تاني، وممكن تكون اتسجّلت. بص على القايمة الأول، ولو مش موجودة دوس تاني', 409))
      if (row.status === 'DONE') {
        const answer = opened(sent, row.answer)
        if (!answer) return notFinished() // it cannot be read again: the press ends, and the person looks at the list
        if (!(await may(JSON.parse(answer)))) return errors.forbidden()
        return new Response(answer, { status: row.httpStatus ?? 200, headers: { 'content-type': 'application/json', [REPEATED_HEADER]: '1' } })
      }
      if (row.status !== 'RUNNING' || Date.now() - row.createdAt.getTime() > ALIVE_MS) return notFinished()
    }
    if (Date.now() >= until) return errorResponse(STILL_RUNNING, 'It is still being saved. Wait a moment and press again: it will not be saved twice · لسه بيتسجّل. استنى شوية ودوس تاني: مش هتتسجّل مرتين', 409)
    await sleep(row ? STEP_MS : 20)
  }
}

export function withOnce<A extends [NextRequest, ...unknown[]]>(handler: (...args: A) => Promise<Response>, may: May) {
  return async (...args: A): Promise<Response> => {
    const request = args[0], sent = request.headers.get(ONCE_HEADER)
    if (!sent) return handler(...args)
    if (!goodKey(sent)) return errors.badRequest('Reload the page and try again · حدّث الصفحة وجرّب تاني')
    const user = (await auth())?.user, userId = user?.id
    if (!user || !userId) return handler(...args) // the route itself answers «sign in»
    const route = `${request.method} ${new URL(request.url).pathname}`.slice(0, 190)
    const text = await request.clone().text(), bodyHash = createHash('sha256').update(text).digest('hex'), key = rowKey(sent)
    const allowed = async (answer: unknown) => {
      let body: unknown = null
      try { body = JSON.parse(text) } catch { /* an unreadable body was never saved */ }
      return may({ user: { id: userId, role: user.role as Role }, params: ((await (args[1] as { params?: unknown } | undefined)?.params) ?? {}) as Record<string, string>, body, answer })
    }
    let first: Response | null
    try { first = await claim(sent, key, { userId, route, bodyHash }, allowed) } catch (e) {
      console.error('[REQUEST_ONCE]', e)
      if (dbCode(e) === 'P2021') return handler(...args) // the new code is up a moment before its table: taking money goes on as before
      return errors.internal() // nothing ran
    }
    if (first) return first
    const stopped = () => settle(() => prisma.requestOnce.updateMany({ where: { key }, data: { status: 'STOPPED' } }))
    let res: Response
    try { res = await handler(...args) } catch (e) { await stopped(); throw e }
    if (res.status >= 500) await stopped()
    else if (!res.ok) { await settle(() => prisma.requestOnce.deleteMany({ where: { key } })); over(res) }
    else {
      const answer = await res.clone().json().then((j) => seal(sent, JSON.stringify(withoutSecrets(j)))).catch(() => null)
      await settle(() => prisma.requestOnce.updateMany({ where: { key }, data: { status: 'DONE', httpStatus: res.status, answer } }))
    }
    return res
  }
}

/**
 * One job at a time for a name, WITHOUT holding a connection (a named lock would, for the minutes a long send takes): a row is the
 * mark. A running job renews its mark every minute, so a mark older than ALIVE_MS belongs to a run that died. The second caller waits a little, then `onBusy()` answers.
 */
export async function withMark<T>(name: string, userId: string, fn: () => Promise<T>, onBusy: () => never, waitMs = 10_000): Promise<T> {
  const key = rowKey(`mark:${name}`), mine = newRequestKey(), until = Date.now() + waitMs
  for (;;) {
    try { await prisma.requestOnce.deleteMany({ where: { key, createdAt: { lt: new Date(Date.now() - ALIVE_MS) } } }) } catch (e) { if (dbCode(e) === 'P2021') return fn(); throw e } // the table is not there yet
    if (!(await prisma.requestOnce.findUnique({ where: { key }, select: { key: true } }))) {
      try { await prisma.requestOnce.create({ data: { key, userId, route: `mark:${name}`.slice(0, 190), bodyHash: mine, status: 'RUNNING', createdAt: new Date() } }); break } catch (e) { if (dbCode(e) !== 'P2002') throw e }
    }
    if (Date.now() >= until) return onBusy()
    await sleep(STEP_MS)
  }
  // a long send stays alive: without this its mark looked dead after ALIVE_MS and a second one started beside it
  const alive = setInterval(() => { prisma.requestOnce.updateMany({ where: { key, bodyHash: mine }, data: { createdAt: new Date() } }).catch((e) => console.error('[REQUEST_ONCE]', e)) }, RENEW_MS)
  try { return await fn() } finally { clearInterval(alive); await settle(() => prisma.requestOnce.deleteMany({ where: { key, bodyHash: mine } })) }
}

/** Daily job: answers older than two days (the browser forgot their keys a day before). */
export const cleanOldRequests = () => prisma.requestOnce.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } })
