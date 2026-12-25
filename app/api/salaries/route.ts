import { oneAtATime } from '@/lib/db/one-at-a-time'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, createdResponse, successResponse, paginatedResponse } from '@/lib/api-response'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { slipForMonth } from '@/lib/salaries/from-statement'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { canSeeUser, visibleUserIds } from '@/lib/places/server'
import { payablePeople, payeeProblem } from '@/lib/salaries/people'
import { teacherSeesOwnSlips } from '@/lib/salaries/settings'
import { isStaffRole } from '@/lib/staff/rules'

const createSalarySchema = z.object({
  employeeId: z.string(),
  month: z.string().min(2),
  basicSalary: z.coerce.number().nonnegative().max(1_000_000), // 0 = paid per session / %, like the other salary screen
  allowances: z.coerce.number().nonnegative().max(1_000_000).default(0),
  deductions: z.coerce.number().nonnegative().max(1_000_000).default(0),
  notes: z.string().max(SHORT_MAX, SHORT_TOO_LONG).optional(),
})

function salaryPeriodFromMonth(month: string): { start: Date; end: Date } {
  const parsed = new Date(`${month} 1`)
  const at = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const start = new Date(Date.UTC(at.getFullYear(), at.getMonth(), 1)) // UTC like the other salary screen: in Cairo it was saved as the last day of the month before
  const end = new Date(Date.UTC(at.getFullYear(), at.getMonth() + 1, 0, 23, 59, 59))
  return { start, end }
}

const queryParamSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  getStaff: z.string().optional(),
})

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const { searchParams } = new URL(request.url)
  const parsed = queryParamSchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)
  const { page, limit, getStaff } = parsed.data

  const userRole = session.user.role as Role

  // Admin utility: load list of active staff to generate a salary slip
  if (getStaff === 'true') {
    // the people who write slips pick from the same list (S2676)
    if (!checkPermission(userRole, 'salaries', 'approve') && !checkPermission(userRole, 'salaries', 'create')) return errors.forbidden()
    return successResponse(await payablePeople(session.user))
  }

  let where: any = {}

  // salaries:approve (SA/ADMIN by default) = manage all salaries; staff otherwise see their own.
  // FB24 (22/12): salaries:read (the accountant) sees the same slips as the «Salary slips» list (/api/accountant/salary-slips
  // uses the same rule) — its «Print / PDF» opens /dashboard/salaries?slip=<id>, which used to be empty for her.
  if (checkPermission(userRole, 'salaries', 'approve') || checkPermission(userRole, 'salaries', 'read')) {
    const seen = await visibleUserIds(session.user)
    where = seen ? { isDeleted: false, employeeId: { in: seen } } : { isDeleted: false }
  } else if (isStaffRole(userRole)) {
    if (userRole === 'TEACHER' && !(await teacherSeesOwnSlips())) return errors.forbidden('Salary slips are not shown to instructors (Salary slips → settings)')
    where = { employeeId: session.user.id, isDeleted: false }
  } else {
    return errors.forbidden() // Students/Parents cannot access salaries
  }

  const [total, slips] = await prisma.$transaction([
    prisma.salarySlip.count({ where }),
    prisma.salarySlip.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return paginatedResponse(slips, { page, limit, total })
}

async function POST_(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const userRole = session.user.role as Role
  // the slip only WAITS now (S2693), so writing it = «create», the same as the Salary slips screen; approving stays «approve»
  if (!checkPermission(userRole, 'salaries', 'create')) {
    return errors.forbidden()
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as any)
  }

  const parsed = createSalarySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const { employeeId, month, basicSalary, allowances, deductions, notes } = parsed.data

  // Fetch the employee user
  const employeeUser = await prisma.user.findUnique({
    where: { id: employeeId },
    include: { teacher: true, accountant: true },
  })

  if (!employeeUser) return errors.notFound('Selected Staff Member')
  const problem = payeeProblem(employeeUser)
  if (problem) return errors.badRequest(problem)
  if (!(await canSeeUser(session.user, employeeId))) return errors.forbidden()

  let employeeName = 'Employee'
  if (employeeUser.teacher) {
    employeeName = `${employeeUser.teacher.firstName} ${employeeUser.teacher.lastName}`
  } else if (employeeUser.accountant) {
    employeeName = `${employeeUser.accountant.firstName} ${employeeUser.accountant.lastName}`
  } else {
    employeeName = (await (await import('@/lib/contacts/contact-log')).staffNames([employeeId])).get(employeeId) ?? 'Employee'
  }

  const existingSlip = await prisma.salarySlip.findFirst({
    where: {
      employeeId,
      month,
      isDeleted: false,
    },
  })

  if (existingSlip) {
    return errors.conflict(`A salary slip already exists for this employee for ${month}`)
  }
  // S2554: the same month written another way is the same month
  const from = salaryPeriodFromMonth(month).start
  if (await slipForMonth(employeeId, from.toISOString().slice(0, 7)))
    return errors.conflict('This person already has a salary slip for this month (maybe written another way) · الموظف ده ليه قسيمة في نفس الشهر (ممكن اسم الشهر مكتوب بشكل تاني)')

  const totalAdditions = basicSalary + allowances
  const totalDeductions = deductions
  const netSalary = totalAdditions - totalDeductions

  if (netSalary < 0) {
    return errors.badRequest('Net salary cannot be negative. Adjust basic salary, allowances, or deductions.')
  }

  if (totalAdditions <= 0) return errors.badRequest('The slip is empty: add a basic salary or allowances · القسيمة فاضية: اكتب أساسي أو إضافات')

  const { start, end } = salaryPeriodFromMonth(month)

  const salarySlip = await prisma.salarySlip.create({
    data: {
      employeeId,
      employeeName,
      employeeRole: employeeUser.role as Role,
      month,
      employeeNumber: employeeUser.teacher?.employeeId ?? employeeUser.accountant?.employeeId ?? null,
      designation: employeeUser.teacher?.designation ?? (employeeUser.accountant ? 'Account Manager' : null),
      department: null,
      salaryPeriodStart: start,
      salaryPeriodEnd: end,
      basicSalary,
      overtimeAmount: allowances,
      lunchDues: deductions,
      totalAdditions,
      totalDeductions,
      netSalary,
      // S2693: it was saved as PAID with nobody's approval, and the approval then refused it («already handled») — so it
      // counted as a cost and never left a cash box. Now like the other salary screen: a second person approves and pays.
      status: 'ISSUED',
      approvalStatus: 'PENDING',
      issuedById: session.user.id,
      issuedAsRole: userRole,
      notes: notes ?? null,
      generatedBy: session.user.id,
    },
  })

  return createdResponse(salarySlip, 'Salary slip generated successfully')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(oneAtATime('salary-slip', POST_))
