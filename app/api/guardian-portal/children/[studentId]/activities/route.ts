/**
 * S75 reports (owner 29/11): GET — a child's interactive activities (videos, HTML lesson files, H5P) with the score and
 * each question's answer. Parents (and the student himself). Off while the lms module is off or learning is switched off
 * for this parent (X13).
 */

import { successResponse } from '@/lib/api-response'
import { portalLessonViewer } from '@/lib/lms/api'
import { prisma } from '@/lib/prisma'
import { studentActivities } from '@/lib/reports/activities'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params
  const { v, err } = await portalLessonViewer(studentId)
  if (err) return err
  const groups = (await prisma.studentEnrollment.findMany({ where: { studentId: v!.studentId }, select: { classSectionId: true } })).map((e) => e.classSectionId)
  return successResponse(await studentActivities(v!.studentId, groups))
}
