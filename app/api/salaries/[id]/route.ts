import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { canSeeUser } from '@/lib/places/server'

// hunt 8/12: this used to mark ANY slip PAID with no second person and no place check (no screen used it).
// Approving and paying goes through /api/salaries/authorize (two people, your places, never your own salary).
async function PUT_() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  return errors.conflict('Approve and pay a salary slip from «Salary slips» (a second person approves) · الموافقة والدفع من شاشة قسايم المرتبات')
}

async function DELETE_(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const userRole = session.user.role as Role
  if (!checkPermission(userRole, 'salaries', 'approve')) {
    return errors.forbidden() // Only admin can delete salary slips
  }

  const slipId = params.id
  const slip = await prisma.salarySlip.findUnique({
    where: { id: slipId },
  })

  if (!slip || slip.isDeleted) return errors.notFound('Salary Slip')
  if (!(await canSeeUser(session.user, slip.employeeId))) return errors.forbidden()
  if (slip.status === 'PAID' || slip.approvalStatus === 'APPROVED') return errors.conflict('A paid salary slip stays on record · القسيمة اللي اتدفعت مابتتمسحش')

  await prisma.salarySlip.update({
    where: { id: slipId },
    data: { isDeleted: true },
  })

  return successResponse({ id: slipId }, { message: 'Salary slip archived successfully' })
}

// a03: a write into a closed month answers 409 with the reason
export const PUT = withMonthLock(PUT_)
export const DELETE = withMonthLock(DELETE_)
