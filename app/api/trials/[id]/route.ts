/**
 * S1287: PATCH { action: 'fill', fit, enjoy, strength, staffNote? } — the instructor's 3 answers (the assigned instructor, or the team)
 *        PATCH { action: 'status', status: NO_SHOW | CANCELLED | BOOKED } — the desk (trial_lessons:update)
 *        PATCH { action: 'teacher', teacherUserId } — S1341: the desk chooses the instructor (trial_lessons:update)
 */
import { NextRequest } from 'next/server'
import { successResponse, errors } from '@/lib/api-response'
import { fillTrial, setStatus, setTeacher } from '@/lib/trials/engine'
import { fail, who } from '@/lib/trials/http'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  if (body?.action === 'fill') {
    const { error, user } = await who('read')
    if (error) return error
    try { return successResponse(await fillTrial(user!, id, body)) } catch (e) { return fail(e) }
  }
  if (body?.action === 'status' && ['NO_SHOW', 'CANCELLED', 'BOOKED'].includes(body.status)) {
    const { error, user } = await who('update')
    if (error) return error
    try { return successResponse(await setStatus(user!, id, body.status)) } catch (e) { return fail(e) }
  }
  if (body?.action === 'teacher' && typeof body.teacherUserId === 'string' && body.teacherUserId) {
    const { error, user } = await who('update')
    if (error) return error
    try { return successResponse(await setTeacher(user!, id, body.teacherUserId)) } catch (e) { return fail(e) }
  }
  return errors.badRequest('Unknown action · طلب مش معروف')
}
