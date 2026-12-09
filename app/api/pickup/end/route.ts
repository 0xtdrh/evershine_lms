/** POST /api/pickup/end { groupId } — S638 «session over»: pickup rows for the children present today + the families told. attendance:create, own groups / places. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeGroup } from '@/lib/places/server'
import { endSession } from '@/lib/pickup/engine'
import { pickupError, pickupStaff } from '@/lib/pickup/http'

export async function POST(request: NextRequest) {
  const s = await pickupStaff('create')
  if ('error' in s) return s.error
  const p = z.object({ groupId: z.string().min(5).max(40) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  if (!(await canSeeGroup(s.user, p.data.groupId))) return errors.forbidden()
  try { return successResponse(await endSession(s.user.id, p.data.groupId)) } catch (e) { return pickupError(e) }
}
