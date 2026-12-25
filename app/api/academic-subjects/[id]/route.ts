/**
 * GET   /api/academic-subjects/[id]  — view a course, with its track and levels
 * PATCH /api/academic-subjects/[id]  — update a course, including its trackId
 */

import { NextRequest } from 'next/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import type { Role } from '@prisma/client'

const updateSubjectSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().max(SHORT_MAX, SHORT_TOO_LONG).optional().nullable(),
  isActive: z.boolean().optional(),
  trackId: z.string().min(1).optional().nullable(),
})

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'subject_offerings', 'read')
  if (denied) return denied

  const { id } = await params
  const subject = await prisma.academicSubject.findUnique({
    where: { id },
    include: {
      track: { select: { id: true, name: true } },
      levels: { orderBy: { order: 'asc' } },
    },
  })
  if (!subject) return errors.notFound('Course')

  return successResponse(subject)
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'subject_offerings', 'update')
  if (denied) return denied

  const { id } = await params
  const existing = await prisma.academicSubject.findUnique({ where: { id } })
  if (!existing) return errors.notFound('Course')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = updateSubjectSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  if (parsed.data.trackId) {
    const track = await prisma.track.findUnique({ where: { id: parsed.data.trackId }, select: { id: true } })
    if (!track) return errors.notFound('Track')
  }

  const subject = await prisma.academicSubject.update({
    where: { id },
    data: parsed.data,
    include: { track: { select: { id: true, name: true } } },
  })

  return successResponse(subject)
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'subject_offerings', 'delete')
  if (denied) return denied

  const { id } = await params
  const existing = await prisma.academicSubject.findUnique({
    where: { id },
    include: { _count: { select: { levels: true, offerings: true } } },
  })
  if (!existing) return errors.notFound('Course')

  if (existing._count.levels > 0) {
    return errors.conflict('Cannot delete a course that still has levels — delete its levels first')
  }
  if (existing._count.offerings > 0) {
    return errors.conflict('Cannot delete a course that is currently offered to a group')
  }
  // hunt 8/12 (bad scenario): these keep only the course id — deleting it would hide them from every screen
  const used = (await Promise.all([
    prisma.question.count({ where: { subjectId: id } }).then((n) => [n, 'question bank', 'بنك الأسئلة'] as const),
    prisma.courseSkill.count({ where: { subjectId: id } }).then((n) => [n, 'skills', 'المهارات'] as const),
    prisma.certificate.count({ where: { subjectId: id } }).then((n) => [n, 'certificates', 'شهادات'] as const),
    prisma.studentLevelResult.count({ where: { subjectId: id } }).then((n) => [n, 'level results', 'نتايج مستويات'] as const),
    prisma.waitingListEntry.count({ where: { subjectId: id } }).then((n) => [n, 'waiting list', 'قايمة الانتظار'] as const),
  ])).filter(([n]) => n > 0)
  if (used.length) {
    return errors.conflict(`This course is used by: ${used.map(([n, en]) => `${en} (${n})`).join(', ')} — switch it off instead of deleting it · الكورس ده مستخدم في: ${used.map(([n, , ar]) => `${ar} (${n})`).join('، ')} — اقفله بدل ما تمسحه`)
  }

  await prisma.academicSubject.delete({ where: { id } })

  return successResponse({ id, deleted: true })
}
