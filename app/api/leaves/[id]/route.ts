import { canSeeUser } from '@/lib/places/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit-logger'
import { errors, successResponse } from '@/lib/api-response'
import { z, ZodError, ZodIssueCode } from 'zod'
import type { Role } from '@prisma/client'
import { createTeacherLeaveAssessment } from '@/lib/penalties/assessments'

const reviewLeaveSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  remarks: z.string().max(SHORT_MAX, SHORT_TOO_LONG).optional(),
})


export async function GET(
  _request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const leave = await prisma.leaveRequest.findUnique({
    where: { id: params.id },
  })

  if (!leave) return errors.notFound('Leave request')

  const userRole = session.user.role as Role
  const isAdmin = checkPermission(userRole, 'leaves', 'approve')
  const isOwner = leave.applicantId === session.user.id

  if (!isAdmin && !isOwner) return errors.forbidden()
  if (!isOwner && !(await canSeeUser(session.user, leave.applicantId))) return errors.forbidden()

  return successResponse(leave)
}

export async function PUT(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const userRole = session.user.role as Role

  if (!checkPermission(userRole, 'leaves', 'approve')) {
    return errors.forbidden()
  }

  const userId = session.user.id
  const userName = session.user.name || 'Administration' // S859: never an e-mail
  const leaveId = params.id

  const leave = await prisma.leaveRequest.findUnique({
    where: { id: leaveId },
  })

  if (!leave) return errors.notFound('Leave request')
  // M0: decide only requests of the people in the person's places
  if (!(await canSeeUser(session.user, leave.applicantId))) return errors.forbidden()

  if (leave.status !== 'PENDING') {
    return errors.validation(new ZodError([
      { code: ZodIssueCode.custom, path: ['status'], message: 'This leave request has already been reviewed.' },
    ]))
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation(new ZodError([
      { code: ZodIssueCode.custom, path: [], message: 'Invalid JSON body' },
    ]))
  }

  const parsed = reviewLeaveSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const { status, remarks } = parsed.data
  const isApproved = status === 'APPROVED'
  // EMERGENCY/SICK leaves bypass penalty logic per admin configuration
  const isExemptLeaveType = leave.leaveType === 'EMERGENCY' || leave.leaveType === 'SICK'

  class AlreadyReviewed extends Error {}
  let decided
  try {
    decided = await prisma.$transaction(async (tx) => {
      const took = await tx.leaveRequest.updateMany({
        where: { id: leaveId, status: 'PENDING' },
        data: {
          status,
          remarks: remarks ?? null,
          reviewedBy: userId,
          reviewedName: userName,
        },
      })
      if (took.count !== 1) throw new AlreadyReviewed()
      const updated = await tx.leaveRequest.findUniqueOrThrow({ where: { id: leaveId } })

      // ─── Penalty Logic (only on APPROVED non-exempt leaves) ────────────────
      if (isApproved && !isExemptLeaveType) {
        const currentMonth = new Date().getMonth() + 1
        const currentYear = new Date().getFullYear()
        const monthStart = new Date(currentYear, currentMonth - 1, 1)
        const monthEnd = new Date(currentYear, currentMonth, 0, 23, 59, 59, 999)

        if (leave.applicantRole === 'TEACHER') {
          // Look up teacher penalty policy
          const teacher = await tx.teacher.findFirst({
            where: { userId: leave.applicantId },
          })

          if (teacher) {
            const teacherPolicy = await tx.teacherPenaltyPolicy.findFirst({
              where: {
                isActive: true,
                OR: [
                  { campusId: teacher.campusId ?? undefined },
                  { campusId: null },
                ],
              },
              orderBy: { createdAt: 'desc' },
            })

            if (teacherPolicy && teacherPolicy.allowedLeavesPerMonth > 0) {
              const approvedThisMonth = await tx.leaveRequest.count({
                where: {
                  applicantId: leave.applicantId,
                  applicantRole: 'TEACHER',
                  status: 'APPROVED',
                  leaveType: { notIn: ['EMERGENCY', 'SICK'] },
                  startDate: { gte: monthStart, lte: monthEnd },
                },
              })

              const totalAfterApproval = approvedThisMonth + 1

              if (totalAfterApproval > teacherPolicy.allowedLeavesPerMonth) {
                const penaltyAmount = Number(teacherPolicy.leavePenaltyAmount)
                if (penaltyAmount > 0) {
                  await createTeacherLeaveAssessment(tx, {
                    leaveId,
                    teacherId: teacher.id,
                    teacherPolicyId: teacherPolicy.id,
                    amount: penaltyAmount,
                    leaveCount: totalAfterApproval,
                    allowedLeaves: teacherPolicy.allowedLeavesPerMonth,
                    startDate: leave.startDate,
                  })
                  // Keep the teacher informed; finance posts the pending assessment
                  // to a salary slip after review.
                  await tx.notification.create({
                    data: {
                      userId: leave.applicantId,
                      title: '⚠️ Leave Penalty — Salary Deduction Notice',
                      message: `A pending salary deduction of EGP ${penaltyAmount.toLocaleString()} was recorded. You have used ${totalAfterApproval} leave(s), exceeding the allowed limit of ${teacherPolicy.allowedLeavesPerMonth}/month. HR must review it before posting.`,
                      titleAr: '⚠️ خصم من المرتب بسبب الإجازات',
                      messageAr: `اتسجل خصم ${penaltyAmount.toLocaleString()} ج.م من المرتب: خدت ${totalAfterApproval} إجازة، والمسموح ${teacherPolicy.allowedLeavesPerMonth} في الشهر.`,
                      type: 'INFO',
                      relatedId: leaveId,
                      isRead: false,
                    },
                  })
                }
              }
            }
          }
        }
      }
      // ─── End Penalty Logic ─────────────────────────────────────────────────

      // Standard approval/rejection notification
      const leaveTypeFriendly = leave.leaveType.charAt(0) + leave.leaveType.slice(1).toLowerCase()
      const startFormatted = new Date(leave.startDate).toLocaleDateString('en-GB', {
        year: 'numeric', month: 'long', day: 'numeric',
      })
      const endFormatted = new Date(leave.endDate).toLocaleDateString('en-GB', {
        year: 'numeric', month: 'long', day: 'numeric',
      })

      const notifTitle = isApproved ? `✅ Leave Request Approved` : `❌ Leave Request Rejected`
      const notifMessage = isApproved
        ? `Your ${leaveTypeFriendly} Leave request from ${startFormatted} to ${endFormatted} has been approved by ${userName}.${remarks ? ` Remarks: "${remarks}"` : ''}`
        : `Your ${leaveTypeFriendly} Leave request from ${startFormatted} to ${endFormatted} has been rejected by ${userName}.${remarks ? ` Reason: "${remarks}"` : ' Please reapply with updated details if necessary.'}`

      await tx.notification.create({
        data: {
          userId: leave.applicantId,
          title: notifTitle,
          message: notifMessage,
          titleAr: isApproved ? '✅ طلب الإجازة اتوافق عليه' : '❌ طلب الإجازة اترفض',
          messageAr: isApproved
            ? `طلب إجازتك من ${startFormatted} لـ ${endFormatted} اتوافق عليه من ${userName}.${remarks ? ` ملاحظات: "${remarks}"` : ''}`
            : `طلب إجازتك من ${startFormatted} لـ ${endFormatted} اترفض من ${userName}.${remarks ? ` السبب: "${remarks}"` : ''}`,
          type: isApproved ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
          relatedId: leaveId,
          isRead: false,
        },
      })

      await logAudit({
        prismaClient: tx,
        userId,
        action: isApproved ? 'APPROVE' : 'REJECT',
        entityType: 'LeaveRequest',
        entityId: leaveId,
        changes: {
          status,
          reviewedBy: userId,
          reviewedName: userName,
          remarks: remarks ?? null,
        },
        request,
      })

      return [updated]
    })
  } catch (e) {
    if (e instanceof AlreadyReviewed) return errors.conflict('This leave request has already been reviewed.')
    throw e
  }
  const [updatedLeave] = decided

  return successResponse(updatedLeave, {
    message: `Leave request ${status.toLowerCase()} and applicant notified.`,
  })
}

