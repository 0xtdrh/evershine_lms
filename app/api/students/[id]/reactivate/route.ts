import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import type { Role } from '@prisma/client'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'update')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)

  const student = await prisma.student.findUnique({
    where: { id },
    select: { id: true, userId: true, enrollmentStatus: true },
  })
  if (!student) return errors.notFound('Student')

  if (await (await import('@/lib/students/stop')).isDeceased(id)) return errors.conflict('A manager takes the mark off this file first · المدير يشيل العلامة من ملف الطالب الأول')

  await prisma.$transaction(async (tx) => {
    await tx.student.update({
      where: { id },
      data: {
        isActive: true,
        enrollmentStatus: 'ACTIVE',
      },
    })

    if (student.userId) {
      await tx.user.update({
        where: { id: student.userId },
        data: { isActive: true },
      })
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'Student',
        entityId: id,
        changes: { reactivated: true },
      },
    })
  })

  return successResponse({ id }, { message: 'Student reactivated successfully' })
}
