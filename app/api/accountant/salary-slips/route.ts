import { oneAtATime } from '@/lib/db/one-at-a-time'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
/**
 * GET  /api/accountant/salary-slips
 *   ?employeeId&month&status&page&limit
 *   — Lists salary slips with filtering and pagination.
 *
 * POST /api/accountant/salary-slips
 *   — Creates a new salary slip for any employee (Teacher, Accountant, Admin, etc.).
 *     Validates net salary calculations.
 */

import { canSeeUser, visibleUserIds } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { payeeProblem } from '@/lib/salaries/people'
import { isStaffRole } from '@/lib/staff/rules'
import { teacherSeesOwnSlips } from '@/lib/salaries/settings'
import { errors, successResponse, paginatedResponse, createdResponse } from '@/lib/api-response'
import { dispatchNotification } from '@/lib/notifications/dispatch'
import { slipForMonth } from '@/lib/salaries/from-statement'
import { cairoToday } from '@/lib/dates/cairo'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { qInt } from '@/lib/http/query'

const customFieldSchema = z.object({
  label: z.string().min(1, 'Label required'),
  // hunt 8/12: a line is a positive amount — its kind (addition / deduction) says the sign; no hidden negatives
  value: z.coerce.number().finite().min(0, 'An amount cannot be negative · المبلغ مينفعش يكون بالسالب').max(1_000_000),
  isDeduction: z.boolean().default(false),
})

const createSalarySlipSchema = z.object({
  employeeId: z.string().min(1, 'Employee User ID is required'),
  // a label + the "one slip per month" key; Arabic is fine (the screen suggests «يونيو 2026») — the year must be there
  month: z.string().trim().min(4).max(50).regex(/\d{4}/, 'Write the month with its year, e.g. "October 2026" / «أكتوبر 2026»'),
  salaryPeriodStart: z.string().datetime(),
  salaryPeriodEnd: z.string().datetime(),
  // 0 allowed: instructors paid per session / % have no fixed salary — their pay comes from the group lines (2026-10-24)
  basicSalary: z.coerce.number().min(0, 'Basic salary cannot be negative').max(1_000_000),
  overtimeAmount: z.coerce.number().min(0).max(1_000_000).default(0),
  lunchDues: z.coerce.number().min(0).max(1_000_000).default(0),
  bankName: z.string().trim().nullable().optional(),
  accountNumber: z.string().trim().nullable().optional(),
  paymentSource: z.enum(['Cash', 'Bank Transfer', 'Cheque']).default('Cash'),
  customFields: z.array(customFieldSchema).optional().nullable(),
  notes: z.string().max(SHORT_MAX, SHORT_TOO_LONG).trim().optional(),
})

export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return errors.unauthorized()

    // Anyone with salaries:read sees all slips; a teacher without it sees only their own.
    // S2677: every other staff member sees only their own; ?mine=1 = my own, for the people who see all
    if (!isStaffRole(session.user.role)) return errors.forbidden('Access denied.')
    const isFinance = checkPermission(session.user.role, 'salaries', 'read')
    const own = !isFinance || new URL(req.url).searchParams.get('mine') === '1'
    const isTeacher = own && session.user.role === 'TEACHER'
    if (!isFinance && !own) {
      return errors.forbidden('Access denied.')
    }
    if (isTeacher && !(await teacherSeesOwnSlips())) return errors.forbidden('Salary slips are not shown to instructors (Salary slips → settings)')

    const { searchParams } = new URL(req.url)
    const month = searchParams.get('month')
    const status = searchParams.get('status')
    const page = qInt(searchParams.get('page'), 1)
    const limit = qInt(searchParams.get('limit'), 20, 1, 100)

    // SECURITY: teachers can only see their own slips — ignore any employeeId param
    const employeeId = own
      ? session.user.id
      : (searchParams.get('employeeId') ?? undefined)

    const skip = (page - 1) * limit

    // M0: slips of the people in the person's places
    const visible = own ? null : await visibleUserIds(session.user)
    const where = {
      isDeleted: false,
      ...(employeeId ? { employeeId } : {}),
      ...(visible ? { employeeId: employeeId ? (visible.includes(employeeId) ? employeeId : '__none__') : { in: visible } } : {}),
      ...(month ? { month } : {}),
      ...(status ? { status } : {}),
    }

    const [slips, total] = await Promise.all([
      prisma.salarySlip.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.salarySlip.count({ where }),
    ])

    // owner 5/12: which cash box / bank each paid slip left from (its money movement)
    const mv = slips.length ? await prisma.moneyMovement.findMany({ where: { salarySlipId: { in: slips.map((x) => x.id) } }, select: { salarySlipId: true, account: { select: { name: true } } } }) : []
    const acc = new Map(mv.map((m) => [m.salarySlipId, m.account?.name ?? null]))
    return paginatedResponse(slips.map((x) => ({ ...x, paidFrom: acc.get(x.id) ?? null })), { page, limit, total })
  } catch (err) {
    console.error('[SALARY_SLIPS_GET]', err)
    return errors.internal()
  }
}

