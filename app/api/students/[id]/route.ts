/**
 * GET /api/students/[id] — fetch a single student's full profile
 * PATCH /api/students/[id] — update student details (Admin/Super Admin only)
 */

import { keepsMedicalNote } from '@/lib/students/medical-write'
import { studentMoney } from '@/lib/students/money-summary'
import { studentLeft } from '@/lib/waiting/engine'
import { PAYMENT_REASONS, seesFees, withoutFeeFields } from '@/lib/fees/hide-money'
import { changedSince, SEEN_HEADER, STALE_EDIT_MESSAGE } from '@/lib/http/stale-edit'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { canSeeStudent, loadPlaces } from '@/lib/places/server'
import { allowsGroup } from '@/lib/places/rules'
import { updateStudentSchema } from '@/lib/validation/student'
import { syncGuardianPhonesAfterStudentEdit } from '@/lib/students/guardian-phone'
import { enrollmentInclude } from '@/lib/students/enrollment-sync'
import { isProfileImageDataUrl, sanitizeCloudinaryError, uploadProfileImageToCloudinary } from '@/lib/cloudinary'
import type { Role } from '@prisma/client'
import { maskPhone, maskStudentPhones, phonesHidden, seesAddress } from '@/lib/sensitive/rules'
import { canReadMedical, logSensitive } from '@/lib/sensitive/engine'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'read')) return errors.forbidden()

  const { id } = await params
  if (session.user.role !== 'STUDENT' && !(await canSeeStudent(session.user, id))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)

  // Row-level scope: Students can only see their own profile
  const isStudent = session.user.role === 'STUDENT'

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, isActive: true, lastLogin: true } },
      campus: { select: { id: true, name: true, code: true } },
      batch: { select: { id: true, name: true } },
      class: { select: { id: true, name: true, grade: true } },
      house: { select: { id: true, name: true, color: true } },
      guardians: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phoneNumber: true,
          email: true,
          relationship: true,
        },
      },
      enrollments: {
        include: enrollmentInclude,
        orderBy: [{ academicYear: { startDate: 'desc' } }, { createdAt: 'desc' }],
      },
    },
  })

  if (!student) return errors.notFound('Student')
  if (student.isActive === false && !checkPermission(session.user.role as Role, 'students', 'update')) {
    return errors.notFound('Student')
  }

  // Students may only access their own profile
  // WHY: RBAC grants STUDENT role 'read' on 'students' resource (broad access),
  // but row-level restriction prevents cross-student data access.
  if (isStudent) {
    const own = await prisma.student.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    })
    if (own?.id !== id) return errors.forbidden()
  }

  // Step 8 (owner 8/12): the medical note never travels with the profile (its own logged card: /medical) and parent
  // phones are hidden for the front desk (logged «show the number»: /phones). ?edit=1 (students:update) = the edit form,
  // which needs the real values to save them back: one PHONE row is logged; the medical note only for who may read it.
  const role = session.user.role as string
  const { medicalNotes, ...rest } = student
  const forEdit = request.nextUrl.searchParams.get('edit') === '1' && checkPermission(role as Role, 'students', 'update')
  const medicalOk = forEdit && !!medicalNotes && (await canReadMedical(session.user as never, id))
  if (forEdit && phonesHidden(role)) await logSensitive(session.user.id, 'PHONE', id, 'edit form')
  if (medicalOk) await logSensitive(session.user.id, 'MEDICAL', id, 'edit form')
  const shaped = {
    ...(forEdit || !phonesHidden(role) ? rest : {
      ...maskStudentPhones(rest),
      guardians: (rest.guardians ?? []).map((g) => ({ ...g, phoneNumber: maskPhone(g.phoneNumber) ?? '' })),
    }),
    ...(!seesAddress(role) && { address: null }), // S2667
    hasMedical: !!medicalNotes?.trim(),
    ...(forEdit && { medicalNotes: medicalOk ? medicalNotes : null, medicalLocked: !!medicalNotes && !medicalOk }),
  }
  // S491 (owner 8/12): an instructor never gets the student's own e-mail or the family's e-mails
  const forRole = role === 'TEACHER'
    ? { ...shaped, email: null, user: shaped.user ? { ...shaped.user, email: '' } : shaped.user, guardians: (shaped.guardians ?? []).map((g) => ({ ...g, email: null })) }
    : shaped
  // test 16/12: each enrolment says whether its group is in the viewer's places (the page shows «bring back» only there)
  const viewerPlaces = await loadPlaces(session.user)
  const withMine = {
    ...forRole,
    enrollments: (forRole.enrollments ?? []).map((e) => ({ ...e, inMyPlaces: viewerPlaces.all || allowsGroup(viewerPlaces, { id: e.classSection.id, campusId: e.classSection.campusId }) })),
  }
  return successResponse(seesFees(session.user.role) ? { ...withMine, ...(await studentMoney([id])).get(id) } : withoutFeeFields(withMine))
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'update')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)

  let body: unknown
  try { body = await request.json() } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const existing = await prisma.student.findUnique({
    where: { id },
    select: { id: true, registrationNumber: true, phoneNumber: true, fatherPhoneNumber: true, motherPhoneNumber: true, updatedAt: true, medicalNotes: true },
  })
  if (!existing) return errors.notFound('Student')
  // Q06 (owner 15/12): the edit form says when it was opened; a change made since (another tab / person) is never wiped
  if (changedSince(request.headers.get(SEEN_HEADER), existing.updatedAt)) return errors.staleEdit(STALE_EDIT_MESSAGE)

  const parsed = updateStudentSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const {
    parentEmail: _pe,
    campusId: _c,
    batchId: _b,
    classSectionId: _cs,
    shift: _sh,
    deliveryMode: _dm,
    totalFeeAmount: _fee,
    isActive: _active,
    ...rest
  } = parsed.data

  const safeData: Record<string, unknown> = { ...rest }
  // Step 8: a hidden number («010•••••678») sent back is never saved over the real one, and a medical note can only be
  // changed by someone who may read it (otherwise an empty box would wipe it)
  for (const f of ['phoneNumber', 'fatherPhoneNumber', 'motherPhoneNumber', 'emergencyContact']) if (typeof safeData[f] === 'string' && (safeData[f] as string).includes('•')) delete safeData[f]
  // S2579: the front desk typed «peanut allergy» for a child with no note, read «updated», and nothing was saved: a FIRST note is
  // kept from anyone who may edit the child; a note that is already there stays out of their reach
  if ('medicalNotes' in safeData && !keepsMedicalNote({ stored: existing.medicalNotes, typed: safeData.medicalNotes, mayRead: await canReadMedical(session.user as never, id) })) delete safeData.medicalNotes
  if (safeData.email === '') safeData.email = null

  const submittedProfilePicture = typeof safeData.profilePicture === 'string' ? safeData.profilePicture : null
  if (isProfileImageDataUrl(submittedProfilePicture)) {
    try {
      safeData.profilePicture = await uploadProfileImageToCloudinary(
        submittedProfilePicture,
        'students',
        existing.registrationNumber
      )
    } catch (uploadErr: unknown) {
      const message = uploadErr instanceof Error ? uploadErr.message : 'Profile image upload failed'
      if (message.startsWith('Invalid image') || message.startsWith('Image too large')) {
        return errors.validation({ errors: [{ path: ['profilePicture'], message }] } as never)
      }
      console.error('[STUDENT_PATCH_PROFILE_IMAGE_UPLOAD]', sanitizeCloudinaryError(uploadErr))
      return errorResponse(
        'PROFILE_IMAGE_UPLOAD_FAILED',
        'Profile image upload failed. Please verify Cloudinary configuration and try again.',
        500
      )
    }
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      if (safeData.dateOfBirth && typeof safeData.dateOfBirth === 'string') {
        safeData.dateOfBirth = new Date(safeData.dateOfBirth)
      }

      if (safeData.classId && typeof safeData.classId === 'string') {
        const cls = await tx.class.findUnique({
          where: { id: safeData.classId },
          select: { shift: true },
        })
        if (cls) safeData.shift = cls.shift
      }

      const result = await tx.student.update({
        where: { id },
        data: safeData as Parameters<typeof tx.student.update>[0]['data'],
        select: { id: true, registrationNumber: true, enrollmentStatus: true },
      })

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'UPDATE',
          entityType: 'Student',
          entityId: id,
          changes: JSON.parse(JSON.stringify(safeData)),
        },
      })

      return result
    })

    // The parent's login number always follows their phone: a linked parent whose
    // phone was the old number moves to the new one (lib/students/guardian-phone.ts).
    let phoneWarnings: string[] = []
    try {
      phoneWarnings = await syncGuardianPhonesAfterStudentEdit(
        id,
        [
          { from: existing.fatherPhoneNumber, to: safeData.fatherPhoneNumber as string | undefined },
          { from: existing.motherPhoneNumber, to: safeData.motherPhoneNumber as string | undefined },
          { from: existing.phoneNumber, to: safeData.phoneNumber as string | undefined },
        ],
        session.user.id
      )
    } catch (syncErr) {
      console.error('[STUDENT_PATCH_GUARDIAN_PHONE_SYNC]', syncErr)
      phoneWarnings = ['The parent login number could not be updated automatically. Edit it from the Guardians card.']
    }

    return successResponse(
      { ...updated, phoneWarnings },
      { message: phoneWarnings.length ? `Student saved. ${phoneWarnings.join(' ')}` : 'Student profile updated successfully' }
    )
  } catch (error) {
    console.error('[STUDENT_PATCH]', error)
    return errors.internal()
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'students', 'delete')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden() // M0: only students of the person's places (2026-10-24)

  const student = await prisma.student.findUnique({ where: { id }, select: { id: true, userId: true } })
  if (!student) return errors.notFound('Student')
  // hunt 8/12 (bad scenario): a suspended student kept his seat in running groups (seat never freed, still on the attendance
  // list, carried into the next cycle with a new invoice). Like closing a branch / deleting a group: take him out first.
  const running = await prisma.studentEnrollment.findMany({
    where: { studentId: id, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { status: 'ACTIVE', isActive: true } },
    select: { classSection: { select: { className: true } } }, take: 5,
  })
  if (running.length) {
    const names = running.map((e) => e.classSection.className).join(', ')
    return errorResponse('STUDENT_IN_GROUPS', `The student is still in running group(s): ${names}. Take him out of the group first (Exclude / Move), then suspend. · الطالب لسه في جروب شغال: ${names}. طلّعه من الجروب الأول (استبعاد / نقل)، وبعدين أوقفه.`, 409)
  }

  const { walletBalance } = await import('@/lib/refunds/engine')
  const left = await walletBalance(id)
  if (left > 0.001) {
    return errorResponse('WALLET_NOT_EMPTY', `The student still has ${left} EGP in the wallet. Give it back (withdrawal) or move it to a brother / sister first. · لسه في محفظة الطالب ${left} ج.م. رجّعها (سحب) أو حوّلها لأخ / أخت الأول.`, 409)
  }

  await prisma.$transaction(async (tx) => {
    await tx.student.update({
      where: { id },
      data: {
        isActive: false,
        enrollmentStatus: 'SUSPENDED',
      },
    })

    if (student.userId) {
      await tx.user.update({
        where: { id: student.userId },
        data: { isActive: false },
      })
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'DELETE',
        entityType: 'Student',
        entityId: id,
      },
    })
  })

  // 14/12: he does not wait for a place any more; a seat kept for him goes to the next family
  await studentLeft(id, session.user.id).catch((e) => console.error('[STUDENT_LEFT_QUEUE]', e))

  return successResponse({ id }, 'Student suspended successfully')
}
