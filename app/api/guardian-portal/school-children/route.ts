/**
 * Schools pack B piece 2 — a SIGNED-IN family: «is this your child?» (children of a school list carrying this family's mobile)
 * and adding a child by its family code. GET → list; POST { code? | inviteId?, birthDate?, gender?, photos? } → link (or HELD).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'
import { guardianOfUser, AccountError } from '@/lib/accounts/engine'
import { claimSignedIn, myListChildren } from '@/lib/class-lists/invites'

async function me() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized() }
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return { error: errors.forbidden() }
  const g = await guardianOfUser(session.user.id)
  return g ? { guardianId: g.id, userId: session.user.id } : { error: errors.forbidden() }
}

export async function GET() {
  const m = await me()
  if ('error' in m) return m.error
  return successResponse(await myListChildren(m.guardianId))
}

const body = z.object({
  code: z.string().max(20).optional().nullable(),
  inviteId: z.string().max(40).optional().nullable(),
  birthDate: z.string().max(20).optional().nullable(),
  gender: z.enum(['MALE', 'FEMALE']).optional().nullable(),
  photos: z.boolean().optional(),
})

export async function POST(request: NextRequest) {
  const m = await me()
  if ('error' in m) return m.error
  if (!(await rateLimit(`school-child:${m.userId}`, 15, HOUR)).ok) return errorResponse('TOO_MANY', 'Too many tries, wait a little · محاولات كتير، استنى شوية', 429)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success || (!parsed.data.code && !parsed.data.inviteId)) return errors.badRequest('Write the code · اكتب الكود')
  try {
    return successResponse(await claimSignedIn(m.guardianId, parsed.data))
  } catch (e) {
    if (e instanceof AccountError) return errorResponse(e.code, e.message, 400)
    throw e
  }
}
