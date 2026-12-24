/**
 * GET /api/partner-portal/timetable — S2408 (owner 24/12 «قبل الاطلاق»): the term's sessions of the partner's groups
 * (a class teacher: only his classes), on their real dates (holidays, temporary times, cancellations, makeups).
 * ?format=ics → a calendar file for the phone / Outlook. JSON for the screen + the printed PDF (browser print, both logos).
 * Never: instructors, money, children's names.
 */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { scope } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'
import { teaches } from '@/lib/partner-portal/rules'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { buildIcs } from '@/lib/calendar/ics'
import { groupsOccurrences } from '@/lib/schedule/group-occurrences'
import { partnerPrefs } from '@/lib/partners/settings'
import { termRange } from '@/lib/partners/settings-rules'
import { sessionOfLabelIn } from '@/lib/groups/session-label'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const prefs = await partnerPrefs(ctx.partnerId)
  const { from, to } = termRange(cairoToday(), prefs.reports.termEndMonths)
  const s = ctx.demo ? null : await scope(ctx)
  const groups = s ? await prisma.classSection.findMany({ where: { ...s.groupWhere, status: 'ACTIVE', kind: { not: 'RECORDED' } }, select: { id: true } }) : []
  const sessions = await groupsOccurrences(groups.map((g) => g.id), from, to)
  const placeName = new Map((s?.places ?? []).map((p) => [p.id, p.name]))
  const rows = sessions.filter((x) => x.status !== 'HELD' && x.status !== 'MISSING').map((x) => ({
    groupId: x.groupId, group: x.group, course: x.course, level: x.level, place: placeName.get(x.placeId) ?? '',
    date: x.date, time: x.time, minutes: x.minutes, cancelled: x.status === 'CANCELLED',
    session: x.isExtra ? null : x.sessionNumber, total: x.totalSessions, extra: x.isExtra, online: x.mode === 'ONLINE',
  }))
  await portalLog(ctx, 'TIMETABLE', request.nextUrl.searchParams.get('format') ?? 'view')
  if (request.nextUrl.searchParams.get('format') === 'ics') {
    const ics = buildIcs(`TechNova · ${ctx.partnerName}`, rows.map((r) => ({
      uid: `${r.groupId}-${r.date}-${r.time.replace(':', '')}`, date: r.date, time: r.time, minutes: r.minutes,
      title: `${r.group}${r.course ? ` · ${r.course}` : ''}`,
      description: [r.extra ? 'حصة تعويض' : r.session ? sessionOfLabelIn('ar', r.session, r.total) : '', r.online ? 'أونلاين' : ''].filter(Boolean).join(' · ') || undefined,
      location: r.place || undefined, cancelled: r.cancelled,
    })))
    return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="technova-term.ics"', 'Cache-Control': 'no-store' } })
  }
  const logo = prefs.branding.reports ? await prisma.partnerLogo.findUnique({ where: { partnerId: ctx.partnerId }, select: { updatedAt: true } }) : null
  return successResponse({ partner: ctx.partnerName, from, to, sessions: rows, logo: logo ? `/api/public/partner-logo/${ctx.partnerId}?v=${logo.updatedAt.getTime()}` : null })
}
