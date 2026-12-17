/**
 * Partners B2-b: the portal's «requests» screen.
 * GET  — what the body asked, problems at its place, what it may ask.
 * POST { action: 'cancel', groupId, day, text } | { action: 'daysOff', from, to, name } | { action: 'issue', topic, text, groupId? }
 *      | { action: 'solve', id, note? } | { action: 'mark', groupId, ok, note? }   (manager + coordinator; never a viewer / a staff look)
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { outcome } from '@/lib/partners/http'
import { askCancel, askDaysOff, askTeacherOff, markSession, partnerIssue, portalOps, solveIssue } from '@/lib/partner-portal/ops'
import { demoOps } from '@/lib/partner-portal/demo'
import { teaches } from '@/lib/partner-portal/rules'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  if (ctx.demo) return successResponse(demoOps(ctx.demo))
  await portalLog(ctx, 'REQUESTS')
  return successResponse(await portalOps(ctx))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview) return refuse('PREVIEW', 'A look only · معاينة بس')
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const limited = await rateLimit(`pp-ops:${ctx.userId}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  switch (b.action) {
    case 'cancel': return outcome(await askCancel(ctx, b.groupId, b.day, b.text), 'Sent · اتبعت')
    case 'daysOff': return outcome(await askDaysOff(ctx, b.from, b.to, b.name), 'Sent · اتبعت')
    case 'issue': return outcome(await partnerIssue(ctx, b.topic, b.text, b.groupId), 'Sent · اتبعت')
    case 'teacherOff': return outcome(await askTeacherOff(ctx, b.groupId, b.day, b.option, b.text), 'Sent · اتبعت')
    case 'solve': return outcome(await solveIssue(ctx, b.id, b.note), 'Saved · اتحفظ')
    case 'mark': return outcome(await markSession(ctx, b.groupId, b.ok, b.note), 'Saved · اتحفظ')
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
