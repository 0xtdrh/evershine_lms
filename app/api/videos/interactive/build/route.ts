/**
 * Item 7 «build it on the kit» photos.
 * POST  { groupId, blockId, itemId, dataUrl } — the student sends the photo (small JPEG / PNG / WebP, made smaller in the browser)
 * GET   ?status=PENDING|ALL — photos to check for the groups this person manages (instructor / managers of the place)
 * PATCH { id, approve, note? } — approve (the points count) or ask for a new photo
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { buildQueue, reviewBuildPhoto, sendBuildPhoto } from '@/lib/videos/build-engine'

export const dynamic = 'force-dynamic'
const STATUS: Record<string, number> = { NOT_FOUND: 404, FORBIDDEN: 403, VALIDATION_ERROR: 400, CONFLICT: 409, MODULE_OFF: 403 }
const answer = (r: { ok: boolean; code?: string; message?: string; value?: unknown }) => (r.ok ? successResponse(r.value) : errorResponse(r.code ?? 'ERROR', r.message ?? 'Error', STATUS[r.code ?? ''] ?? 400))

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const p = z.object({ groupId: z.string().max(40), blockId: z.string().max(40), itemId: z.string().max(40), dataUrl: z.string().max(900_000) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return answer(await sendBuildPhoto({ id: session.user.id, role: session.user.role as string }, p.data as never))
}

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role as string
  if (['STUDENT', 'PARENT', 'GUARDIAN', 'ACCOUNTANT', 'MARKETING'].includes(role)) return errors.forbidden()
  const status = request.nextUrl.searchParams.get('status') === 'ALL' ? 'ALL' : 'PENDING'
  return successResponse(await buildQueue({ id: session.user.id, role, campusId: (session.user as { campusId?: string | null }).campusId ?? null }, status))
}

export async function PATCH(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const p = z.object({ id: z.string().max(40), approve: z.boolean(), note: z.string().max(300).nullable().optional() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return answer(await reviewBuildPhoto({ id: session.user.id, role: session.user.role as string, campusId: (session.user as { campusId?: string | null }).campusId ?? null }, p.data.id!, !!p.data.approve, p.data.note ?? null))
}
