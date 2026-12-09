/**
 * S334 (owner 4/12): system health — speed.
 * POST { samples: [{ kind PAGE|API, path, ms }] } — from the dashboard of any signed-in person (6 batches a minute, ≤ 60 samples);
 *   added into one PerfStat row per Cairo day + kind + cleaned path. Always answers 204 (it must never bother a screen).
 * GET ?days=7 — Super Admin: the slowest screens and requests of the last N days, compared with the N days before.
 */
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { cleanBatch, groupBatch, mostTapped, overall, slowest, type PerfRow } from '@/lib/perf/rules'
import { cairoToday } from '@/lib/dates/cairo'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const done = new NextResponse(null, { status: 204 })
  const session = await auth().catch(() => null)
  if (!session?.user?.id) return done
  const text = await request.text().catch(() => '')
  if (!text || text.length > 20_000) return done
  if (!(await rateLimit(`perf:${session.user.id}`, 6, MINUTE)).ok) return done
  let body: unknown
  try { body = JSON.parse(text) } catch { return done }
  const rows = groupBatch(cleanBatch((body as { samples?: unknown })?.samples))
  if (!rows.length) return done
  const day = cairoToday()
  try {
    for (const r of rows) {
      await prisma.$executeRaw`INSERT INTO PerfStat (id, day, kind, path, count, totalMs, maxMs, slowCount, updatedAt)
        VALUES (${`${day}|${r.kind}|${r.path}`.slice(0, 191)}, ${day}, ${r.kind}, ${r.path}, ${r.count}, ${r.totalMs}, ${r.maxMs}, ${r.slowCount}, NOW(3))
        ON DUPLICATE KEY UPDATE count = count + VALUES(count), totalMs = totalMs + VALUES(totalMs), maxMs = GREATEST(maxMs, VALUES(maxMs)),
        slowCount = slowCount + VALUES(slowCount), updatedAt = NOW(3)`
    }
  } catch (e) {
    console.error('[PERF]', e)
  }
  return done
}

function dayMinus(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

export async function GET(request: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (session.user.role !== 'SUPER_ADMIN') return errors.forbidden()
  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7))
  const today = cairoToday()
  const from = dayMinus(today, days - 1), prevFrom = dayMinus(today, 2 * days - 1)
  const all = await prisma.$queryRaw<(PerfRow & { day: string })[]>(Prisma.sql`SELECT day, kind, path, count, totalMs, maxMs, slowCount FROM PerfStat WHERE day >= ${prevFrom}`)
  const norm = (r: PerfRow & { day: string }) => ({ ...r, count: Number(r.count), totalMs: Number(r.totalMs), maxMs: Number(r.maxMs), slowCount: Number(r.slowCount) })
  const now = all.filter((r) => r.day >= from).map(norm)
  const before = all.filter((r) => r.day < from).map(norm)
  // old rows (over 120 days) are dropped here: the table stays small without a separate job
  void prisma.$executeRaw`DELETE FROM PerfStat WHERE day < ${dayMinus(today, 120)}`.catch(() => undefined)
  return successResponse({
    days, from, to: today,
    pages: { ...overall(now, 'PAGE'), slowest: slowest(now, before, 'PAGE') },
    requests: { ...overall(now, 'API'), slowest: slowest(now, before, 'API') },
    taps: mostTapped(now, before),
  })
}
