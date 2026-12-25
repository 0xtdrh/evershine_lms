/**
 * GET    /api/teachers/[id]  — fetch single teacher with relations
 * PATCH  /api/teachers/[id]  — partial update
 * DELETE /api/teachers/[id]  — soft delete (sets isActive=false)
 */

import { releaseCovers } from '@/lib/staff/leaving'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { allowsCampus } from '@/lib/places/rules'
import { canSeeTeacher, loadPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { updateTeacherSchema } from '@/lib/validation/teacher'
import { isProfileImageDataUrl, sanitizeCloudinaryError, uploadProfileImageToCloudinary } from '@/lib/cloudinary'
import type { Role } from '@prisma/client'
import { dropPayFields, teacherForViewer } from '@/lib/teachers/pay-fields'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'teachers', 'read')) return errors.forbidden()

  const { id } = await params

  const teacher = await prisma.teacher.findUnique({
    where: { id },
    include: {
      campus: true,
      batch: true,
      house: true,
      classes: { include: { class: true } },
      subjects: { include: { subject: true } },
      timetable: { include: { class: true } },
      attendance: { orderBy: { date: 'desc' }, take: 30 },
    },
  })

  if (!teacher) return errors.notFound('Teacher')

  // Scoping: If user is TEACHER, they can only view their own profile
  if (session.user.role === 'TEACHER' && teacher.userId !== session.user.id) {
    return errors.forbidden()
  }

  // Scoping: If user is ADMIN, they can only view teachers in their campus
  if (session.user.role !== 'TEACHER' && !(await canSeeTeacher(session.user, teacher.id))) {
    return errors.forbidden()
  }

  // owner 21/11: the window shows the instructor's real groups (Group = ClassSection), not the old template classes
  const offerings = await prisma.subjectOffering.findMany({
    where: { teacherId: id, classSection: { status: 'ACTIVE' } },
    select: { classSection: { select: { id: true, className: true, sectionName: true, campus: { select: { name: true } } } } },
  })
  const seen = new Set<string>()
  const groups = offerings.map((o) => o.classSection).filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)))
    .map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName}`.trim(), campus: g.campus?.name ?? '' }))

  return successResponse({ ...teacherForViewer(teacher, session.user.role as Role, teacher.userId === session.user.id), groups })
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'teachers', 'update')) return errors.forbidden()

  const { id } = await params

  const existing = await prisma.teacher.findUnique({ where: { id }, select: { id: true, campusId: true, employeeId: true } })
  if (!existing) return errors.notFound('Teacher')

  if (session.user.role !== 'TEACHER' && !(await canSeeTeacher(session.user, existing.id))) {
    return errors.forbidden()
  }

  let body: unknown
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never) }

  const parsed = updateTeacherSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const { dateOfBirth, joiningDate, campusId, batchId, houseId, ...rest } = dropPayFields(parsed.data, session.user.role as Role)

  if (isProfileImageDataUrl(rest.profilePicture)) {
    try {
      rest.profilePicture = await uploadProfileImageToCloudinary(rest.profilePicture, 'teachers', existing.employeeId)
    } catch (uploadErr: unknown) {
      const message = uploadErr instanceof Error ? uploadErr.message : 'Profile image upload failed'
      if (message.startsWith('Invalid image') || message.startsWith('Image too large')) {
        return errors.validation({ errors: [{ path: ['profilePicture'], message }] } as never)
      }
      console.error('[TEACHER_PATCH_PROFILE_IMAGE_UPLOAD]', sanitizeCloudinaryError(uploadErr))
      return errorResponse(
        'PROFILE_IMAGE_UPLOAD_FAILED',
        'Profile image upload failed. Please verify Cloudinary configuration and try again.',
        500
      )
    }
  }

  // ADMIN cannot transfer teachers to another campus
  // M0: a teacher can be moved only to one of the person's places
  if (campusId && !allowsCampus(await loadPlaces(session.user), campusId)) {
    return errors.forbidden('Cannot move a teacher to a different campus')
  }

  const updated = await prisma.$transaction(async (tx) => {
    const teacher = await tx.teacher.update({
      where: { id },
      data: {
        ...rest,
        ...(dateOfBirth && { dateOfBirth: new Date(dateOfBirth) }),
        ...(joiningDate && { joiningDate: new Date(joiningDate) }),
        ...(campusId !== undefined && { campusId }),
        ...(batchId !== undefined && { batchId: batchId || null }),
        ...(houseId !== undefined && { houseId: houseId || null }),
      },
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'Teacher',
        entityId: id,
        changes: {
          ...parsed.data,
          ...(rest.profilePicture !== undefined && { profilePicture: rest.profilePicture }),
        },
      },
    })

    return teacher
  })

  return successResponse(teacherForViewer(updated, session.user.role as Role, updated.userId === session.user.id), 'Teacher updated successfully')
}

export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'teachers', 'delete')) return errors.forbidden()

  const { id } = await params

  const existing = await prisma.teacher.findUnique({ where: { id }, select: { id: true, campusId: true, userId: true } })
  if (!existing) return errors.notFound('Teacher')

  if (session.user.role !== 'TEACHER' && !(await canSeeTeacher(session.user, existing.id))) {
    return errors.forbidden()
  }

  // final test X11 (11/12): a branch manager of one place could stop an all-places instructor and leave another
  // place's running groups without an instructor, unseen. Only someone who sees every place he teaches in may stop him.
  if (session.user.role !== 'SUPER_ADMIN') {
    const places = await loadPlaces(session.user as never)
    const running = await prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, subjectOfferings: { some: { teacherId: id } } }, select: { campusId: true } })
    const outside = running.filter((g) => !allowsCampus(places, g.campusId)).length
    if (outside) return errorResponse('OTHER_PLACES', `This instructor teaches ${outside} running group(s) in places you do not manage. Ask the admin · المدرب ده بيدّي ${arCount(outside, AR_NOUN.group)} شغال في أماكن مش تبعك. كلّم الإدارة`, 403)
  }

  await prisma.$transaction(async (tx) => {
    await tx.teacher.update({
      where: { id },
      data: { isActive: false },
    })

    if (existing.userId) {
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false, sessionsRevokedAt: new Date() }, // S2679: signed out at once, like «stop» on the staff page
      })
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'DELETE',
        entityType: 'Teacher',
        entityId: id,
      },
    })
  })

  if (existing.userId) await releaseCovers(existing.userId)

  // final test X11: say how many running groups were left without an instructor (they also show in Data health)
  const orphaned = await prisma.classSection.count({ where: { status: 'ACTIVE', isActive: true, subjectOfferings: { some: { teacherId: id } } } })
  return successResponse({ id, groupsWithoutInstructor: orphaned }, orphaned
    ? `Teacher deactivated. ${orphaned} running group(s) now need a new instructor · المدرب اتوقف. فيه ${arCount(orphaned, AR_NOUN.group)} شغال محتاج مدرب جديد.`
    : 'Teacher deactivated successfully')
}
