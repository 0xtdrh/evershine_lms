/**
 * Who can get a salary slip (S2676, owner 25/12 «طب وباقي الموظفين»): EVERY staff role, not only instructors and accountants.
 * People who left in the last 90 days stay in the list, so their last month can still be paid. A partner body's own
 * instructor is paid by the partner (S1118). Both salary screens and both create routes use this one list.
 */
import { prisma } from '@/lib/prisma'
import { STAFF_ROLES, isStaffRole } from '@/lib/staff/rules'
import { visibleUserIds, type Who } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'

const LEFT_DAYS = 90

export interface Payable {
  /** User.id — what a slip is written for */
  id: string
  name: string
  role: string
  designation: string | null
  employeeNumber: string | null
  /** the basic of their last slip, else the instructor's monthly salary; 0 = nothing known yet (never a made-up number) */
  salary: number
  teacherId: string | null
  /** the account is stopped (a last salary) */
  left: boolean
}

const select = {
  id: true, role: true, isActive: true, jobTitleId: true,
  teacher: { select: { id: true, designation: true, employeeId: true, monthlySalary: true, partnerId: true } },
  accountant: { select: { employeeId: true } },
} as const

export async function payablePeople(viewer: Who): Promise<Payable[]> {
  const seen = await visibleUserIds(viewer)
  const roles = STAFF_ROLES.filter((r) => r !== 'SUPER_ADMIN' || viewer.role === 'SUPER_ADMIN')
  const users = await prisma.user.findMany({
    where: {
      role: { in: roles as never }, ...(seen && { id: { in: seen } }),
      OR: [{ isActive: true }, { isActive: false, sessionsRevokedAt: { gte: new Date(Date.now() - LEFT_DAYS * 86_400_000) } }],
    },
    select,
  })
  const mine = users.filter((u) => !u.teacher?.partnerId)
  const ids = mine.map((u) => u.id)
  const [names, titles, slips] = await Promise.all([
    staffNames(ids),
    prisma.jobTitle.findMany({ select: { id: true, nameAr: true } }),
    prisma.salarySlip.findMany({ where: { employeeId: { in: ids }, isDeleted: false, status: { not: 'CANCELLED' } }, orderBy: { salaryPeriodStart: 'desc' }, distinct: ['employeeId'], select: { employeeId: true, basicSalary: true } }),
  ])
  const title = new Map(titles.map((t) => [t.id, t.nameAr]))
  const last = new Map(slips.map((s) => [s.employeeId, Number(s.basicSalary)]))
  return mine.map((u) => ({
    id: u.id, name: names.get(u.id) ?? '', role: u.role,
    designation: (u.jobTitleId && title.get(u.jobTitleId)) || u.teacher?.designation || null,
    employeeNumber: u.teacher?.employeeId ?? u.accountant?.employeeId ?? null,
    salary: last.get(u.id) ?? Number(u.teacher?.monthlySalary ?? 0),
    teacherId: u.teacher?.id ?? null, left: !u.isActive,
  })).sort((a, b) => Number(a.left) - Number(b.left) || a.name.localeCompare(b.name, 'ar'))
}

/** Why nobody writes a slip for this account (null = fine). Pure. */
export function payeeProblem(u: { role: string; teacher?: { partnerId?: string | null } | null } | null): string | null {
  if (!u || !isStaffRole(u.role)) return 'Not a staff account · مش حساب موظف'
  if (u.teacher?.partnerId) return 'This instructor is paid by the partner, not by TechNova · المدرب ده مرتبه على الشريك مش على TechNova'
  return null
}
