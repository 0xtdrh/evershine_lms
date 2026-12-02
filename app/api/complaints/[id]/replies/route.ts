/** S142: quick replies for one request — the message templates filled with its names (staff who handle requests). */
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { quickReplies } from '@/lib/support/engine'
import { isPortal, staffScope, staffSees } from '@/lib/complaints/access'
import { fail, signedIn } from '@/lib/support/http'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await signedIn()
  if (error) return error
  if (isPortal(user!.role)) return errors.forbidden()
  const id = (await params).id
  const scope = await staffScope(user!)
  const c = await prisma.complaint.findUnique({ where: { id }, select: { campusId: true } })
  if (!c) return errors.notFound('Request')
  if (!scope.canHandle || !staffSees(scope, c)) return errors.forbidden()
  try { return successResponse(await quickReplies(id, user!)) } catch (e) { return fail(e) }
}
