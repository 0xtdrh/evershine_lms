/** S2765: GET ?paper= the signature + stamp of one paper (signed-in people; a family only for the papers a family opens). */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { footOf, PrintError } from '@/lib/prints/engine'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await footOf({ id: session.user.id as string, role: session.user.role as string }, req.nextUrl.searchParams.get('paper') ?? '')) }
  catch (e) { return e instanceof PrintError ? Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status }) : errors.internal() }
}
