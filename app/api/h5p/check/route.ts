/**
 * S108 (owner 30/11): POST { groupId, blockId, k, question?, answer? } — a student tapped option k of an HTML lesson file.
 * The first answer of its question is kept (it counts), then { ok, right } tells the file what to colour.
 */

import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { checkHtmlOption } from '@/lib/h5p/engine'

const body = z.object({ groupId: z.string().min(1).max(40), blockId: z.string().min(1).max(40), k: z.number().int().min(0).max(5000), question: z.string().max(400).optional(), answer: z.string().max(300).optional() })

export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const r = await checkHtmlOption({ id: session.user.id, role: session.user.role }, parsed.data as never)
  if (!r.ok) return r.code === 'NOT_FOUND' ? errors.notFound('Option') : errors.forbidden(r.message)
  return successResponse(r.value)
}
