/**
 * Phase 1 (2026-11-28): system errors.
 * POST — a screen error from app/error.tsx / global-error.tsx (signed-in people only, 20 a minute, small body).
 * GET  — Super Admin: the list (open first) for Settings → Sign-in security.
 * PATCH — Super Admin: { id, solved: true } marks one solved (a new one after that opens it again); { allSolved: true } all.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { reportError } from '@/lib/errors/report'
import { ignorableClientError } from '@/lib/errors/rules'

export const dynamic = 'force-dynamic'

const clientSchema = z.object({ message: z.string().max(1000), path: z.string().max(190), digest: z.string().max(80).optional() })

export async function POST(request: Request) {
  const done = new NextResponse(null, { status: 204 })
  const session = await auth().catch(() => null)
  if (!session?.user?.id) return done
  if (!(await rateLimit(`client-error:${session.user.id}`, 20, MINUTE)).ok) return done
  const text = await request.text().catch(() => '')
  if (!text || text.length > 4000) return done
  let body: unknown
  try { body = JSON.parse(text) } catch { return done }
  const p = clientSchema.safeParse(body)
  if (!p.success || ignorableClientError(p.data.message)) return done
  await reportError({ kind: 'CLIENT', where: p.data.path.replace(/\?.*$/, ''), message: p.data.digest ? `${p.data.message} (${p.data.digest})` : p.data.message })
  return done
}

async function superAdmin() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (session.user.role !== 'SUPER_ADMIN') return { error: errors.forbidden() }
  return { session }
}

export async function GET() {
  const { error } = await superAdmin()
  if (error) return error
  const rows = await prisma.errorEvent.findMany({ orderBy: [{ resolvedAt: { sort: 'asc', nulls: 'first' } }, { lastAt: 'desc' }], take: 100 })
  return successResponse({ open: rows.filter((r) => !r.resolvedAt).length, rows })
}

const patchSchema = z.union([z.object({ id: z.string().min(1), solved: z.literal(true) }), z.object({ allSolved: z.literal(true) })])

export async function PATCH(request: Request) {
  const { session, error } = await superAdmin()
  if (error || !session) return error!
  const p = patchSchema.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const data = { resolvedAt: new Date(), resolvedById: session.user.id }
  const r = 'id' in p.data
    ? await prisma.errorEvent.updateMany({ where: { id: p.data.id, resolvedAt: null }, data })
    : await prisma.errorEvent.updateMany({ where: { resolvedAt: null }, data })
  return successResponse({ solved: r.count })
}
