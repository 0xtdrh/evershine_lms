/**
 * GET  /api/teachers  — paginated staff list
 * POST /api/teachers  — create staff member (Admin/Super Admin only)
 */

import { passwordProblem } from '@/lib/security/password-policy'
import { allowsCampus, narrow, teacherWhere } from '@/lib/places/rules'
import { loadPlaces, requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { nextTeacherEmployeeId } from '@/lib/ids/sequence'
import { checkPermission } from '@/lib/rbac'
import { teacherForViewer } from '@/lib/teachers/pay-fields'
import { errors, errorResponse, createdResponse, paginatedResponse } from '@/lib/api-response'
import { createTeacherSchema, teacherQuerySchema } from '@/lib/validation/teacher'
import { hash } from '@node-rs/argon2'
import type { Role } from '@prisma/client'
import { sendTeacherWelcomeEmail } from '@/lib/email'
import { getEmployeeIdPrefix, isTeachingDesignation } from '@/lib/constants/staff-designations'
import { isProfileImageDataUrl, uploadProfileImageToCloudinary } from '@/lib/cloudinary'
import { containsVariants } from '@/lib/students/name-search'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }

type PrismaLikeError = {
  code?: string
  message?: string
  meta?: Record<string, unknown>
}

function getPrismaError(error: unknown): PrismaLikeError {
  if (error && typeof error === 'object') return error as PrismaLikeError
  return {}
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown error'
}

