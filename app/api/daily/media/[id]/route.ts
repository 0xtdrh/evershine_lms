/** S1917: take a picture / a voice out of the games library (nova_daily:create). Refused while a game uses it. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'create')) return errors.forbidden()
  const { id } = await params
  if (!(await prisma.dailyMedia.count({ where: { id } }))) return errors.notFound('File')
  const games = await prisma.dailyGame.findMany({ select: { titleAr: true, imageId: true, voiceId: true, data: true } })
  const used = games.find((g) => g.imageId === id || g.voiceId === id || JSON.stringify(g.data).includes(`img:${id}`))
  if (used) return errorResponse('IN_USE', `A game uses it · لعبة بتستخدمها: ${used.titleAr}`, 409)
  await prisma.dailyMedia.delete({ where: { id } })
  return successResponse({ ok: true })
}
