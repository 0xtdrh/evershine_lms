/** 3-أ: the quality of the sessions. GET ?days&campusId · POST = decide an addition / «I saw the sessions without a plan» · PUT = settings. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { keepAddition, qualitySettings, saveQualitySettings } from '@/lib/lesson-plan/engine'
import { noPlanSeen, qualityBoard, qualityScope } from '@/lib/lesson-plan/quality'
import { qualitySettingsSchema } from '@/lib/lesson-plan/rules'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
const who = (s: { user: { id: string; role?: unknown } }) => ({ id: s.user.id, role: String(s.user.role) })

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const sp = request.nextUrl.searchParams, scope = await qualityScope(who(session), sp.get('campusId'))
  if (!scope) return errors.forbidden()
  try {
    const board = await qualityBoard(who(session), scope, Number(sp.get('days')) || 30)
    return successResponse({ ...board, ...(board.canDecide ? { settings: await qualitySettings() } : {}) })
  } catch (e) { return liveFail(e) }
}
export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const v = z.union([z.object({ addition: z.string().max(40), keep: z.boolean() }), z.object({ noPlanSeen: z.literal(true) })]).safeParse(await request.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const denied = requirePermission(session.user.role, 'lesson_quality', 'addition' in v.data ? 'update' : 'read')
  if (denied) return denied
  try {
    if ('addition' in v.data) return successResponse(await keepAddition(v.data.addition, v.data.keep))
    await noPlanSeen(who(session)); return successResponse({ ok: true })
  } catch (e) { return liveFail(e) }
}
export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'lesson_quality', 'update')
  if (denied) return denied
  const v = qualitySettingsSchema.safeParse(await request.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  return successResponse(await saveQualitySettings(v.data, session.user.id))
}
