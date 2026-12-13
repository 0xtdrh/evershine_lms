/**
 * Incomplete group at month end (owner 13/12, docs/design-incomplete-groups.md).
 * GET  ?campusId= — early alert: running groups whose answers leave the next month short + the settings (group_gathering:read, places)
 * POST { offerId, take } — staff write down a family's answer from a phone call (group_gathering:update, the group's place)
 * PUT  the settings (platform_settings:update, like the other group policies)
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { canSeeGroup } from '@/lib/places/server'
import { answerOffer, atRiskGroups, GatherError, gatherSettings, saveGatherSettings } from '@/lib/groups/gathering'
import { gatherSettingsSchema } from '@/lib/groups/gathering-rules'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'group_gathering', 'read')
  if (denied) return denied
  const [risk, settings] = await Promise.all([atRiskGroups(session.user, req.nextUrl.searchParams.get('campusId')), gatherSettings()])
  return successResponse({ risk, settings })
}

const answer = z.object({ offerId: z.string().min(5).max(40), take: z.boolean() })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'group_gathering', 'update')
  if (denied) return denied
  const parsed = answer.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const offer = await prisma.gatherOffer.findUnique({ where: { id: parsed.data.offerId }, select: { groupId: true } })
  if (!offer || !(await canSeeGroup(session.user, offer.groupId))) return errors.notFound('Offer')
  try {
    return successResponse(await answerOffer({ ...parsed.data, userId: session.user.id, students: null }))
  } catch (e) {
    if (e instanceof GatherError) return errorResponse(e.code, e.message, e.status)
    console.error('[GATHERING_ANSWER]', e)
    return errors.internal()
  }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'platform_settings', 'update')
  if (denied) return denied
  const parsed = gatherSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  await saveGatherSettings(parsed.data, session.user.id)
  return successResponse(parsed.data)
}
