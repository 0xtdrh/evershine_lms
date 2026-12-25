/**
 * GET /api/contact-logs/follow-ups — open follow-ups for the user's branch:
 * { overdue, today, upcoming, counts }. "Today" uses Egypt time.
 */

import { requestPlaces, visibleStudentIds } from '@/lib/places/server'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { deceasedIds } from '@/lib/students/stop'
import { staffNames } from '@/lib/contacts/contact-log'
import { cairoToday, cairoMidnight, cairoNextMidnight } from '@/lib/dates/cairo'

/** Start of "today" in Egypt (UTC+2/+3) as a UTC instant. */
function egyptDayBounds(now = new Date()) {
  const today = cairoToday(now)
  return { start: cairoMidnight(today), end: cairoNextMidnight(today) }
}

/** rows shown per band (the numbers are always counted over all of them) */
const BAND_CAP = 150

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'contact_logs', 'read')
  if (denied) return denied
  // M0: follow-ups of students of the person's places
  const studentIds = await visibleStudentIds(await requestPlaces(session.user))
  const { start, end } = egyptDayBounds()
  // each band is read on its own (capped) and COUNTED on its own: before, one list of 300 sorted oldest-first
  // could be filled by old overdue ones, so «today» / «upcoming» and every number came out wrong
  // S2665: nobody is asked to call the family of a child who passed away
  const gone = await deceasedIds()
  const base = { followUpDoneAt: null, studentId: { notIn: gone, ...(studentIds && { in: studentIds }) } }
  const bands = {
    overdue: { ...base, followUpAt: { not: null, lt: start } },
    today: { ...base, followUpAt: { gte: start, lt: end } },
    upcoming: { ...base, followUpAt: { gte: end, lt: new Date(end.getTime() + 14 * 86_400_000) } },
  }
  const [overdueRows, todayRows, upcomingRows, overdueCount, todayCount, upcomingCount] = await Promise.all([
    prisma.contactLog.findMany({ where: bands.overdue, orderBy: { followUpAt: 'asc' }, take: BAND_CAP }),
    prisma.contactLog.findMany({ where: bands.today, orderBy: { followUpAt: 'asc' }, take: BAND_CAP }),
    prisma.contactLog.findMany({ where: bands.upcoming, orderBy: { followUpAt: 'asc' }, take: BAND_CAP }),
    prisma.contactLog.count({ where: bands.overdue }),
    prisma.contactLog.count({ where: bands.today }),
    prisma.contactLog.count({ where: bands.upcoming }),
  ])
  const rows = [...overdueRows, ...todayRows, ...upcomingRows]
  const students = await prisma.student.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } },
    select: { id: true, firstName: true, lastName: true, registrationNumber: true, guardians: { select: { id: true, firstName: true, lastName: true, phoneNumber: true } } },
  })
  const S = new Map(students.map((s) => [s.id, s]))
  const names = await staffNames(rows.map((r) => r.createdById ?? ''))
  const shape = (r: (typeof rows)[number]) => {
    const s = S.get(r.studentId)
    const g = s?.guardians.find((x) => x.id === r.guardianId) ?? s?.guardians[0]
    return {
      id: r.id,
      followUpAt: r.followUpAt,
      channel: r.channel,
      reason: r.reason,
      summary: r.summary,
      createdAt: r.createdAt,
      by: r.createdById ? names.get(r.createdById) ?? null : null,
      student: s ? { id: s.id, name: `${s.firstName} ${s.lastName}`, registrationNumber: s.registrationNumber } : null,
      guardian: g ? { name: `${g.firstName} ${g.lastName}`.trim(), phone: g.phoneNumber } : null,
    }
  }
  return successResponse({
    overdue: overdueRows.map(shape),
    today: todayRows.map(shape),
    upcoming: upcomingRows.map(shape),
    counts: { overdue: overdueCount, today: todayCount, upcoming: upcomingCount },
  })
}
