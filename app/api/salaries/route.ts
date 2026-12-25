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

const createSalarySchema = z.object({
  employeeId: z.string(),
  month: z.string().min(2),
  basicSalary: z.coerce.number().positive().max(1_000_000),
  allowances: z.coerce.number().nonnegative().max(1_000_000).default(0),
  deductions: z.coerce.number().nonnegative().max(1_000_000).default(0),
  notes: z.string().max(SHORT_MAX, SHORT_TOO_LONG).optional(),
})

function salaryPeriodFromMonth(month: string): { start: Date; end: Date } {
  const parsed = new Date(`${month} 1`)
  const start = Number.isNaN(parsed.getTime()) ? new Date() : new Date(parsed.getFullYear(), parsed.getMonth(), 1)
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0)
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
    if (!checkPermission(userRole, 'salaries', 'approve')) return errors.forbidden()

    const [teachers, accountants] = await prisma.$transaction([
      prisma.teacher.findMany({
        // S1118 (owner 18/12): a partner body's own teacher is never paid by TechNova → not offered for a salary slip
        where: { isActive: true, partnerId: null },
        select: {
          userId: true,
          firstName: true,
          lastName: true,
          designation: true,
          monthlySalary: true,
        },
      }),
      prisma.accountant.findMany({
        where: { isActive: true },
        select: {
          userId: true,
          firstName: true,
          lastName: true,
        },
      }),
    ])

    const seen = await visibleUserIds(session.user)
    const mine = <T extends { userId: string }>(rows: T[]) => (seen ? rows.filter((r) => seen.includes(r.userId)) : rows)
    const staff = [
      ...mine(teachers).map(t => ({
        id: t.userId,
        name: `${t.firstName} ${t.lastName}`,
        role: 'TEACHER' as Role,
        designation: t.designation,
        salary: t.monthlySalary ? Number(t.monthlySalary) : 0,
      })),
      ...mine(accountants).map(a => ({
        id: a.userId,
        name: `${a.firstName} ${a.lastName}`,
        role: 'ACCOUNTANT' as Role,
        designation: 'Account Manager',
        salary: 45000, // accountant default
      })),
    ]

    return successResponse(staff)
  }

  let where: any = {}

  // salaries:approve (SA/ADMIN by default) = manage all salaries; staff otherwise see their own.
  // FB24 (22/12): salaries:read (the accountant) sees the same slips as the «Salary slips» list (/api/accountant/salary-slips
  // uses the same rule) — its «Print / PDF» opens /dashboard/salaries?slip=<id>, which used to be empty for her.
  if (checkPermission(userRole, 'salaries', 'approve') || checkPermission(userRole, 'salaries', 'read')) {
    const seen = await visibleUserIds(session.user)
    where = seen ? { isDeleted: false, employeeId: { in: seen } } : { isDeleted: false }
  } else if (userRole === 'TEACHER' || userRole === 'ACCOUNTANT') {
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
  if (!checkPermission(userRole, 'salaries', 'approve')) {
    return errors.forbidden() // Only admin can issue salaries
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

  if (!employeeUser || (employeeUser.role !== 'TEACHER' && employeeUser.role !== 'ACCOUNTANT')) {
    return errors.notFound('Selected Staff Member')
  }
  if (!(await canSeeUser(session.user, employeeId))) return errors.forbidden()

  let employeeName = 'Employee'
  if (employeeUser.teacher) {
    employeeName = `${employeeUser.teacher.firstName} ${employeeUser.teacher.lastName}`
  } else if (employeeUser.accountant) {
    employeeName = `${employeeUser.accountant.firstName} ${employeeUser.accountant.lastName}`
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
  if (await slipForMonth(employeeId, `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}`))
    return errors.conflict('This person already has a salary slip for this month (maybe written another way) · الموظف ده ليه قسيمة في نفس الشهر (ممكن اسم الشهر مكتوب بشكل تاني)')

  const totalAdditions = basicSalary + allowances
  const totalDeductions = deductions
  const netSalary = totalAdditions - totalDeductions

  if (netSalary < 0) {
    return errors.badRequest('Net salary cannot be negative. Adjust basic salary, allowances, or deductions.')
  }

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
      status: 'PAID', // mark as PAID directly on generation by default
      notes: notes ?? null,
      generatedBy: session.user.id,
    },
  })

  return createdResponse(salarySlip, 'Salary slip generated successfully')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(oneAtATime('salary-slip', POST_))
