/** Batch B (owner 5/12): GET — the family receipt of one family payment (staff fees:read in their places, or that family). */
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import { guardianOfUser } from '@/lib/accounts/engine'
import { familyReceipt } from '@/lib/family-invoice/engine'

export async function GET(_req: Request, { params }: { params: Promise<{ ref: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { ref } = await params
  if (!/^FAM-[0-9A-Z-]{6,40}$/.test(ref)) return errors.notFound('Receipt')
  const r = await familyReceipt(ref)
  if (!r) return errors.notFound('Receipt')
  const role = session.user.role as string
  if (['PARENT', 'GUARDIAN'].includes(role)) {
    const g = await guardianOfUser(session.user.id as string)
    if (!g || !r.guardianIds.includes(g.id)) return errors.forbidden()
  } else {
    if (!checkPermission(role as never, 'fees', 'read')) return errors.forbidden()
    for (const s of r.studentIds) if (!(await canSeeStudent(session.user, s))) return errors.forbidden()
  }
  const { guardianIds: _g, studentIds: _s, ...out } = r
  return successResponse(out)
}
