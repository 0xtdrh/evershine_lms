/**
 * GET /api/public/calendar/<guardianId>.<signature>.ics — a family's coming sessions (8 weeks) for the phone's calendar
 * (fix batch 22/12, S641). No sign-in: the phone fetches it by itself every few hours, so the link carries a signature
 * (lib/calendar/ics.ts). Only first names, the course and the times — never money, phones or the instructor.
 */
import { prisma } from '@/lib/prisma'
import { signingSecret } from '@/lib/security/secret'
import { buildIcs, readCalendarToken, type IcsEvent } from '@/lib/calendar/ics'
import { studentUpcomingSessions } from '@/lib/schedule/student-upcoming'
import { sessionOfLabelIn } from '@/lib/groups/session-label'
import { rateLimit, requestIp, MINUTE } from '@/lib/rate-limit-db'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = decodeURIComponent((await params).token)
  if (!(await rateLimit(`ics:${requestIp(request)}`, 30, MINUTE)).ok) return new Response('Too many requests', { status: 429 })
  const guardianId = readCalendarToken(token, signingSecret())
  if (!guardianId) return new Response('Not found', { status: 404 })
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { isActive: true, students: { where: { isActive: true }, select: { id: true, firstName: true, campus: { select: { name: true } } } } } })
  if (!g?.isActive) return new Response('Not found', { status: 404 })
  const events: IcsEvent[] = []
  const minutes = new Map<string, number>()
  for (const s of g.students) {
    const up = await studentUpcomingSessions(s.id, { days: 56, limit: 40 }).catch(() => null)
    for (const x of up?.sessions ?? []) {
      if (!minutes.has(x.groupId)) minutes.set(x.groupId, (await prisma.classSection.findUnique({ where: { id: x.groupId }, select: { sessionMinutes: true } }))?.sessionMinutes ?? 90)
      const n = sessionOfLabelIn('ar', x.sessionNumber, x.totalSessions) // the calendar text is Arabic (server: never L())
      events.push({
        uid: `${s.id}-${x.groupId}-${x.date}-${x.time.replace(':', '')}`, date: x.date, time: x.time, minutes: minutes.get(x.groupId)!,
        title: `${s.firstName}: ${x.course ?? x.group}${n ? ` — ${n}` : ''}`,
        description: x.mode === 'ONLINE' ? 'أونلاين — اللينك في حساب TechNova' : x.cancelReason ? `اتلغت: ${x.cancelReason}` : 'TechNova',
        location: x.mode === 'ONLINE' ? 'Online' : s.campus?.name ?? undefined,
        cancelled: x.status === 'CANCELLED',
      })
    }
  }
  return new Response(buildIcs('TechNova — الحصص', events), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="technova.ics"', 'Cache-Control': 'private, max-age=600' },
  })
}
