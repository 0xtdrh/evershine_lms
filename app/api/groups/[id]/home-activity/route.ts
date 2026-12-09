/**
 * S639 «do it at home» in the instructor's lessons panel. GET → { off: number[], done: { [curriculumSessionId]: n },
 * sessions: [{ id, number }] (the ones with an activity) }.
 * PUT { sessionNumber, off } → switch one session's activity off / on for this group. Who manages the group's lessons.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { offSet } from '@/lib/home-activity/rules'
import { groupDoneCounts, HomeActivityError, setGroupOff } from '@/lib/home-activity/engine'

type Ctx = { params: Promise<{ id: string }> }

async function gate(id: string) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (!(await canManageGroupLessons({ id: session.user.id, role: session.user.role, campusId: session.user.campusId ?? null }, id))) return { error: errors.forbidden() }
  return { ok: true as const }
}

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { id } = await params
  const g = await gate(id)
  if ('error' in g) return g.error
  const row = await prisma.classSection.findUnique({ where: { id }, select: { homeActivityOff: true } })
  // which curriculum sessions of the group's version have an activity
  const gl = await (await import('@/lib/lms/engine')).groupLessons(id).catch(() => null)
  const withActivity = gl?.edition
    ? (await prisma.curriculumSession.findMany({ where: { editionId: gl.edition.id, NOT: { homeActivity: { equals: Prisma.DbNull } } }, select: { id: true, number: true } }))
    : []
  return successResponse({ off: [...offSet(row?.homeActivityOff)], done: await groupDoneCounts(id), sessions: withActivity })
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const g = await gate(id)
  if ('error' in g) return g.error
  const p = z.object({ sessionNumber: z.number().int().min(1).max(500), off: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await setGroupOff(id, p.data.sessionNumber, p.data.off)) } catch (e) {
    if (e instanceof HomeActivityError) return errorResponse(e.code, e.message, e.status)
    throw e
  }
}
