/** S2684 goals per job. GET ?month = the board + the goals (team_rankings:read) · PUT = Super Admin / team_rankings:export holders write them. */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { cairoToday } from '@/lib/dates/cairo'
import { staffFail } from '@/lib/staff/http'
import { goals, goalsBoard, saveGoals } from '@/lib/staff/goals'
import { goalsSchema } from '@/lib/staff/goals-rules'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'team_rankings', 'read')
  if (denied) return denied
  const now = cairoToday().slice(0, 7), ym = req.nextUrl.searchParams.get('month') ?? now
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(ym) || ym > now) return errors.badRequest('Choose a month that started · اختار شهر بدأ')
  try { return successResponse({ goals: await goals(), rows: await goalsBoard({ id: session.user.id, role: session.user.role as string }, ym) }) } catch (e) { return staffFail(e) }
}
export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'platform_settings', 'update')
  if (denied) return denied
  const v = goalsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  await saveGoals(v.data, session.user.id)
  return successResponse(v.data)
}
