/** What the person who decides a leave needs to see: days, balance, who else of the same job is away, the stand-in. */
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeUser } from '@/lib/places/server'
import { leaveFacts } from '@/lib/leaves/balance'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role, 'leaves', 'approve')) return errors.forbidden()
  const { id } = await params
  const l = await prisma.leaveRequest.findUnique({ where: { id }, select: { applicantId: true } })
  if (!l || !(await canSeeUser(s.user, l.applicantId))) return errors.notFound('Leave request')
  return successResponse(await leaveFacts(id))
}
