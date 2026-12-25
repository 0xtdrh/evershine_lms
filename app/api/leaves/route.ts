import { visibleUserIds } from '@/lib/places/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit-logger'
import { errors, createdResponse, paginatedResponse } from '@/lib/api-response'
import { z, ZodError, ZodIssueCode } from 'zod'
import type { Role, Prisma } from '@prisma/client'
import { dispatchToRoleUsers } from '@/lib/notifications/dispatch'

const createLeaveSchema = z.object({
  leaveType: z.enum(['CASUAL', 'SICK', 'MATERNITY', 'EMERGENCY', 'OTHER']),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().min(5).max(SHORT_MAX, SHORT_TOO_LONG),
})

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  // optional: only one status (the Accounting Hub counts the PENDING ones)
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
})

// Who can apply (leaves:create) and who reviews / sees all (leaves:approve) comes
// from the RBAC matrix, so it can be changed on the Permissions page.

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const { searchParams } = new URL(request.url)
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)
  const { page, limit, status } = parsed.data

  const userRole = session.user.role as Role
  const userId = session.user.id

  let where: Prisma.LeaveRequestWhereInput = {}

  if (checkPermission(userRole, 'leaves', 'approve')) {
    // Approvers see the requests of the people in their places (M0), including student submissions.
    const visible = await visibleUserIds(session.user)
    where = visible ? { applicantId: { in: visible } } : {}
  } else if (checkPermission(userRole, 'leaves', 'create')) {
    // Staff only see their own requests
    where = { applicantId: userId }
  } else {
    return errors.forbidden()
  }
  if (status) where = { ...where, status }

  const [total, requests] = await prisma.$transaction([
    prisma.leaveRequest.count({ where }),
    prisma.leaveRequest.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return paginatedResponse(requests, { page, limit, total })
}

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const userRole = session.user.role as Role

  // ADMIN/SUPER_ADMIN cannot apply for leave — they only review
  if (!checkPermission(userRole, 'leaves', 'create')) {
    return errors.forbidden()
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation(new ZodError([{ code: ZodIssueCode.custom, path: [], message: 'Invalid JSON body' }]))
  }

  const parsed = createLeaveSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const { leaveType, startDate, endDate, reason } = parsed.data

  // Validate date range
  const start = new Date(startDate)
  const end = new Date(endDate)
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return errors.validation(new ZodError([{ code: ZodIssueCode.custom, path: ['startDate'], message: 'Invalid date format' }]))
  }
  if (end < start) {
    return errors.validation(new ZodError([{ code: ZodIssueCode.custom, path: ['endDate'], message: 'End date must be after start date' }]))
  }
  const DAY_MS = 86_400_000
  if (start.getTime() < Date.now() - 62 * DAY_MS || end.getTime() > Date.now() + 366 * DAY_MS || end.getTime() - start.getTime() > 120 * DAY_MS) {
    return errors.badRequest('A leave is up to 120 days, from two months back to a year ahead · الإجازة لحد 120 يوم، من شهرين فاتوا لحد سنة قدام')
  }

  // night hunt 7/12: the same days asked twice (a double click) made two requests to approve
  const overlap = await prisma.leaveRequest.findFirst({ where: { applicantId: session.user.id, onBehalfOfStudentId: null, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } }, select: { id: true } })
  if (overlap) return errors.conflict('You already have a leave request on these days · عندك طلب إجازة في الأيام دي بالفعل')

  const leave = await prisma.$transaction(async (tx) => {
    const newLeave = await tx.leaveRequest.create({
      data: {
        applicantId: session.user.id,
        applicantName: session.user.name ?? session.user.email ?? 'Unknown User',
        applicantRole: userRole,
        leaveType,
        startDate: start,
        endDate: end,
        reason,
        status: 'PENDING',
      },
    })

    await logAudit({
      prismaClient: tx,
      userId: session.user.id,
      action: 'CREATE',
      entityType: 'LeaveRequest',
      entityId: newLeave.id,
      changes: {
        leaveType,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        reason,
        status: 'PENDING',
        applicantRole: userRole,
      },
      request,
    })

    return newLeave
  })

  // Fire-and-forget: admin broadcast must never block the leave creation response.
  // dispatchToRoleUsers scopes ADMIN notifications to the applicant's campus;
  // SUPER_ADMIN users receive all alerts regardless of campus.
  const applicantName = session.user.name ?? session.user.email ?? 'A user'
  const startFmt = start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const endFmt = end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  void dispatchToRoleUsers({
    roles: ['SUPER_ADMIN', 'ADMIN'],
    campusId: (session.user as { campusId?: string | null }).campusId ?? null,
    title: '📋 New Leave Request',
    message: `${applicantName} (${userRole}) submitted a ${leaveType.toLowerCase()} leave request from ${startFmt} to ${endFmt}: "${reason.slice(0, 100)}${reason.length > 100 ? '…' : ''}"`,
    titleAr: '📋 طلب إجازة جديد',
    messageAr: `${applicantName} طلب إجازة من ${startFmt} لـ ${endFmt}: "${reason.slice(0, 100)}${reason.length > 100 ? '…' : ''}"`,
    type: 'LEAVE_SUBMITTED',
    relatedId: leave.id,
  }).catch((err) => console.error('[leaves.POST] admin notification failed:', err))

  return createdResponse(leave, 'Leave application submitted successfully. Awaiting admin review.')
}
