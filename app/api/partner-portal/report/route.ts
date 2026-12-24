/**
 * Partners B3: the body's reports. GET ?month=YYYY-MM(&kind=impact) — the month's report, or the term «impact» report
 * (the last 4 months). Numbers only: never money, never a family's data. Manager + viewer (the coordinator has the day-to-day).
 */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog, viewerGroups } from '@/lib/partner-portal/server'
import { impactReport, monthReport } from '@/lib/partner-portal/growth'
import { demoReport } from '@/lib/partner-portal/demo'
import { teaches } from '@/lib/partner-portal/rules'
import { prisma } from '@/lib/prisma'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const q = request.nextUrl.searchParams
  const impact = q.get('kind') === 'impact'
  if (ctx.demo) return successResponse(demoReport(ctx.demo, impact))
  // schools part ج: a class teacher's report counts only the classes given to him
  const only = await viewerGroups(ctx)
  const data = impact ? await impactReport(ctx.partnerId, q.get('month'), only) : await monthReport(ctx.partnerId, q.get('month'), only)
  if (!data) return refuse('NOT_FOUND', 'Choose a month · اختار شهر', 404)
  await portalLog(ctx, impact ? 'REPORT_IMPACT' : 'REPORT', q.get('month'))
  // S2405: the printed report (PDF) carries the partner's logo beside ours when it has one
  const logo = (await (await import('@/lib/partners/settings')).partnerPrefs(ctx.partnerId)).branding.reports ? await prisma.partnerLogo.findUnique({ where: { partnerId: ctx.partnerId }, select: { updatedAt: true } }) : null
  return successResponse({ ...data, logo: logo ? `/api/public/partner-logo/${ctx.partnerId}?v=${logo.updatedAt.getTime()}` : null })
}
