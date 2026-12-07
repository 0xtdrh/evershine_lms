/**
 * Step 8: GET a child's medical note — management of the child's place, or the instructor who teaches the child now.
 * Every opening is logged in «who saw what» (SensitiveView MEDICAL).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { canReadMedical, logSensitive } from '@/lib/sensitive/engine'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id } = await params
  if (!(await canReadMedical(session.user as never, id))) return errors.forbidden()
  const s = await prisma.student.findUnique({ where: { id }, select: { medicalNotes: true } })
  if (!s) return errors.notFound('Student')
  await logSensitive(session.user.id, 'MEDICAL', id)
  return successResponse({ medicalNotes: s.medicalNotes ?? null })
}
