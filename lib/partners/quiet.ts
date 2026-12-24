/**
 * S2409 (owner 24/12): the partners that are going quiet, for the daily automatic tasks (kind PARTNER_QUIET → the person in
 * charge of the partner, else the branch manager). Rules: ./quiet-rules.ts. Never throws (the sweep goes on without it).
 */
import { prisma } from '@/lib/prisma'
import { quietReasons, type QuietReason } from './quiet-rules'

const DAY = 86_400_000
const pct = (rows: { status: string }[]) => (rows.length ? Math.round((rows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length / rows.length) * 100) : null)

export async function quietPartners(now = new Date()): Promise<{ id: string; name: string; campusId: string | null; managerId: string | null; reasons: QuietReason[] }[]> {
  try {
    const partners = await prisma.partner.findMany({ where: { isActive: true }, select: { id: true, name: true, accountManagerId: true } })
    if (!partners.length) return []
    const places = await prisma.campus.findMany({ where: { partnerId: { in: partners.map((p) => p.id) }, kind: 'PARTNER' }, select: { id: true, partnerId: true } })
    const groups = await prisma.classSection.findMany({ where: { campusId: { in: places.map((p) => p.id) }, kind: { not: 'RECORDED' } }, select: { id: true, campusId: true, status: true, createdAt: true } })
    const since = new Date(now.getTime() - 60 * DAY), mid = new Date(now.getTime() - 30 * DAY)
    const att = groups.length ? await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: since }, studentEnrollment: { classSectionId: { in: groups.map((g) => g.id) } } }, select: { attendanceDate: true, status: true, studentEnrollment: { select: { classSectionId: true } } } }) : []
    const joined = groups.length ? await prisma.studentEnrollment.findMany({ where: { createdAt: { gte: since }, classSectionId: { in: groups.map((g) => g.id) } }, select: { classSectionId: true } }) : []
    // S2489: the children's own faces (session marks)
    const faces = groups.length ? await prisma.sessionMarkEntry.findMany({ where: { sessionDate: { gte: since }, face: { not: null }, classSectionId: { in: groups.map((g) => g.id) } }, select: { classSectionId: true, sessionDate: true, face: true } }) : []
    const happy = (rows: { face: string | null }[]) => (rows.length >= 3 ? Math.round((rows.filter((r) => r.face === 'HAPPY').length / rows.length) * 100) : null)
    const out = []
    for (const p of partners) {
      const mine = places.filter((x) => x.partnerId === p.id).map((x) => x.id)
      const gs = groups.filter((g) => mine.includes(g.campusId))
      const ids = new Set(gs.map((g) => g.id))
      const a = att.filter((r) => ids.has(r.studentEnrollment.classSectionId))
      const first = gs.length ? Math.min(...gs.map((g) => g.createdAt.getTime())) : now.getTime()
      const reasons = quietReasons({
        activeGroups: gs.filter((g) => g.status === 'ACTIVE').length,
        attendanceNow: pct(a.filter((r) => r.attendanceDate >= mid)),
        attendanceBefore: pct(a.filter((r) => r.attendanceDate < mid)),
        newStudents60: joined.filter((j) => ids.has(j.classSectionId)).length,
        daysWorking: Math.floor((now.getTime() - first) / DAY),
        happyNow: happy(faces.filter((r) => ids.has(r.classSectionId) && r.sessionDate >= mid)),
        happyBefore: happy(faces.filter((r) => ids.has(r.classSectionId) && r.sessionDate < mid)),
      })
      if (reasons.length) out.push({ id: p.id, name: p.name, campusId: mine[0] ?? null, managerId: p.accountManagerId ?? null, reasons })
    }
    return out
  } catch (e) { console.warn('[PARTNER_QUIET]', e); return [] }
}
