/**
 * GET  /api/partner-portal/today — partners B1: today's sessions as they happen.
 * POST { groupId, headcount } — a LICENSED programme only: the partner's coordinator records that today's session happened.
 */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalToday, recordLicenceSession } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'
import { teaches } from '@/lib/partner-portal/rules'

const WHY: Record<string, [string, number]> = {
  FORBIDDEN: ['Your account only reads · حسابك قراءة بس', 403],
  NOT_FOUND: ['Group not found · الجروب مش موجود', 404],
  NOT_LICENCE: ['Our instructor records this session · الحصة دي بيسجّلها مدرب TechNova', 400],
  NO_SESSION_TODAY: ['This group has no session today · الجروب ده مالوش حصة النهارده', 400],
  ALREADY: ['Today is already recorded · النهارده اتسجّل قبل كده', 409],
}

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  await portalLog(ctx, 'TODAY')
  return successResponse(await portalToday(ctx))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  const body = (await request.json().catch(() => null)) as { groupId?: unknown; headcount?: unknown } | null
  const r = await recordLicenceSession(ctx, String(body?.groupId ?? ''), body?.headcount == null || body.headcount === '' ? null : Number(body.headcount))
  if (!r.ok) { const [m, s] = WHY[(r as { code: string }).code] ?? WHY.FORBIDDEN; return refuse((r as { code: string }).code, m, s) }
  await portalLog(ctx, 'RECORD_SESSION', String(body?.groupId ?? ''))
  return successResponse({ ok: true }, 'Recorded · اتسجّلت')
}