function logTeacherCreateFailure(stage: string, error: unknown) {
  const err = getPrismaError(error)
  console.error('[TEACHERS_POST] create failed', {
    stage,
    code: err.code,
    meta: err.meta,
    message: getErrorMessage(error),
  })
}

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  // Salary slips (accountant) pick the instructor from this list too — still limited to the person's places below.
  const role = session.user.role as Role
  if (!checkPermission(role, 'teachers', 'read') && !checkPermission(role, 'salaries', 'create')) return errors.forbidden()

  const { searchParams } = new URL(request.url)
  const parsed = teacherQuerySchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)

  const { page, limit, search, campusId, batchId, isActive, ours } = parsed.data

  // M0: instructors of the person's places (the place filter can only narrow)
  const where = {
    ...teacherWhere(narrow(await requestPlaces(session.user), campusId)),
    ...(batchId && { batchId }),
    ...(ours && { partnerId: null }),
    ...(isActive !== undefined && { isActive }),
    ...(search && {
      // WHY no mode: 'insensitive' — MySQL collation handles case-insensitive
      // LIKE natively. mode: 'insensitive' is PostgreSQL-only and throws a
      // Prisma runtime error on MySQL.
      OR: [
        ...containsVariants('firstName', search),
        ...containsVariants('lastName', search),
        { employeeId: { contains: search } },
        ...containsVariants('specialization', search),
        // the whole name («Mona Khaled»): every word is in the first or the last name
        ...(search.trim().includes(' ') ? [{ AND: search.trim().split(/\s+/).slice(0, 5).map((w) => ({ OR: [...containsVariants('firstName', w), ...containsVariants('lastName', w)] })) }] : []),
      ],
    }),
  }

  const [total, teachers] = await prisma.$transaction([
    prisma.teacher.count({ where }),
    prisma.teacher.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        partnerId: true, // S1118: «a partner body's teacher» badge
        userId: true, // salary slips are made for the user account (2026-10-24: slips sent the teacher id and were refused)
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        specialization: true,
        qualification: true,
        experienceYears: true,
        cnic: true,
        dateOfBirth: true,
        gender: true,
        address: true,
        city: true,
        emergencyContact: true,
        phoneNumber: true,
        email: true,
        profilePicture: true,
        isActive: true,
        joiningDate: true,
        campus: { select: { id: true, name: true, code: true } },
        batch: { select: { id: true, name: true } },
        house: { select: { id: true, name: true } },
        classes: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            isClassTeacher: true,
            academicYear: true,
            class: { select: { id: true, name: true, section: true } },
          },
        },
        subjects: {
          take: 50,
          select: {
            subject: { select: { id: true, name: true, code: true, class: { select: { name: true, section: true } } } },
          },
        },
      },
    }),
  ])

  return paginatedResponse(teachers.map((t) => teacherForViewer(t, role, t.userId === session.user.id)), { page, limit, total })
}

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'teachers', 'create')) return errors.forbidden()

  let body: unknown
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never) }

  const parsed = createTeacherSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const data = parsed.data
  // M0: a new instructor belongs to one of the person's places
  const myPlaces = await loadPlaces(session.user)
  if (!allowsCampus(myPlaces, data.campusId)) return errors.forbidden('This place is not yours')
  // "works in every place" can only be given by someone who sees every place
  if (data.allLocations && !myPlaces.all) return errors.forbidden('Only someone who sees all places can make an instructor work in every place')

  // Check duplicates before starting the transaction.
  // WHY: the auth `users.email` column has a unique constraint, so a duplicate
  // email must fail fast with a 409 instead of bubbling up as a raw Prisma error.
  const [existingCnic, existingTeacherEmail, existingUserEmail] = await Promise.all([
    prisma.teacher.findUnique({ where: { cnic: data.cnic }, select: { id: true } }),
    prisma.teacher.findUnique({ where: { email: data.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { email: data.email }, select: { id: true } }),
  ])

  if (existingCnic) return errors.conflict('A teacher with this CNIC already exists')
  if (existingTeacherEmail || existingUserEmail) {
    return errors.conflict('A teacher with this email already exists')
  }

  // Resolve the final designation: if 'Other' was selected, use the custom text
  const resolvedDesignation = data.designation === 'Other' && data.customDesignation
    ? data.customDesignation
    : data.designation

  // Auto-generate employee ID with designation-aware prefix
  const prefix = getEmployeeIdPrefix(resolvedDesignation)
  const employeeId = await nextTeacherEmployeeId(prefix)

  let profilePictureUrl = data.profilePicture || null
  if (isProfileImageDataUrl(profilePictureUrl)) {
    try {
      profilePictureUrl = await uploadProfileImageToCloudinary(profilePictureUrl, 'teachers', employeeId)
    } catch (uploadErr: unknown) {
      const message = getErrorMessage(uploadErr)
      if (message.startsWith('Invalid image') || message.startsWith('Image too large')) {
        return errors.validation({ errors: [{ path: ['profilePicture'], message }] } as never)
      }
      logTeacherCreateFailure('profile-image-upload', uploadErr)
      return errorResponse(
        'PROFILE_IMAGE_UPLOAD_FAILED',
        'Profile image upload failed. Please verify Cloudinary configuration and try again.',
        500
      )
    }
  }

  // Hash the password outside the transaction to avoid long-running CPU work
  // inside Prisma's transaction timeout window.
  { const weak = passwordProblem('TEACHER', data.password); if (weak) return errors.validation({ errors: [{ path: ['password'], message: `${weak.en} · ${weak.ar}` }] } as never) }
  const passwordHash = await hash(data.password, ARGON2_OPTIONS)

  let teacher: Awaited<ReturnType<typeof prisma.teacher.create>>

  try {
    teacher = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          // like the other new staff: the password the office typed is for the first sign-in only
          mustChangePassword: (body as { mustChangePassword?: unknown } | null)?.mustChangePassword === true,
          role: 'TEACHER',
          isActive: true,
          allLocations: !!data.allLocations,
        },
      })

      const newTeacher = await tx.teacher.create({
        data: {
          userId: user.id,
          employeeId,
          firstName: data.firstName,
          lastName: data.lastName,
          cnic: data.cnic,
          dateOfBirth: new Date(data.dateOfBirth),
          gender: data.gender,
          qualification: data.qualification,
          specialization: data.specialization,
          experienceYears: data.experienceYears,
          joiningDate: new Date(data.joiningDate),
          phoneNumber: data.phoneNumber,
          email: data.email,
          address: data.address,
          city: data.city,
          emergencyContact: data.emergencyContact,
          campusId: data.campusId,
          batchId: data.batchId || null,
          houseId: data.houseId || null,
          designation: resolvedDesignation,
          monthlySalary: checkPermission(session.user.role as Role, 'salaries', 'update') ? data.monthlySalary : undefined,
          profilePicture: profilePictureUrl,
        },
      })

      // Process class assignments only for teaching designations
      if (isTeachingDesignation(resolvedDesignation) && data.classAssignments && data.classAssignments.length > 0) {
        const classesData = await tx.class.findMany({
          where: { id: { in: data.classAssignments.map((c) => c.classId) } },
          select: { id: true, academicYear: true },
        })

        const classYearMap = new Map(classesData.map((c) => [c.id, c.academicYear]))

        const classTeacherData = data.classAssignments.map((assign) => ({
          classId: assign.classId,
          teacherId: newTeacher.id,
          isClassTeacher: assign.isClassTeacher,
          academicYear: classYearMap.get(assign.classId) || '2026-2027',
        }))

        await tx.classTeacher.createMany({
          data: classTeacherData,
        })
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CREATE',
          entityType: 'Teacher',
          entityId: newTeacher.id,
          changes: { employeeId, campusId: data.campusId, houseId: data.houseId || null },
        },
      })

      return newTeacher
    })
  } catch (txErr: unknown) {
    const err = getPrismaError(txErr)
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field'
      return errors.conflict(`Duplicate value for ${target}. Please check the email or CNIC.`)
    }

    if (err.code === 'P2021' || err.code === 'P2022') {
      logTeacherCreateFailure('transaction.schema', txErr)
      return errorResponse(
        'SCHEMA_OUT_OF_DATE',
        'The staff database schema is out of date. Please run the production migration and try again.',
        500
      )
    }

    if (['P1001', 'P1002', 'P1008', 'P1017'].includes(err.code ?? '')) {
      logTeacherCreateFailure('transaction.database', txErr)
      return errorResponse(
        'DATABASE_UNAVAILABLE',
        'The database is temporarily unavailable. Please try again shortly.',
        503
      )
    }

    logTeacherCreateFailure('transaction', txErr)
    return errors.internal()
  }

  // Send credentials welcome email asynchronously
  try {
    await sendTeacherWelcomeEmail(data.email, data.password, `${data.firstName} ${data.lastName}`)
  } catch (emailErr) {
    console.error('Failed to send teacher welcome email:', emailErr)
  }

  return createdResponse(
    { id: teacher.id, employeeId: teacher.employeeId },
    `Staff member ${data.firstName} ${data.lastName} (${resolvedDesignation}) created successfully`
  )
}
