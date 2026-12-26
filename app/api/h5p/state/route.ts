/**
 * S84-b / S90 (owner 29/11): where the student stopped in an interactive lesson item (resume on any device).
 * GET ?blockId=&groupId= → { saved: { state, progress, version, savedAt } | null }
 * PUT { blockId, groupId, state?, progress?, version? } — the student only (same access as playing it); JSON ≤ 64 KB.
 * DELETE ?blockId=&groupId= — «start again». Staff preview keeps nothing on the server.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { clearState, loadState, saveState } from '@/lib/h5p/engine'

export const dynamic = 'force-dynamic'

const fail = (r: { code?: string; message?: string }) =>
  r.code === 'NOT_FOUND' ? errors.notFound('Activity') : r.code === 'BAD_STATE' ? errorResponse('BAD_STATE', r.message ?? 'Bad state', 400) : errors.forbidden(r.message)

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const q = req.nextUrl.searchParams
  const r = await loadState({ id: session.user.id, role: session.user.role }, q.get('blockId') ?? '', q.get('groupId'))
  if (!r.ok) return fail(r)
  return successResponse({ saved: r.saved, kept: r.kept })
}

const body = z.object({ blockId: z.string().min(1).max(40), groupId: z.string().min(1).max(40), state: z.unknown().optional(), progress: z.number().nullable().optional(), version: z.string().max(64).nullable().optional() })

export async function PUT(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  // a save every ~3 s while working; a page gone wild is stopped
  const limited = await rateLimit(`lesson-state:${session.user.id}`, 60, MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const text = await req.text()
  if (text.length > 80 * 1024) return errorResponse('BAD_STATE', 'The state is bigger than 64 KB', 400)
  let json: unknown
  try { json = JSON.parse(text) } catch { return errors.badRequest('Invalid JSON') }
  const p = body.safeParse(json)
  if (!p.success) return errors.validation(p.error)
  const r = await saveState({ id: session.user.id, role: session.user.role }, p.data as never)
  if (!r.ok) return fail(r)
  return successResponse({ saved: true })
}

export async function DELETE(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const q = req.nextUrl.searchParams
  const r = await clearState({ id: session.user.id, role: session.user.role }, q.get('blockId') ?? '', q.get('groupId') ?? '')
  if (!r.ok) return fail(r)
  return successResponse({ cleared: true })
}
