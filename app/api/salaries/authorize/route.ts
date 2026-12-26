import { ApprovalError, decisionGate } from '@/lib/approvals/engine'
import { NextResponse } from 'next/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { z } from 'zod'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { canSeeUser } from '@/lib/places/server'

// The approver is always the logged-in user; an approverId sent by the client is ignored.
const schema = z.object({
  salarySlipId: z.string().min(1),
  reason: z.string().trim().max(SHORT_MAX, SHORT_TOO_LONG).optional().nullable(),
})

async function POST_(request: Request) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized · ادخل على حسابك تاني' }, { status: 401 })
    // SECURITY: previously any logged-in user could mark a salary slip APPROVED + PAID.
    if (!checkPermission(session.user.role, 'salaries', 'approve')) {
      return NextResponse.json({ success: false, error: 'You do not have permission to authorize salaries · مالكش صلاحية تعتمد المرتبات' }, { status: 403 })
    }
    const approverId = session.user.id

    const body = await request.json()
    const parsed = schema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 })

    const slip = await prisma.salarySlip.findUnique({ where: { id: parsed.data.salarySlipId } })
    if (!slip || slip.isDeleted) return NextResponse.json({ success: false, error: 'Salary slip not found · القسيمة مش موجودة' }, { status: 404 })

    // a slip of the old screen has no issuer, only who made it
    const issuedBy = slip.issuedById ?? slip.generatedBy
    if (issuedBy === approverId) {
      return NextResponse.json({ success: false, error: 'Self-authorization is not allowed · ماينفعش تعتمد مرتبك بنفسك' }, { status: 400 })
    }
    // hunt 8/12: nobody approves (and so marks PAID) their OWN salary — the Super Admin's is still allowed (top of the company)
    if (slip.employeeId === approverId && session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Your own salary is approved by someone else · مرتبك بيوافق عليه حد تاني' }, { status: 403 })
    }
    // …and only for staff of the approver's places
    if (!(await canSeeUser(session.user, slip.employeeId))) {
      return NextResponse.json({ success: false, error: 'Forbidden · مالكش صلاحية هنا' }, { status: 403 })
    }

    // S2683: within his limit (or the one he stands in for)
    try { await decisionGate(session.user, { power: 'salaries:approve', kind: 'PAYROLL', amount: Number(slip.netSalary), entityType: 'SalarySlip', entityId: slip.id }) } catch (e) { if (e instanceof ApprovalError) return NextResponse.json({ success: false, error: e.message }, { status: e.status }); throw e }
    const issuer = await prisma.user.findUnique({ where: { id: issuedBy }, select: { role: true } })

    const authorization = await prisma.salaryAuthorization.create({
      data: {
        salarySlipId: slip.id,
        issuerId: issuedBy,
        approverId,
        issuerRole: issuer?.role ?? 'UNKNOWN',
        approverRole: session.user.role,
        status: 'APPROVED',
        reason: parsed.data.reason ?? null,
      },
    })

    // one decision only: a slip already approved / paid / cancelled is not paid again (a double tap made two authorizations
    // and moved the payment date); the authorization row above is undone when the claim fails
    const claimed = await prisma.salarySlip.updateMany({
      // S2693: slips the old screen saved as «paid» while nobody approved them can be approved now
      where: { id: slip.id, isDeleted: false, OR: [{ status: 'ISSUED', approvalStatus: { notIn: ['APPROVED'] } }, { status: 'PAID', approvalStatus: 'PENDING' }] },
      data: {
        approvalStatus: 'APPROVED',
        approvedById: approverId,
        approvedAsRole: session.user.role,
        approvalNote: parsed.data.reason ?? null,
        status: 'PAID',
        paymentDate: new Date(),
        paymentReference: `AUTH-${authorization.id.slice(0, 8).toUpperCase()}`,
      },
    })
    if (claimed.count !== 1) {
      await prisma.salaryAuthorization.delete({ where: { id: authorization.id } }).catch(() => undefined)
      return NextResponse.json({ success: false, error: 'This salary slip was already handled · القسيمة دي اتعملت قبل كده' }, { status: 409 })
    }

    return NextResponse.json({ success: true, data: authorization })
  } catch (error) {
    console.error('[SALARY_AUTHORIZE_POST]', error)
    return NextResponse.json({ success: false, error: 'Failed to authorize salary · المرتب مااتعتمدش، جرّب تاني' }, { status: 500 })
  }
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