async function POST_(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return errors.unauthorized()
    if (!checkPermission(session.user.role, 'salaries', 'create')) {
      return errors.forbidden('Only accountants and administrators can generate salary slips')
    }

    const body = await req.json()
    const parsed = createSalarySlipSchema.safeParse(body)
    if (!parsed.success) return errors.validation(parsed.error)

    const data = parsed.data
    // M0: slips only for people in the person's places
    if (!(await canSeeUser(session.user, data.employeeId))) return errors.forbidden()

    // 1. Fetch employee profile and basic details
    const employee = await prisma.user.findUnique({
      where: { id: data.employeeId },
      include: {
        teacher: true,
        accountant: true,
        admin: true,
      },
    })

    if (!employee) {
      return errors.notFound('Employee User')
    }

    const problem = payeeProblem(employee)
    if (problem) return errors.badRequest(problem)

    let employeeName = ''
    let employeeRole = employee.role
    let employeeNumber: string | null = null
    let designation: string | null = null
    let department: string | null = null

    if (employee.teacher) {
      employeeName = `${employee.teacher.firstName} ${employee.teacher.lastName}`
      employeeNumber = employee.teacher.employeeId
      designation = employee.teacher.designation
    } else if (employee.accountant) {
      employeeName = `${employee.accountant.firstName} ${employee.accountant.lastName}`
      employeeNumber = employee.accountant.employeeId
      designation = 'Accountant'
    } else if (employee.admin) {
      employeeName = `${employee.admin.firstName} ${employee.admin.lastName}`
      employeeNumber = null
      designation = 'Administrator'
      department = employee.admin.department ?? null
    } else {
      // 2026-10-24: secretaries / branch managers showed their e-mail on the slip
      const { staffNames } = await import('@/lib/contacts/contact-log')
      employeeName = (await staffNames([employee.id])).get(employee.id) ?? employee.email.split('@')[0]
    }

    const instructorsSeeSlips = await teacherSeesOwnSlips()

    // 2. Check for existing active salary slip for this employee/month
    const existing = await prisma.salarySlip.findFirst({
      where: {
        employeeId: data.employeeId,
        month: data.month,
        isDeleted: false,
      },
    })

    if (existing) {
      return errors.conflict(`A salary slip already exists for this employee for ${data.month}`)
    }
    // S2554: «ديسمبر 2026» and «December 2026» were two different months — the same salary could go out twice
    if (await slipForMonth(data.employeeId, cairoToday(new Date(data.salaryPeriodStart)).slice(0, 7)))
      return errors.conflict('This person already has a salary slip that starts in this month (maybe written another way) · الموظف ده ليه قسيمة بتبدأ في نفس الشهر (ممكن اسم الشهر مكتوب بشكل تاني)')

    // 3. Compute additions, deductions and net salary
    let extraAdditions = 0
    let extraDeductions = 0
    if (data.customFields && Array.isArray(data.customFields)) {
      for (const field of data.customFields) {
        if (field.isDeduction) {
          extraDeductions += Math.abs(field.value)
        } else {
          extraAdditions += field.value
        }
      }
    }

    const totalAdditions = Number(data.basicSalary) + Number(data.overtimeAmount) + extraAdditions
    const totalDeductions = Number(data.lunchDues) + extraDeductions
    const netSalary = totalAdditions - totalDeductions

    if (netSalary < 0) {
      return errors.badRequest('Net salary cannot be negative. Adjust basic salary, overtime, or deductions.')
    }
    if (totalAdditions <= 0) {
      return errors.badRequest('The slip is empty: add a basic salary or the group pay')
    }

    // 4. Save to DB and dispatch notification inside transaction
    const slip = await prisma.$transaction(async (tx) => {
      const createdSlip = await tx.salarySlip.create({
        data: {
          employeeId: data.employeeId,
          employeeName,
          employeeRole,
          employeeNumber,
          department,
          designation,
          month: data.month,
          salaryPeriodStart: new Date(data.salaryPeriodStart),
          salaryPeriodEnd: new Date(data.salaryPeriodEnd),
          basicSalary: data.basicSalary,
          overtimeAmount: data.overtimeAmount,
          lunchDues: data.lunchDues,
          totalAdditions,
          totalDeductions,
          netSalary,
          bankName: data.bankName ?? null,
          accountNumber: data.accountNumber ?? null,
          paymentSource: data.paymentSource,
          customFields: data.customFields ? JSON.parse(JSON.stringify(data.customFields)) : null,
          notes: data.notes ?? null,
          generatedBy: session.user.id,
          issuedById: session.user.id,
          issuedAsRole: session.user.role,
          approvalStatus: 'PENDING',
          status: 'ISSUED',
        },
      })

      // Dispatch real-time notification (2026-10-24: not to an instructor while slips are hidden from instructors)
      if (!(employee.role === 'TEACHER' && !instructorsSeeSlips)) await dispatchNotification({
        userId: data.employeeId,
        title: 'Salary Slip Issued',
        message: `Your salary slip for ${data.month} has been issued. Net payable: EGP ${netSalary.toLocaleString()}.`,
        titleAr: 'قسيمة المرتب اتعملت',
        messageAr: `قسيمة مرتبك عن ${data.month} اتعملت. الصافي: ${netSalary.toLocaleString()} ج.م.`,
        type: 'SALARY_SLIP_ISSUED',
        relatedId: createdSlip.id,
        tx,
      })

      return createdSlip
    })

    return createdResponse(slip, 'Salary slip generated successfully')
  } catch (err) {
    console.error('[SALARY_SLIP_CREATE]', err)
    return errors.internal()
  }
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(oneAtATime('salary-slip', POST_))
