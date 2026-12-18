/**
 * GET  /api/groups  — list groups with full context (course, level, track,
 *                      campus, teacher, student count, dates, schedule).
 *                      Campus-scoped: BRANCH_MANAGER/SECRETARY only see their
 *                      own campus; SUPER_ADMIN/ADMIN see all or filter via
 *                      ?campusId=.
 * POST /api/groups  — create a group under a specific level.
 */

import { allowsCampus, groupWhere, loadPlaces, requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { resolveBatchId } from '@/lib/batches/default-batch'
import { resolveShiftId } from '@/lib/shifts/default-shift'
import { prisma } from '@/lib/prisma'
import { estimateGroupEndsMany } from '@/lib/groups/end-estimates'
import { errors, errorResponse, successResponse, createdResponse } from '@/lib/api-response'
import { isLevelOfferedIn } from '@/lib/delivery/catalog'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import type { Role } from '@prisma/client'
import { pickGroupInstructorOffering } from '@/lib/groups/instructor'

function computeDisplayStatus(status: string, startDate: Date | null): 'COMPLETED' | 'UPCOMING' | 'ACTIVE' {
  if (status === 'COMPLETED') return 'COMPLETED'
  if (!startDate || startDate.getTime() > Date.now()) return 'UPCOMING'
  return 'ACTIVE'
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'class_sections', 'read')
  if (denied) return denied

  const { searchParams } = new URL(request.url)
  const requestedCampusId = searchParams.get('campusId')
  // M0: the places this person may see (narrowed by the page / header filter)
  const places = await requestPlaces(session.user, requestedCampusId)
  const activeYearId = (await getActiveAcademicYear())?.id

  const groups = await prisma.classSection.findMany({
    // a02 M3: a One-to-One never shows as a group; pick lists that need it ask ?kind=ALL
    where: { isActive: true, ...(searchParams.get('kind') === 'ALL' ? {} : { kind: 'GROUP' }), ...groupWhere(places) },
    orderBy: [{ status: 'asc' }, { startDate: 'asc' }],
    include: {
      campus: { select: { id: true, name: true } },
      level: {
        select: {
          id: true,
          name: true,
          numberOfMonths: true,
          numberOfSessions: true,
          pricingType: true,
          subject: { select: { id: true, name: true, track: { select: { id: true, name: true } } } },
        },
      },
      subjectOfferings: {
        select: {
          subjectId: true,
          academicYearId: true,
          teacherId: true,
          createdAt: true,
          teacher: { select: { id: true, firstName: true, lastName: true } },
        },
      },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
    },
  })

  const ends = await estimateGroupEndsMany(groups)
  const shaped = groups.map((g) => ({
    id: g.id,
    label: `${g.className} ${g.sectionName}`.trim(),
    campus: g.campus,
    course: g.level?.subject ? { id: g.level.subject.id, name: g.level.subject.name } : null,
    track: g.level?.subject.track ?? null,
    level: g.level ? { id: g.level.id, name: g.level.name, numberOfMonths: g.level.numberOfMonths, numberOfSessions: g.level.numberOfSessions } : null,
    teacher: (() => {
      const t = pickGroupInstructorOffering(g.subjectOfferings, g.level?.subject?.id, activeYearId)?.teacher
      return t ? { id: t.id, name: `${t.firstName} ${t.lastName}` } : null
    })(),
    studentCount: g._count.enrollments,
    maxStudents: g.maxStudents,
    startDate: g.startDate,
    expectedEndDate: g.expectedEndDate,
    scheduleSlots: g.scheduleSlots,
    status: g.status,
    displayStatus: computeDisplayStatus(g.status, g.startDate),
    ends: ends.get(g.id),
  }))

  return successResponse(shaped)
}

