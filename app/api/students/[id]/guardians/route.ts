import { NextRequest } from 'next/server'
import { maskPhone, phonesHidden } from '@/lib/sensitive/rules'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import { linkGuardianSchema } from '@/lib/validation/student'
import { linkGuardianToStudent } from '@/lib/students/guardian-link'
import type { Role } from '@prisma/client'
import { branchLinkParent } from '@/lib/family/co-parents'
import { canAddParent, parentRole } from '@/lib/family/co-parent-rules'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'read')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)
  const guardians = await prisma.guardian.findMany({
    where: { students: { some: { id } } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      email: true,
      relationship: true,
    },
  })

  // step 8: the front desk sees the number hidden until «show the number» (logged)
  return successResponse(phonesHidden(session.user.role) ? guardians.map((g) => ({ ...g, phoneNumber: maskPhone(g.phoneNumber) ?? '' })) : guardians)
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'update')) return errors.forbidden()

  const { id: studentId } = await params
  if (!(await canSeeStudent(session.user, studentId))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } })
  if (!student) return errors.notFound('Student')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = linkGuardianSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const phoneNumber = parsed.data.phoneNumber.replace(/[\s\-]/g, '')

  // X02 (owner 29/11): one mother + one father per child, never a third account. Father / mother: the branch link
  // (brothers / sisters too when asked, a password link for a new account, the parent already there is told).
  const role = parentRole(parsed.data.relationship)
  if (role !== 'OTHER') {
    const r = await branchLinkParent(session.user, { studentId, firstName: parsed.data.firstName, lastName: parsed.data.lastName, phone: phoneNumber, role, siblings: (body as { siblings?: unknown })?.siblings === true })
    if (!r.ok) return r.status === 403 ? errors.forbidden(r.message) : r.status === 409 ? errors.conflict(r.message ?? '') : errors.badRequest(r.message ?? '')
    return createdResponse(r.value, 'Guardian linked successfully')
  }
  const now = await prisma.guardian.findMany({ where: { students: { some: { id: studentId } }, selfAccount: false }, select: { id: true, relationship: true } })
  if (now.length >= 2) return errors.conflict(canAddParent(now, 'FATHER').ok ? 'This child already has two parent accounts · الطفل ده عنده حسابين خلاص' : 'This child already has two parent accounts (a mother and a father) · الطفل ده عنده حسابين خلاص (أم وأب)')

  const alreadyLinked = await prisma.student.findFirst({
    where: {
      id: studentId,
      guardians: { some: { phoneNumber } },
    },
    select: { id: true },
  })
  if (alreadyLinked) return errors.conflict('This guardian is already linked to the student')

  const guardianId = await prisma.$transaction(async (tx) => {
    const gid = await linkGuardianToStudent(tx, studentId, {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      phoneNumber,
      email: parsed.data.email || undefined,
      relationship: parsed.data.relationship,
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'Student',
        entityId: studentId,
        changes: { guardianLinked: phoneNumber },
      },
    })

    return gid
  })

  const guardian = await prisma.guardian.findUnique({
    where: { id: guardianId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      email: true,
      relationship: true,
    },
  })

  return createdResponse(guardian, 'Guardian linked successfully')
}
