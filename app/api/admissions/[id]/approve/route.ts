import { duplicateMessage, findDuplicateStudents } from '@/lib/students/duplicates-server'
import { allowsCampus, loadPlaces } from '@/lib/places/server'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { nextRegistrationNumber } from '@/lib/ids/sequence'
import { auth } from '@/lib/auth'
import { hash } from '@node-rs/argon2'
import { z } from 'zod'
import { resolveBatchId } from '@/lib/batches/default-batch'
import { groupSeats, waitForGroup, withSeatLock } from '@/lib/groups/capacity'
import { sendApprovalNotification } from '@/lib/notifications'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { createYearEnrollmentForStudent } from '@/lib/academic/enrollment'
import { batchRequiresGenderSeparation, campusIsGenderCompatible, inferCampusGender } from '@/lib/academic/gender-policy'
import { checkPermission, CAMPUS_SCOPED_ROLES } from '@/lib/rbac'
import type { Role } from '@prisma/client'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }

const optionalCuid = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() === '') return undefined
  return value
}, z.string().cuid().optional())

const optionalShortText = z.preprocess((value) => {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}, z.string().max(20).optional())

const approveSchema = z.object({
  campusId: z.string().cuid('Invalid campus selection'),
  batchId: optionalCuid, // batches are off: the branch's default batch is used
  classId: optionalCuid,
  classSectionId: optionalCuid,
  section: optionalShortText,
  houseId: optionalCuid,
  // optional since 2026-10-23: empty = the registration number (same as the normal admission form)
  rollNumber: z.string().trim().max(20, 'Roll number must be 20 characters or fewer').optional(),
  admissionFee: z.coerce.number().min(0).max(1_000_000).default(0),
  courseFee: z.coerce.number().min(0).max(1_000_000).default(0),
  totalAcademicFee: z.coerce.number().min(0).max(1_000_000).default(0),
  shift: z.enum(['MORNING', 'EVENING', 'NIGHT']).default('MORNING'),
  deliveryMode: z.enum(['PHYSICAL', 'ONLINE', 'HYBRID']).default('PHYSICAL'),
})

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized · ادخل على حسابك تاني' }, { status: 401 })
    }
    const role = session.user.role as Role
    if (!checkPermission(role, 'admissions', 'approve')) {
      return NextResponse.json({ success: false, error: 'الموافقة محتاجة صلاحية «موافقة» على التسجيل — كلّم المدير (الإعدادات ← الصلاحيات).' }, { status: 403 })
    }

    const { id } = await params;
    const body = await req.json()
    const {
      campusId,
      batchId: requestedBatchId,
      classId,
      classSectionId,
      section,
      houseId,
      rollNumber,
      admissionFee,
      courseFee,
      totalAcademicFee,
      shift,
      deliveryMode,
    } = approveSchema.parse(body)

    if (totalAcademicFee < admissionFee + courseFee) {
      return NextResponse.json({ success: false, error: 'Total academic fee must be equal or greater than admission fee plus course fee · إجمالي المصاريف لازم يساوي رسوم التقديم + الكورس أو أكتر' }, { status: 400 })
    }

    const request = await prisma.admissionRequest.findUnique({ where: { id } })
    if (!request) {
      return NextResponse.json({ success: false, error: 'Request not found · الطلب مش موجود' }, { status: 404 })
    }
    if (request.status !== 'PENDING') {
      return NextResponse.json({ success: false, error: 'Request is already processed · الطلب ده خلص قبل كده' }, { status: 400 })
    }

    const batchId = await resolveBatchId(campusId, requestedBatchId)
    const batch = await prisma.batch.findUnique({ where: { id: batchId }, select: { academicLevel: true, forceGenderSeparation: true } })
    const campus = await prisma.campus.findUnique({ where: { id: campusId }, select: { name: true, code: true } })

    if (!batch || !campus) {
      return NextResponse.json({ success: false, error: 'Invalid batch or campus selection · الفرع اللي اخترته مش مظبوط' }, { status: 400 })
    }

    if (!allowsCampus(await loadPlaces(session.user), campusId)) {
      return NextResponse.json({ success: false, error: 'You can approve admissions only for your own places. · تقدر توافق على طلبات أماكنك بس.' }, { status: 403 })
    }

    // hunt 18/12: the chosen group must be an open group of the same place
    if (classSectionId) {
      const g = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { campusId: true, status: true, isActive: true, cancelledAt: true } })
      if (!g || g.campusId !== campusId) return NextResponse.json({ success: false, error: 'The group is not in this place · الجروب مش في المكان ده' }, { status: 400 })
      if (g.status !== 'ACTIVE' || !g.isActive || g.cancelledAt) return NextResponse.json({ success: false, error: 'This group is finished or cancelled · الجروب ده خلص أو اتلغى', code: 'GROUP_CLOSED' }, { status: 409 })
    }

    // S1312 (owner 18/12): the parent's mobile has an account opened online and never confirmed → call first
    const { unconfirmedAccount, phoneCheckMessage, PHONE_CHECK_CODE, markPhoneConfirmed } = await import('@/lib/accounts/phone-check')
    const phoneAcc = await unconfirmedAccount(request.guardianPhoneNumber)
    if (phoneAcc && (body as { phoneConfirmed?: unknown })?.phoneConfirmed !== true) {
      return NextResponse.json({ success: false, error: { code: PHONE_CHECK_CODE, message: phoneCheckMessage(phoneAcc.name) } }, { status: 409 })
    }
    if (phoneAcc) await markPhoneConfirmed(phoneAcc.id)

    // Duplicate-student warning (2026-11-07): the child may already be registered. The screen asks, then sends confirmNotDuplicate.
    if ((body as { confirmNotDuplicate?: unknown })?.confirmNotDuplicate !== true) {
      const dup = await findDuplicateStudents({ firstName: request.firstName, lastName: request.lastName, dateOfBirth: request.dateOfBirth, phones: [request.guardianPhoneNumber, request.phoneNumber, request.fatherPhoneNumber] })
      if (dup.length) return NextResponse.json({ success: false, error: { code: 'DUPLICATE_SUSPECT', message: duplicateMessage(dup), details: dup } }, { status: 409 })
    }

    const separationRequired = batchRequiresGenderSeparation(batch.academicLevel, batch.forceGenderSeparation)
    if (!campusIsGenderCompatible(inferCampusGender(campus), request.gender, separationRequired)) {
      return NextResponse.json({
        success: false,
        error: separationRequired
          ? 'Selected campus does not match the batch gender separation requirements for this student.'
          : 'Selected campus is not compatible with the student gender and batch requirements.'
      }, { status: 400 })
    }

    if (classId && rollNumber) {
      const existingRoll = await prisma.student.findFirst({
        where: {
          campusId,
          batchId,
          classId,
          rollNumber,
        },
        select: { id: true },
      })
      if (existingRoll) {
        return NextResponse.json({ success: false, error: 'Roll number already assigned in this class/batch · الرقم ده مع طالب تاني' }, { status: 409 })
      }
    }

    if (classSectionId && rollNumber) {
      const activeYear = await getActiveAcademicYear()
      const existingSectionRoll = activeYear
        ? await prisma.studentEnrollment.findFirst({
            where: {
              academicYearId: activeYear.id,
              classSectionId,
              rollNumber,
            },
            select: { id: true },
          })
        : null
      if (existingSectionRoll) {
        return NextResponse.json({ success: false, error: 'Roll number already assigned in this academic section · الرقم ده مع طالب تاني في الجروب' }, { status: 409 })
      }
    }

    // PRE-CALCULATE SLOW HASHES OUTSIDE TRANSACTION
    // Default password for students is derived from their registration number,
    // finalized after regNumber is generated below.
    let guardianPasswordHash = ''
    const guardianPhone = request.guardianPhoneNumber?.replace(/[\s\-]/g, '')
    if (guardianPhone && !await prisma.guardian.findUnique({ where: { phoneNumber: guardianPhone } })) {
      guardianPasswordHash = await hash(guardianPhone, ARGON2_OPTIONS)
    }

    // Registration number — fixed rule TN/YYYY/NNNN (was `<campus code>/YYYY/NNN`,
    // e.g. BC/2026/001, which broke the rule and could repeat per campus).
    const year = new Date().getFullYear()
    const regNumber = await nextRegistrationNumber()
    const finalRoll = rollNumber || regNumber.replace(/\//g, '-')
    const passwordHash = await hash(regNumber.replace(/\//g, ''), ARGON2_OPTIONS)

    // Use Prisma Transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark Request as Approved — only if it is STILL pending (night hunt 7/12: two clicks on «approve» at the same
      // moment both passed the check above and made the student twice)
      const claimed = await tx.admissionRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          reviewedBy: session.user.id,
          admissionFee,
          requestedCourseFee: courseFee,
          totalAcademicFee,
        }
      })
      if (claimed.count !== 1) throw new AlreadyHandled()

      // 2. Create User
      let studentEmailToUse = request.email || `${regNumber.replace(/\//g, '').toLowerCase()}@students.technova.local`
      const existingStudentUser = await tx.user.findUnique({ where: { email: studentEmailToUse } })
      
      if (existingStudentUser) {
        studentEmailToUse = `${regNumber.replace(/\//g, '').toLowerCase()}.${Date.now()}@students.technova.local`
      }

      const user = await tx.user.create({
        data: {
          email: studentEmailToUse,
          passwordHash,
          role: 'STUDENT',
          isActive: true
        }
      })

      // 3. Handle Guardian mapping
      let guardianId = null
      if (guardianPhone && request.guardianFirstName) {
        const existingGuardian = await tx.guardian.findUnique({
          where: { phoneNumber: guardianPhone }
        })
        
        if (existingGuardian) {
          guardianId = existingGuardian.id
        } else {
          let targetEmail = request.guardianEmail || `guardian_${guardianPhone}@technova.local`
          let guardianUser = await tx.user.findUnique({ where: { email: targetEmail } })
          if (guardianUser && (!['GUARDIAN', 'PARENT'].includes(guardianUser.role) || (await tx.guardian.findUnique({ where: { userId: guardianUser.id }, select: { id: true } })))) {
            targetEmail = `guardian_${guardianPhone}@technova.local`
            guardianUser = await tx.user.findUnique({ where: { email: targetEmail } })
            if (guardianUser && (await tx.guardian.findUnique({ where: { userId: guardianUser.id }, select: { id: true } }))) {
              targetEmail = `guardian_${guardianPhone}_${Date.now()}@technova.local`
              guardianUser = null
            }
          }

          if (!guardianUser) {
            guardianUser = await tx.user.create({
              data: {
                email: targetEmail,
                passwordHash: guardianPasswordHash,
                role: 'GUARDIAN',
                isActive: true
              }
            })
          }
          
          const newGuardian = await tx.guardian.create({
            data: {
              userId: guardianUser.id,
              firstName: request.guardianFirstName,
              lastName: request.guardianLastName || '',
              phoneNumber: guardianPhone,
              email: request.guardianEmail,
              relationship: request.guardianRelationship || 'Guardian'
            }
          })
          guardianId = newGuardian.id
        }
      }

      // 4. Create Student Profile — copy ALL admission fields so no data is lost
      const student = await tx.student.create({
        data: {
          userId: user.id,
          registrationNumber: regNumber,
          admissionNumber: regNumber,

          // ── Identity ────────────────────────────────────────────────────
          firstName:    request.firstName,
          lastName:     request.lastName,
          fullNameAr:   request.fullNameAr,
          fullNameEn:   request.fullNameEn ?? null,
          fatherName:   request.fatherName,
          motherName:   request.motherName ?? null,
          dateOfBirth:  request.dateOfBirth,
          gender:       request.gender,
          bloodGroup:   request.bloodGroup ?? null,
          nationality:  request.nationality,

          // ── Contact ─────────────────────────────────────────────────────
          address:          request.address,
          city:             request.city,
          phoneNumber:      request.phoneNumber,
          emergencyContact: request.emergencyContact,
          email:            request.email ?? null,

          // ── Parent / family extended ─────────────────────────────────────
          fatherPhoneNumber: request.fatherPhoneNumber ?? null,
          fatherOccupation:  request.fatherOccupation ?? null,
          motherPhoneNumber: request.motherPhoneNumber ?? null,
          motherOccupation:  request.motherOccupation ?? null,
          parentStatus:      request.parentStatus ?? 'BOTH_ALIVE',

          // ── School & prior background ─────────────────────────────────────
          schoolName:                 request.schoolName ?? null,
          regularSchoolGrade:         request.regularSchoolGrade ?? null,
          priorProgrammingExperience: request.priorProgrammingExperience ?? null,

          // ── Medical note (optional) ────────────────────────────────────────
          medicalNotes: request.medicalNotes ?? null,

          // ── Sibling ──────────────────────────────────────────────────────
          hasSiblingAtAcademy: request.hasSiblingAtAcademy,
          siblingName:         request.siblingName ?? null,
          siblingClass:        request.siblingClass ?? null,

          // ── Academic placement (admin assigned) ──────────────────────────
          campusId,
          batchId,
          classId:          classId ?? undefined,
          section:          section ?? undefined,
          houseId:          undefined, // houses are switched off
          rollNumber: finalRoll,
          shift,
          deliveryMode,
          totalFeeAmount: totalAcademicFee,
          dueAmount:        totalAcademicFee,
          academicYear:     `${year}-${year + 1}`,

          // ── Referral ─────────────────────────────────────────────────────
          sourceOfInfo:      request.sourceOfInfo ?? null,

          // ── Documents ────────────────────────────────────────────────────
          profilePicture:    request.passportPhotoUrl ?? null,
          idCardQRCode:      `TN-QR-${regNumber.replace(/\//g, '-')}`,

          // ── Relationships ────────────────────────────────────────────────
          guardians: guardianId ? { connect: { id: guardianId } } : undefined,
        },
      })

      // 5. Audit Log
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'APPROVE',
          entityType: 'Admission',
          entityId: id,
          changes: {
            regNumber,
            studentName: `${request.firstName} ${request.lastName}`,
            assignedBatchId: batchId,
            assignedClassId: classId
          }
        }
      })

      return student
    }, {
      maxWait: 10000, // 10 seconds
      timeout: 20000 // 20 seconds
    })

    // Yearly enrollment (after transaction commits)
    try {
      const activeYear = await getActiveAcademicYear()
      let resolvedSectionId = classSectionId
      if (!resolvedSectionId && classId) {
        const cls = await prisma.class.findUnique({ where: { id: classId } })
        const shiftRow = await prisma.shift.findUnique({ where: { code: shift } })
        if (cls && shiftRow) {
          const sectionRow = await prisma.classSection.findFirst({
            where: {
              campusId,
              batchId,
              shiftId: shiftRow.id,
              className: `Class ${cls.grade}`,
              sectionName: section ?? cls.section ?? 'A',
            },
          })
          resolvedSectionId = sectionRow?.id
        }
      }
      // Phase D: referral typed on the application (before the first invoice → welcome discount applies).
      if (request.referralCode) {
        const { linkReferral } = await import('@/lib/referrals/engine')
        const ref = await linkReferral({ studentId: result.id, codeOrPhone: request.referralCode, userId: session.user.id }).catch(() => null)
        if (ref && !ref.ok) console.warn('[ADMISSIONS_APPROVE] referral not linked:', ref.message)
      }
      // Six phases 1-a: an enrolment code typed on the website becomes an approved discount (before the first invoice).
      if (request.signupCode) {
        const { applyCodeToStudent } = await import('@/lib/site/codes-store')
        await applyCodeToStudent(request.signupCode, result.id, resolvedSectionId ?? null, session.user.id).catch((e) => console.warn('[ADMISSIONS_APPROVE] code not applied:', e))
      }
      // final test X07 (branch registration): the room check and the enrolment run one at a time per group.
      const placeStudent = async () => {
        // Phase A: a full group puts the student on its waiting list instead.
        if (resolvedSectionId && (await groupSeats(resolvedSectionId)).full) {
          await waitForGroup(result.id, resolvedSectionId, session.user.id)
        } else if (activeYear && resolvedSectionId) {
          await createYearEnrollmentForStudent({
            studentId: result.id,
            academicYearId: activeYear.id,
            classSectionId: resolvedSectionId,
            rollNumber: finalRoll,
            deliveryMode,
          })
          // Same as "Add to group" (owner 2026-10-17): bill the group's current month right away (idempotent).
          try {
            const { generateMissingCycleInvoices } = await import('@/lib/groups/generate-invoices')
            await generateMissingCycleInvoices(resolvedSectionId, session.user.id, result.id)
          } catch (billErr) {
            console.error('[ADMISSIONS_APPROVE] first invoice', billErr)
          }
        }
      }
      if (resolvedSectionId) await withSeatLock(resolvedSectionId, placeStudent)
      else await placeStudent()
    } catch (enrollmentErr) {
      console.error('[ADMISSIONS_APPROVE] enrollment', enrollmentErr)
    }

    // Send Approval Notification with credentials
    if (result.email) {
      await sendApprovalNotification(result.email, `${result.firstName} ${result.lastName}`, result.registrationNumber)
    } else if (request.guardianEmail) {
      await sendApprovalNotification(request.guardianEmail, `${result.firstName} ${result.lastName}`, result.registrationNumber)
    }

    // In-app welcome notification — first thing the student sees on login.
    // Placed outside the transaction: the student User is committed, so this
    // cannot leave an orphaned notification if it fails.
    try {
      await prisma.notification.create({
        data: {
          userId: result.userId,
          title: '🎉 Welcome to TechNova!',
          // 2026-10-24: the template text told people to sign in with their CNIC as the password (wrong: the branch gives a temporary password)
          message: `Your admission has been approved. Registration No: ${result.registrationNumber}. Sign in with this registration number and the temporary password the branch gives you.`,
          titleAr: '🎉 أهلاً بيك في TechNova!',
          messageAr: `التسجيل اتقبل. رقم القيد: ${result.registrationNumber}. ادخل برقم القيد والباسورد المؤقت اللي هياخده ولي الأمر من الفرع.`,
          type: 'ADMISSION_APPROVED',
          relatedId: id,
          isRead: false,
        },
      })
    } catch (notifErr) {
      // Non-fatal: student data is committed. Notification failure is logged only.
      console.error('[ADMISSIONS_APPROVE] in-app notification failed:', notifErr)
    }

    // 9-ج: the typed school name links to the school list when it matches
    await (await import('@/lib/schools/engine')).linkIfKnown(result.id)

    return NextResponse.json({
      success: true,
      data: result,
      message: 'Admission approved and student profile created successfully'
    })
  } catch (error) {
    if (error instanceof AlreadyHandled) return NextResponse.json({ success: false, error: 'Request is already processed · الطلب ده اتعمل قبل كده' }, { status: 409 })
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: error.errors[0]?.message ?? 'Validation failed',
            details: error.errors.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          },
        },
        { status: 400 }
      )
    }
    console.error('[ADMISSIONS_APPROVE]', error)
    return NextResponse.json({ success: false, error: 'Failed to approve admission · الموافقة مااتسجّلتش، جرّب تاني' }, { status: 500 })
  }
}

class AlreadyHandled extends Error {}
