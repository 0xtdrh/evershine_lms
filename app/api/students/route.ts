/**
 * GET  /api/students  — paginated student list
 * POST /api/students  — create student (Admin/Super Admin only)
 *
 * WHY $transaction for student creation: Creates both User and Student
 * records atomically. A partial write (User created but Student fails)
 * would leave an orphaned auth account with no profile.
 */

import { feeStatusWhere, studentMoney } from '@/lib/students/money-summary'
import { maskPhone, phonesHidden } from '@/lib/sensitive/rules'
import { PAYMENT_REASONS, seesFees, withoutFeeFields } from '@/lib/fees/hide-money'
import { duplicateMessage, findDuplicateStudents } from '@/lib/students/duplicates-server'
import { requestPlaces, studentWhere } from '@/lib/places/server'
import { studentNameMatch } from '@/lib/students/name-search'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { nextRegistrationNumber, isUniqueConflictOn } from '@/lib/ids/sequence'
import { checkPermission } from '@/lib/rbac'
import { errors, errorResponse, createdResponse, paginatedResponse } from '@/lib/api-response'
import { createStudentSchema, studentQuerySchema } from '@/lib/validation/student'
import { resolveBatchId } from '@/lib/batches/default-batch'
import { lastContactByStudent } from '@/lib/contacts/contact-log'
import { groupSeats, waitForGroup, withSeatLock } from '@/lib/groups/capacity'
import { ensureActiveYearEnrollment } from '@/lib/students/enrollment-sync'
import { linkGuardianToStudentDirect } from '@/lib/students/guardian-link'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { isProfileImageDataUrl, uploadProfileImageToCloudinary } from '@/lib/cloudinary'
import { hash } from '@node-rs/argon2'
import type { Role } from '@prisma/client'
import { cairoMidnight } from '@/lib/dates/cairo'

const ARGON2_OPTIONS = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
  outputLen: 32,
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown error'
}

type PrismaLikeError = {
  code?: string
  message?: string
  meta?: Record<string, unknown>
}

function getPrismaError(error: unknown): PrismaLikeError {
  if (error && typeof error === 'object') {
    return error as PrismaLikeError
  }
  return {}
}

function logStudentCreateFailure(stage: string, error: unknown) {
  const err = getPrismaError(error)
  console.error('[STUDENTS_POST] create failed', {
    stage,
    code: err.code,
    meta: err.meta,
    message: getErrorMessage(error),
  })
}

