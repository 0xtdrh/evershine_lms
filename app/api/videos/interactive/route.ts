/**
 * S75 (owner 29/11): interactive lesson video.
 *   GET    ?blockId=&g=            → my answers + summary (student; staff get nothing saved)
 *   POST   { groupId?, blockId, itemId, answer } → graded on the server (staff = preview, nothing saved)
 *   DELETE ?blockId=&g=            → «try again» (clears this try's answers, the best score stays)
 */

import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { answerItem, myAnswers, resetAnswers } from '@/lib/videos/interactive-engine'

const body = z.object({
  groupId: z.string().max(40).nullable().optional(),
  blockId: z.string().min(1).max(40),
  itemId: z.string().min(1).max(40),
  answer: z.union([z.string().max(2000), z.boolean(), z.array(z.string().max(90)).max(12)]).optional(),
  /** S104: ask for the hint (the question then counts half) */
  hint: z.boolean().optional(),
})

type Out = { ok: boolean; value?: unknown; code?: string; message?: string }
function reply(o: Out) {
  if (o.ok) return successResponse(o.value)
  if (o.code === 'NOT_FOUND') return errors.notFound('Interactive video')
  if (o.code === 'VALIDATION_ERROR') return errors.badRequest(o.message ?? 'Invalid')
  return errors.forbidden(o.message ?? 'Not allowed')
}
const user = async () => { const s = await auth(); return s?.user ? { id: s.user.id, role: s.user.role } : null }

export async function GET(request: Request) {
  const u = await user()
  if (!u) return errors.unauthorized()
  const q = new URL(request.url).searchParams
  return reply(await myAnswers(u, q.get('blockId') ?? '', q.get('g')) as Out)
}

export async function POST(request: Request) {
  const u = await user()
  if (!u) return errors.unauthorized()
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return reply(await answerItem(u, parsed.data as never) as Out)
}

export async function DELETE(request: Request) {
  const u = await user()
  if (!u) return errors.unauthorized()
  const q = new URL(request.url).searchParams
  return reply(await resetAnswers(u, q.get('blockId') ?? '', q.get('g')) as Out)
}
