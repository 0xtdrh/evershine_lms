/**
 * Phase 1 (owner, 2026-11-28): errors reach the Super Admin.
 * - Server errors: Next's `onRequestError` (instrumentation.ts) + every `errors.internal()` (the route is read from the stack,
 *   the message from the last console.error of the same moment).
 * - Screen errors: app/error.tsx + global-error.tsx post to /api/errors/client (signed-in people only).
 * Same kind + place + message (numbers and ids taken out) = one row with a counter. The Super Admins get a notification the first
 * time and again at most every 6 hours per error (and never more than 10 a hour in all). Never throws, never breaks the request.
 * Pure parts: lib/errors/rules.ts.
 */

import { createHash } from 'crypto'
import { prisma } from '@/lib/prisma'
import { notifyUsers } from '@/lib/notifications/events'
import { cleanMessage, errorSignature, shouldNotify, type ErrorKind } from './rules'

const sentAt: number[] = []
const HOUR = 3_600_000

export async function reportError(e: { kind: ErrorKind; where: string; message: string }) {
  try {
    const where = (e.where || '?').slice(0, 190)
    const message = cleanMessage(e.message)
    const signature = createHash('sha256').update(errorSignature(e.kind, where, message)).digest('hex')
    const now = new Date()
    const row = await prisma.errorEvent.upsert({
      where: { signature },
      create: { signature, kind: e.kind, where, message },
      update: { count: { increment: 1 }, lastAt: now, message, resolvedAt: null, resolvedById: null },
    })
    while (sentAt.length && Date.now() - sentAt[0] > HOUR) sentAt.shift()
    if (!shouldNotify(row.lastNotifiedAt, now, sentAt.length)) return
    sentAt.push(Date.now())
    await prisma.errorEvent.update({ where: { id: row.id }, data: { lastNotifiedAt: now } })
    const admins = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } })
    const kindAr = e.kind === 'CLIENT' ? 'شاشة' : 'السيرفر'
    await notifyUsers(admins.map((a) => a.id), 'SYSTEM_ERROR', {
      title: `System error (${e.kind === 'CLIENT' ? 'screen' : 'server'}): ${where}`,
      titleAr: `خطأ في ${kindAr}: ${where}`,
      message: `${message.slice(0, 180)}${row.count > 1 ? ` · ${row.count} times` : ''}`,
      messageAr: `${message.slice(0, 180)}${row.count > 1 ? ` · ${row.count} مرة` : ''} — التفاصيل في صفحة الأمان`,
    })
  } catch (err) {
    // the reporter itself must never fail the request (and never loop back into reporting)
    try { process.stderr.write(`[ERROR_REPORT] ${(err as Error)?.message ?? err}\n`) } catch { /* nothing */ }
  }
}

// ── the last console.error of this moment (routes log the real error just before `errors.internal()`) ──
// Kept on globalThis: instrumentation.ts and the API routes are separate bundles with their own copy of this module.
type Watch = { last: { at: number; text: string } | null; wrapped: boolean }
const watch = (): Watch => {
  const g = globalThis as unknown as { __tnErrWatch?: Watch }
  return (g.__tnErrWatch ??= { last: null, wrapped: false })
}

/** Called once by instrumentation.ts (Node only): remembers the last console.error so `errors.internal()` can say what failed. */
export function watchConsoleErrors() {
  const w = watch()
  if (w.wrapped) return
  w.wrapped = true
  const orig = console.error.bind(console)
  console.error = (...args: unknown[]) => {
    try {
      w.last = { at: Date.now(), text: args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a) } catch { return String(a) } })())).join(' ').slice(0, 600) }
    } catch { /* nothing */ }
    orig(...args)
  }
}

export function recentLoggedError(withinMs = 3000): string | null {
  const l = watch().last
  return l && Date.now() - l.at <= withinMs ? l.text : null
}
