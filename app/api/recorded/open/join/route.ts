/** 9-ب: POST { studentId, levelId } — the student (own) or the parent opens a free open course: enrolled now, no invoice. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { joinOpenCourse } from '@/lib/recorded/open'
import { recordedError } from '@/lib/recorded/http'

const body = z.object({ studentId: z.string().min(1).max(40), levelId: z.string().min(1).max(40) })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const role = session.user.role
  let mine = false
  if (role === 'STUDENT') mine = !!(await prisma.student.findFirst({ where: { id: p.data.studentId, userId: session.user.id }, select: { id: true } }))
  else if (role === 'PARENT' || role === 'GUARDIAN') mine = (await getChildrenForGuardianUser(session.user.id, 'LEARNING')).some((k) => k.id === p.data.studentId)
  if (!mine) return errors.forbidden()
  try { return successResponse(await joinOpenCourse(p.data.studentId, p.data.levelId)) } catch (e) { return recordedError(e) }
}
