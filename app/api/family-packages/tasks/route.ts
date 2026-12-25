/** What the packages promise, as tasks: an instructor sees his groups, the front desk its own, managers their places. */
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { markPackageTask, packageTasks } from '@/lib/family-packages/engine'

/** instructors have no «family packages» permission (prices): their own tasks need the attendance one */
async function who() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  return session.user.role === 'TEACHER' ? gate('read', undefined, 'makeup_sessions') : gate('read')
}

export async function GET(req: NextRequest) {
  const g = await who()
  if (g.error) return g.error
  try { return successResponse(await packageTasks(g.user, req.nextUrl.searchParams.get('done') !== '1')) } catch (e) { return failure(e) }
}

export async function PATCH(req: NextRequest) {
  const g = await who()
  if (g.error) return g.error
  const v = z.object({ id: z.string().min(1).max(40), done: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { await markPackageTask(g.user, v.data.id, v.data.done); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
