/** PUT { guardianId, on, reason } — S2663 «must not collect»: a manager of the child's place; covers the brothers and sisters. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { canSeeStudent } from '@/lib/places/server'
import { setPickupBlock } from '@/lib/pickup/blocked'

const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
const body = z.object({ guardianId: z.string().min(1).max(40), on: z.boolean(), reason: z.string().trim().min(3, 'Write the reason · اكتب السبب').max(300) })

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  if (!MANAGERS.includes(session.user.role)) return errors.forbidden('Only the manager sets this · المدير بس اللي يحدد ده')
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden()
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await setPickupBlock(session.user.id, { studentId: id, ...p.data } as Parameters<typeof setPickupBlock>[1])
  return r ? successResponse(r) : errors.notFound('Parent')
}
