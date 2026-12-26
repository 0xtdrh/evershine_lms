/** PATCH { status: ATTENDED | MISSED } — who takes the attendance of the host group that day · { status: CANCELLED } — the desk */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/academic/api-helpers'
import { groupAttendanceAccess } from '@/lib/attendance/access'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { cancelMakeup, markMakeup } from '@/lib/makeup/engine'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = z.object({ status: z.enum(['ATTENDED', 'MISSED', 'CANCELLED']) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const id = (await params).id
  const b = await prisma.makeupBooking.findUnique({ where: { id }, select: { studentId: true, toGroupId: true, date: true } })
  if (!b) return errors.notFound('Makeup')
  const g = v.data.status === 'CANCELLED' ? await gate('update', { studentId: b.studentId }, 'makeup_sessions') : await gate('read', undefined, 'makeup_sessions')
  if (g.error) return g.error
  if (v.data.status !== 'CANCELLED') {
    const no = await groupAttendanceAccess(session.user as never, b.toGroupId, b.date)
    if (no) return no
  }
  try {
    if (v.data.status === 'CANCELLED') await cancelMakeup(id, { family: false })
    else await markMakeup(id, v.data.status, g.user.id)
    return successResponse({ ok: true })
  } catch (e) { return failure(e) }
}