const createGroupSchema = z.object({
  campusId: z.string().min(1),
  /** Batches are switched off: ignored unless an old screen sends one (lib/batches/default-batch.ts). */
  batchId: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional().nullable()),
  /** Session shift is switched off: picked from the group's time (lib/shifts/default-shift.ts). */
  shiftId: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional().nullable()),
  className: z.string().min(1).max(50),
  sectionName: z.string().min(1).max(10),
  levelId: z.string().min(1).optional().nullable(),
  startDate: z.string().datetime().optional().nullable(),
  requireFullPaymentToStart: z.boolean().optional(),
  partialPaymentCounts: z.boolean().optional(),
  installmentsAllowed: z.boolean().optional(),
  maxStudents: z.number().int().min(1).max(500).nullable().optional(),
  unnamedHeadcount: z.number().int().min(1).max(500).nullable().optional(),
})

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'class_sections', 'create')
  if (denied) return denied

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = createGroupSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // Branch-scoped roles can only create groups in their own campus, no matter
  // what campusId the client sent — this mirrors the read-side scoping.
  // M0: a group can be made only in one of the person's places
  if (!allowsCampus(await loadPlaces(session.user), parsed.data.campusId)) return errors.forbidden('You can only create groups in your own places')
  const effectiveCampusId = parsed.data.campusId
  // partners B1: a NEW partner's place opens no group before its check is finished (old partners are never held)
  const notReady = await (await import('@/lib/partner-portal/staff')).groupOpenProblem(effectiveCampusId)
  if (notReady) return errorResponse('PARTNER_NOT_READY', `${notReady.en} · ${notReady.ar}`, 409)
  // partners B2: the owner stopped new groups at this partner (its money is late for long)
  if (await (await import('@/lib/partner-portal/money')).newGroupsStopped(effectiveCampusId)) return errorResponse('PARTNER_LATE', 'New groups are stopped at this partner until its statement is paid (partner page → Statements) · الجروبات الجديدة موقوفة عند الشريك ده لحد ما يدفع الكشف (صفحة الشريك ← كشوف الحساب)', 409)
  // S1328: never a new group in a closed place or on a retired level / course / track
  {
    const place = await prisma.campus.findUnique({ where: { id: effectiveCampusId }, select: { isActive: true } })
    if (!place?.isActive) return errorResponse('PLACE_CLOSED', 'This place is closed · المكان ده مقفول', 409)
    if (parsed.data.levelId) {
      const lv = await prisma.level.findUnique({ where: { id: parsed.data.levelId }, select: { isActive: true, subject: { select: { isActive: true, track: { select: { isActive: true } } } } } })
      if (!lv || !lv.isActive || lv.subject?.isActive === false || lv.subject?.track?.isActive === false) return errorResponse('LEVEL_CLOSED', 'This level (or its course / track) is no longer offered · المستوى ده (أو الكورس / المسار بتاعه) مبقاش متاح', 409)
    }
  }
  // a02: a level limited to some places cannot have a group elsewhere
  if (parsed.data.levelId && !(await isLevelOfferedIn(parsed.data.levelId, effectiveCampusId))) {
    return errorResponse('NOT_OFFERED', 'This level is not offered in this place (Course Structure → where offered) · المستوى ده مش متاح في المكان ده (هيكل الكورسات ← متاح فين)', 409)
  }

  // End dates are estimated live from sessions + schedule (lib/groups/end-estimates.ts);
  // expectedEndDate is no longer written.

  const activeYear = await getActiveAcademicYear()
  if (!activeYear) return errors.conflict('No active academic year is set')

  const batchId = await resolveBatchId(effectiveCampusId, parsed.data.batchId)
  const shiftId = await resolveShiftId(parsed.data.shiftId)

  // Same branch + name + section already exists -> clear 409
  // (the unique-constraint error used to surface as an empty 500).
  const clash = await prisma.classSection.findFirst({
    where: {
      campusId: effectiveCampusId,
      className: parsed.data.className,
      sectionName: parsed.data.sectionName,
    },
    select: { id: true },
  })
  if (clash) return errors.conflict('A group with this name and section already exists in this branch. Choose another name or section.')

  const group = await prisma.classSection.create({
    data: {
      campusId: effectiveCampusId,
      batchId,
      shiftId,
      className: parsed.data.className,
      sectionName: parsed.data.sectionName,
      levelId: parsed.data.levelId ?? null,
      startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : null,
      requireFullPaymentToStart: parsed.data.requireFullPaymentToStart ?? false,
      partialPaymentCounts: parsed.data.partialPaymentCounts ?? false,
      installmentsAllowed: parsed.data.installmentsAllowed ?? false,
      maxStudents: parsed.data.maxStudents ?? null,
      unnamedHeadcount: parsed.data.unnamedHeadcount ?? null,
    },
  })

  // S425: families waiting for this level at these days / time hear about it at once (never blocks the save)
  await (await import('@/lib/register/wish-engine')).matchWishes({ groupId: group.id }).catch((e) => console.warn('[WISH_MATCH]', e))

  return createdResponse(group, 'Group created successfully')
}