export async function DELETE(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const userRole = session.user.role as Role
  const userId = session.user.id
  const leaveId = params.id

  const leave = await prisma.leaveRequest.findUnique({
    where: { id: leaveId },
  })

  if (!leave) return errors.notFound('Leave request')

  if (checkPermission(userRole, 'leaves', 'approve')) {
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.delete({ where: { id: leaveId } })
      await tx.notification.create({
        data: {
          userId: leave.applicantId,
          title: 'Leave Request Removed by Administration',
          message: `Your ${leave.leaveType.toLowerCase()} leave request from ${new Date(leave.startDate).toLocaleDateString('en-GB')} to ${new Date(leave.endDate).toLocaleDateString('en-GB')} was administratively removed. Please contact HR for clarification.`,
          titleAr: 'الإدارة شالت طلب الإجازة',
          messageAr: `طلب إجازتك من ${new Date(leave.startDate).toLocaleDateString('en-GB')} لـ ${new Date(leave.endDate).toLocaleDateString('en-GB')} اتشال من الإدارة. كلّم الإدارة لو محتاج تفاصيل.`,
          type: 'INFO',
          relatedId: leaveId,
        },
      })
      await logAudit({
        prismaClient: tx,
        userId,
        action: 'DELETE',
        entityType: 'LeaveRequest',
        entityId: leaveId,
        changes: {
          reason: leave.reason,
          status: leave.status,
          deletedByRole: userRole,
        },
        request,
      })
    })
  } else if (leave.applicantId === userId) {
    if (leave.status !== 'PENDING') {
      return errors.forbidden()
    }
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.delete({ where: { id: leaveId } })
      await logAudit({
        prismaClient: tx,
        userId,
        action: 'DELETE',
        entityType: 'LeaveRequest',
        entityId: leaveId,
        changes: {
          reason: leave.reason,
          status: leave.status,
          deletedByRole: leave.applicantRole,
        },
        request,
      })
    })
  } else {
    return errors.forbidden()
  }

  return successResponse({ id: leaveId }, { message: 'Leave request deleted successfully.' })
}