// ── GET /api/students ────────────────────────────────────────────────────────
export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const role = session.user.role as Role
  if (!checkPermission(role, 'students', 'read')) return errors.forbidden()
  if (role === 'STUDENT') return errors.forbidden('Students cannot access the directory')

  const { searchParams } = new URL(request.url)
  const parsed = studentQuerySchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)

  const {
    page,
    limit,
    search,
    campusId,
    batchId,
    classId,
    section,
    enrollmentStatus,
    feeStatus,
    academicYear,
    houseId,
    shift,
    classSectionId,
    createdFrom,
    noGroup,
    includeEnrollments,
  } = parsed.data

  // WHY campus scoping: Admin and Teacher can only see their campus students
  // M0: the places this person may see (a campus filter in the page narrows it)
  const places = await requestPlaces(session.user, campusId)

  const isNumericSearch = search ? /^\d+$/.test(search) : false;

  const where = {
    isActive: true,
    ...studentWhere(places),
    ...(batchId && { batchId }),
    ...(classId && { classId }),
    ...(section && { section }),
    ...(enrollmentStatus && { enrollmentStatus }),
    ...(feeStatus && seesFees(session.user.role) && { AND: [feeStatusWhere(feeStatus)] }),
    ...(academicYear && { academicYear }),
    ...(houseId && { houseId }),
    ...(shift && { shift }),
    ...(classSectionId && {
      enrollments: {
        some: {
          classSectionId,
          status: 'ACTIVE' as const,
        },
      },
    }),
    ...(createdFrom && { createdAt: { gte: cairoMidnight(createdFrom) } }),
    ...(noGroup && { enrollmentStatus: 'ACTIVE' as const, enrollments: { none: { status: 'ACTIVE' as const } } }),
    ...(search && {
      // WHY no mode: 'insensitive' — MySQL collation (utf8mb4_unicode_ci) handles
      // case-insensitive LIKE natively. mode: 'insensitive' is PostgreSQL-only and
      // throws a Prisma runtime error on MySQL, causing search to return nothing.
      OR: isNumericSearch
        ? [
            { rollNumber: { contains: search } },
            { registrationNumber: { contains: search } },
            // final test wave 2 (12/12): the wallet top-up box promises «parent phone» — numbers of 6+ digits also match
            // the student's and the guardian's mobile
            ...(search.length >= 6 ? [{ phoneNumber: { contains: search } }, { guardians: { some: { phoneNumber: { contains: search } } } }] : []),
          ]
        : [
            ...studentNameMatch(search),
            { registrationNumber: { contains: search } },
            // 2026-10-24: "Youssef Ahmed" / "يوسف أحمد" — every word must match one of the names
            ...(search.trim().includes(' ')
              ? [{ AND: search.trim().split(/\s+/).map((w) => ({ OR: studentNameMatch(w) })) }]
              : []),
          ],
    }),
  }

  // Execute database operations in parallel (Promise.all is 2-3x faster than sequential transaction)
  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        registrationNumber: true,
        firstName: true,
        lastName: true,
        fatherName: true,
        gender: true,
        dateOfBirth: true,
        phoneNumber: true,
        profilePicture: true,
        section: true,
        rollNumber: true,
        idCardQRCode: true,
        academicYear: true,
        enrollmentStatus: true,
        feeStatus: true,
        dueAmount: true,
        admissionDate: true,
        campus: { select: { id: true, name: true, code: true } },
        batch: { select: { id: true, name: true, code: true } },
        class: { select: { id: true, name: true, grade: true } },
        house: { select: { id: true, name: true, color: true } },
      },
    }),
  ])

  // Phase A: last contact with the parent (only for staff who can read the contact log).
  const lastContact = checkPermission(session.user.role as Role, 'contact_logs', 'read')
    ? await lastContactByStudent(students.map((s) => s.id))
    : new Map<string, Date>()
  const money = seesFees(session.user.role)
  const owed = money ? await studentMoney(students.map((s) => s.id)) : null // S2544: from the invoices, not the copied columns
  const hide = phonesHidden(session.user.role) // step 8: the front desk sees the number hidden (the student page has «show the number»)
  const withContact = <T extends { id: string; phoneNumber?: string | null }>(s: T) => ({ ...(money ? { ...s, ...owed?.get(s.id) } : withoutFeeFields(s)), ...(hide && { phoneNumber: maskPhone(s.phoneNumber) }), lastContactAt: lastContact.get(s.id) ?? null })

  if (includeEnrollments && students.length > 0) {
    const activeYear = await getActiveAcademicYear()
    if (activeYear) {
      const studentIds = students.map((s) => s.id)
      const enrollments = await prisma.studentEnrollment.findMany({
        where: {
          studentId: { in: studentIds },
          academicYearId: activeYear.id,
          status: 'ACTIVE',
        },
        include: {
          classSection: {
            include: { shift: { select: { code: true, name: true } } },
          },
        },
      })
      const byStudent = new Map<string, typeof enrollments>()
      for (const e of enrollments) {
        const list = byStudent.get(e.studentId) ?? []
        list.push(e)
        byStudent.set(e.studentId, list)
      }
      const enriched = students.map((s) => ({
        ...withContact(s),
        activeEnrollments: byStudent.get(s.id) ?? [],
      }))
      return paginatedResponse(enriched, { page, limit, total })
    }
  }

  return paginatedResponse(students.map(withContact), { page, limit, total })
}

