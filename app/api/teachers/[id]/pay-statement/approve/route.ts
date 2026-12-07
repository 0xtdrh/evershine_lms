import { oneAtATime } from '@/lib/db/one-at-a-time'
/**
 * POST /api/teachers/[id]/pay-statement/approve { month: "YYYY-MM" } — owner 5/12 «اعتمد الكشف»: the full-month pay
 * statement becomes a PENDING salary slip (salaries:create; only instructors of the person's places). A second person
 * then approves + pays it from the salary slips page (nobody approves their own slip).
 */
import { NextRequest } from 'next/server'
import { errors, createdResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeTeacher, groupWhere, loadPlaces } from '@/lib/places/server'
import { teacherPayStatement } from '@/lib/teachers/pay-statement'
import { slipFromStatement, StatementSlipError } from '@/lib/salaries/from-statement'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { cairoToday } from '@/lib/dates/cairo'

async function POST_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!checkPermission(session.user.role, 'salaries', 'create')) return errors.forbidden()
  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const month = typeof body?.month === 'string' ? body.month : ''
  if (!/^\d{4}-\d{2}$/.test(month)) return errors.badRequest('month must be YYYY-MM · الشهر لازم يبقى بالشكل YYYY-MM')
  const teacher = await prisma.teacher.findFirst({ where: { OR: [{ id }, { userId: id }] }, select: { id: true } })
  if (!teacher) return errors.notFound('Instructor')
  if (!(await canSeeTeacher(session.user, teacher.id))) return errors.forbidden()
  const st = await teacherPayStatement(teacher.id, month, { groupFilter: groupWhere(await loadPlaces(session.user)) })
  if (!st) return errors.badRequest('Could not build the statement')
  try {
    const slip = await slipFromStatement(st, { id: session.user.id, role: session.user.role }, cairoToday())
    return createdResponse(slip, 'Salary slip made from the statement · القسيمة اتعملت من الكشف')
  } catch (e) {
    if (e instanceof StatementSlipError) return e.code === 'EXISTS' ? errors.conflict(e.message) : errors.badRequest(e.message)
    throw e
  }
}

export const POST = withMonthLock(oneAtATime('salary-slip', POST_))
