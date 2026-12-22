/** N2: GET ?studentId=&ym=YYYY-MM — the brain-gym monthly report (the child itself, its parents, its instructors, staff of its place). Default = last month. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { studentViewer } from '@/lib/students/access'
import { lastMonth, monthlyReport } from '@/lib/daily/insights'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const q = req.nextUrl.searchParams
  let id = q.get('studentId') ?? ''
  if (!id && session.user.role === 'STUDENT') id = (await prisma.student.findFirst({ where: { userId: session.user.id }, select: { id: true } }))?.id ?? ''
  if (!id) return errors.badRequest('studentId')
  if (!(await studentViewer(session.user as never, id))) return errors.forbidden()
  const ym = q.get('ym') && /^\d{4}-\d{2}$/.test(q.get('ym')!) ? q.get('ym')! : lastMonth()
  return successResponse(await monthlyReport(id, ym))
}