// ── POST /api/students ───────────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const role = session.user.role as Role
  if (!checkPermission(role, 'students', 'create')) return errors.forbidden()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON body' }] } as never)
  }

  const parsed = createStudentSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const data = parsed.data

  // hunt 18/12: a new student only in a place this person works in, and only into an open group of that same place
  {
    const { loadPlaces } = await import('@/lib/places/server')
    const { allowsCampus } = await import('@/lib/places/rules')
    if (!allowsCampus(await loadPlaces(session.user), data.campusId)) return errors.forbidden('You do not work in this place · إنت مش شغال في المكان ده')
    if (data.classSectionId) {
      const { canSeeGroup } = await import('@/lib/places/server')
      const g = await prisma.classSection.findUnique({ where: { id: data.classSectionId }, select: { campusId: true, status: true, isActive: true, cancelledAt: true } })
      if (!g || !(await canSeeGroup(session.user, data.classSectionId))) return errors.notFound('Group')
      if (g.campusId !== data.campusId) return errors.validation({ errors: [{ path: ['classSectionId'], message: 'The group is in another place · الجروب في مكان تاني' }] } as never)
      if (g.status !== 'ACTIVE' || !g.isActive || g.cancelledAt) return errorResponse('GROUP_CLOSED', 'This group is finished or cancelled · الجروب ده خلص أو اتلغى', 409)
    }
  }

  // S1312 (owner 18/12): a mobile with an account opened online and never confirmed → the desk calls the parent first
  {
    const { unconfirmedAccount, phoneCheckMessage, PHONE_CHECK_CODE } = await import('@/lib/accounts/phone-check')
    const acc = await unconfirmedAccount(data.guardianPhone)
    if (acc && (body as { phoneConfirmed?: unknown })?.phoneConfirmed !== true) return errorResponse(PHONE_CHECK_CODE, phoneCheckMessage(acc.name), 409)
  }

  // Duplicate-student warning (2026-11-07): the same child may already be registered (any branch, also withdrawn).
  // The form shows the matches first; "it is another child" sends confirmNotDuplicate: true.
  if ((body as { confirmNotDuplicate?: unknown })?.confirmNotDuplicate !== true) {
    const dup = await findDuplicateStudents({
      firstName: data.firstName, lastName: data.lastName, dateOfBirth: data.dateOfBirth,
      phones: [data.guardianPhone, data.phoneNumber, data.emergencyContact, (data as { fatherPhoneNumber?: string }).fatherPhoneNumber],
    })
    if (dup.length) return errorResponse('DUPLICATE_SUSPECT', duplicateMessage(dup), 409, dup.map((d) => ({ id: d.id, name: d.name, registrationNumber: d.registrationNumber, campus: d.campus ?? '', status: d.status, level: d.level })))
  }

  // Batches are switched off: the branch's default batch (lib/batches/default-batch.ts).
  const batchId = await resolveBatchId(data.campusId, data.batchId)

  // Registration number: TN/YYYY/NNNN (highest used this year + 1; see lib/ids/sequence.ts)
  const year = new Date().getFullYear()
  let registrationNumber = await nextRegistrationNumber(year)

  let profilePictureUrl = data.profilePicture || null
  if (isProfileImageDataUrl(profilePictureUrl)) {
    try {
      profilePictureUrl = await uploadProfileImageToCloudinary(
        profilePictureUrl,
        'students',
        registrationNumber
      )
    } catch (uploadErr: unknown) {
      const message = getErrorMessage(uploadErr)
      if (message.startsWith('Invalid image') || message.startsWith('Image too large')) {
        return errors.validation({ errors: [{ path: ['profilePicture'], message }] } as never)
      }
      logStudentCreateFailure('profile-image-upload', uploadErr)
      return errorResponse(
        'PROFILE_IMAGE_UPLOAD_FAILED',
        'Profile image upload failed. Please verify Cloudinary configuration and try again.',
        500
      )
    }
  }

  // WHY hash before transaction: argon2 with memoryCost=65536 takes 2-4 seconds CPU-bound.
  // Running it inside $transaction consumes most of Prisma's 5-second interactive tx timeout,
  // leaving almost no budget for actual DB writes. Compute it here, outside any tx.
  const studentPasswordHash = await hash(
    data.parentEmail ? `TN${registrationNumber.slice(-4)}` : `Student@${year}!`,
    ARGON2_OPTIONS
  )

  // WHY $transaction: User + Student must be created atomically.
  // If Student creation fails after User succeeds, the orphaned User
  // would allow login with no profile — a security and data integrity issue.
  let student!: Awaited<ReturnType<typeof prisma.student.create>>
  for (let attempt = 0; ; attempt++) {
  try {
    student = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          // WHY ||: an empty email field arrives as '' — using it as the login email
          // made every later admission without an email fail as a duplicate.
          email: data.email || `${registrationNumber.replace(/\//g, '.')}@students.technova.local`,
          passwordHash: studentPasswordHash,
          role: 'STUDENT',
          isActive: true,
        },
      })

      const newStudent = await tx.student.create({
        data: {
          userId: user.id,
          registrationNumber,
          firstName: data.firstName,
          lastName: data.lastName,
          fullNameAr: data.fullNameAr,
          fullNameEn: data.fullNameEn || null,
          fatherName: data.fatherName,
          fatherPhoneNumber: data.fatherPhoneNumber || null,
          fatherOccupation: data.fatherOccupation || null,
          motherName: data.motherName || null,
          motherPhoneNumber: data.motherPhoneNumber || null,
          motherOccupation: data.motherOccupation || null,
          parentStatus: data.parentStatus || 'BOTH_ALIVE',
          dateOfBirth: new Date(data.dateOfBirth),
          gender: data.gender,
          bloodGroup: data.bloodGroup,
          nationality: data.nationality || 'Egyptian',
          address: data.address,
          city: data.city,
          phoneNumber: data.phoneNumber,
          emergencyContact: data.emergencyContact,
          email: data.email || null,
          schoolName: data.schoolName || null,
          regularSchoolGrade: data.regularSchoolGrade || null,
          priorProgrammingExperience: data.priorProgrammingExperience || null,
          medicalNotes: data.medicalNotes || null,
          sourceOfInfo: data.sourceOfInfo || null,
          nearestBranchId: data.nearestBranchId || null,
          hasSiblingAtAcademy: data.hasSiblingAtAcademy ?? false,
          siblingName: data.siblingName || null,
          siblingClass: data.siblingClass || null,
          campusId: data.campusId,
          batchId,
          classId: data.classId || null,
          section: data.section || null,
          rollNumber: data.rollNumber || null,
          shift: data.shift ?? 'MORNING',
          deliveryMode: data.deliveryMode ?? 'PHYSICAL',
          houseId: null, // houses are switched off
          academicYear: data.academicYear,
          totalFeeAmount: data.totalFeeAmount,
          dueAmount: data.totalFeeAmount,
          profilePicture: profilePictureUrl,
          idCardQRCode: `TN-QR-${registrationNumber.replace(/\//g, '-')}`,
        },
      })

      // Guardian linking intentionally NOT inside the transaction.
      // WHY: resolveGuardianId calls argon2 hash (CPU-bound, 2-4s) which
      // reliably exceeds Prisma's 5-second interactive transaction timeout,
      // producing P2028. Guardian link is non-atomic with student creation.
      // It runs after the tx commits via linkGuardianToStudentDirect.

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CREATE',
          entityType: 'Student',
          entityId: newStudent.id,
          changes: { registrationNumber, campusId: data.campusId },
        },
      })

      return newStudent
    })
    break
  } catch (txErr: unknown) {
    // Two admissions at the same moment can pick the same number: take the next one and retry.
    if (attempt < 2 && isUniqueConflictOn(txErr, 'registrationNumber')) {
      registrationNumber = await nextRegistrationNumber(year)
      continue
    }
    // WHY: Prisma P2002 = unique constraint violation. Surface it as a 409 so the
    // frontend can show a field-level error (e.g. email already registered).
    const err = getPrismaError(txErr)
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field'
      return errors.conflict(`Duplicate value for ${target}. Please check the email or registration number.`)
    }
    if (err.code === 'P2021' || err.code === 'P2022') {
      logStudentCreateFailure('transaction.schema', txErr)
      return errorResponse(
        'SCHEMA_OUT_OF_DATE',
        'The student admission database schema is out of date. Please run the production migration and try again.',
        500
      )
    }
    if (['P1001', 'P1002', 'P1008', 'P1017'].includes(err.code ?? '')) {
      logStudentCreateFailure('transaction.database', txErr)
      return errorResponse(
        'DATABASE_UNAVAILABLE',
        'The database is temporarily unavailable. Please try again shortly.',
        503
      )
    }
    logStudentCreateFailure('transaction', txErr)
    return errors.internal()
  }
  }

  // ── Guardian linking (post-transaction) ─────────────────────────────────
  // Runs AFTER the student tx commits. Argon2 hashing inside a tx causes P2028.
  let guardianId: string | null = null
  let guardianNote: string | null = null

  if (data.guardianPhone && data.guardianFirstName) {
    try {
      const result = await linkGuardianToStudentDirect(student.id, {
        firstName: data.guardianFirstName,
        lastName: data.guardianLastName,
        phoneNumber: data.guardianPhone ?? data.emergencyContact,
        email: data.guardianEmail || undefined,
        relationship: data.guardianRelationship,
      })
      guardianId = result.guardianId
      if ((body as { phoneConfirmed?: unknown })?.phoneConfirmed === true && guardianId) await (await import('@/lib/accounts/phone-check')).markPhoneConfirmed(guardianId)
      // X02: the guardian's partner (mother / father paired by an invite) follows the new child too
      await (await import('@/lib/family/co-parents')).linkCoParents(student.id)
    } catch (guardianErr: unknown) {
      // Non-fatal: student created, guardian can be linked from profile
      logStudentCreateFailure('guardian-link', guardianErr)
      guardianNote = `Guardian account setup failed: ${getErrorMessage(guardianErr)}`
    }
  }

  // Phase D: link the parent who referred this student (before the first invoice, so a welcome discount applies).
  let referralNote: string | null = null
  if (data.referralCode?.trim()) {
    try {
      const { linkReferral } = await import('@/lib/referrals/engine')
      const r = await linkReferral({ studentId: student.id, codeOrPhone: data.referralCode, userId: session.user.id })
      if (!r.ok) referralNote = `Referral not linked: ${r.message}`
    } catch (err) {
      referralNote = `Referral not linked: ${getErrorMessage(err)}`
    }
  }

  let enrollmentId: string | null = null
  let enrollmentNote: string | null = null

  // final test X07 (branch registration): "is there room?" and the enrolment run one at a time per group, like Add to group.
  const placeStudent = async () => {
    // Phase A: a full group puts the new student on its waiting list instead.
    const chosenFull = data.classSectionId ? (await groupSeats(data.classSectionId)).full : false
    if (data.classSectionId && chosenFull) {
      try {
        await waitForGroup(student.id, data.classSectionId, session.user.id)
        enrollmentNote = 'The chosen group is full: the student was put on its waiting list.'
      } catch (err) {
        logStudentCreateFailure('enrollment', err)
        enrollmentNote = 'The chosen group is full. Add the student to a group from the Groups or Waiting List page.'
      }
    } else if (data.classSectionId) {
      try {
        const result = await ensureActiveYearEnrollment({
          studentId: student.id,
          rollNumber: data.rollNumber ?? student.registrationNumber.replace(/\//g, '-'),
          classSectionId: data.classSectionId,
          classId: data.classId,
          section: data.section,
          campusId: data.campusId,
          batchId,
          shift: data.shift,
          deliveryMode: data.deliveryMode,
        })
        enrollmentId = result?.enrollmentId ?? null
        if (enrollmentId) {
          // Same as "Add to group" (owner 2026-10-17): bill the group's current month right away (idempotent).
          try {
            const { generateMissingCycleInvoices } = await import('@/lib/groups/generate-invoices')
            await generateMissingCycleInvoices(data.classSectionId, session.user.id, student.id)
          } catch (billErr) {
            logStudentCreateFailure('first-invoice', billErr)
            enrollmentNote = 'Added to the group, but the invoice was not made: use "Generate invoices" on the group page.'
          }
        }
        if (!enrollmentId) {
          // No active/unlocked academic year — enrollment silently skipped
          enrollmentNote = 'No active academic year found. Enrollment was not created.'
        }
      } catch (enrollmentErr: unknown) {
        // Non-fatal: student created; admin can enroll manually from student profile
        logStudentCreateFailure('enrollment', enrollmentErr)
        enrollmentNote = `Enrollment skipped: ${getErrorMessage(enrollmentErr)}`
      }
    }
  }
  if (data.classSectionId) await withSeatLock(data.classSectionId, placeStudent)
  else await placeStudent()
  // 9-ج: a typed school name that is already on the list links the student to it
  await (await import('@/lib/schools/engine')).linkIfKnown(student.id)

  return createdResponse(
    {
      id: student.id,
      registrationNumber: student.registrationNumber,
      enrollmentId,
      guardianId,
      ...(enrollmentNote && { enrollmentNote }),
      ...(guardianNote && { guardianNote }),
      ...(referralNote && { referralNote }),
    },
    `Student ${data.firstName} ${data.lastName} admitted successfully`
  )
}

