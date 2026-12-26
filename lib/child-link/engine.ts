/**
 * S2798 (server): a link of one child that opens his follow-up page without signing in — to read only, for some days.
 * It never shows the family name, a photo, a phone, money, the place or the hour of a session, or a number he scored in a test.
 * The door is checked again at every opening: the link stopped, the child left us, or this parent may no longer see his learning.
 */
import { randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { studentViewer } from '@/lib/students/access'
import { childStudyBoard } from '@/lib/study/engine'

type User = { id: string; role: string; campusId?: string | null }
export class LinkError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }
const no = (code: string, en: string, ar: string, status = 400) => new LinkError(code, `${en} · ${ar}`, status)
export const LINK_DAYS = [7, 30, 90] as const
const alive = () => ({ revokedAt: null, expiresAt: { gt: new Date() } })

async function maker(user: User, studentId: string): Promise<'PARENT' | 'STAFF'> {
  const v = await studentViewer(user, studentId)
  if (v === 'PARENT') return v
  if (v === 'STAFF' && checkPermission(user.role as never, 'contact_logs', 'create')) return v
  throw no('FORBIDDEN', 'Not allowed', 'مش مسموح', 403)
}
const view = (r: { id: string; token: string; expiresAt: Date; views: number; lastOpenedAt: Date | null; guardianId: string | null }) => ({ id: r.id, token: r.token, expiresAt: r.expiresAt, views: r.views, lastOpenedAt: r.lastOpenedAt, guardianId: r.guardianId })

/** A parent sees his own links; the team sees the links the team made. */
export async function linksOf(user: User, studentId: string) {
  const v = await maker(user, studentId)
  const [rows, guardians] = await Promise.all([
    prisma.childReportLink.findMany({ where: { studentId, ...alive(), ...(v === 'PARENT' ? { createdById: user.id } : { guardianId: { not: null } }) }, orderBy: { createdAt: 'desc' }, take: 10 }),
    v === 'STAFF' ? prisma.guardian.findMany({ where: { students: { some: { id: studentId } } }, select: { id: true, firstName: true, lastName: true, phoneNumber: true, userId: true } }) : [],
  ])
  const { whatsappLink } = await import('@/lib/messages/render')
  return { links: rows.map(view), guardians: guardians.map((g) => ({ id: g.id, name: `${g.firstName} ${g.lastName}`.trim(), whatsapp: whatsappLink(g.phoneNumber, '')?.split('?')[0] ?? null })) }
}
/** One living link per person: asking again gives the same one, with its days counted from today. */
export async function makeLink(user: User, studentId: string, days: number, guardianId: string | null) {
  const v = await maker(user, studentId)
  const child = await prisma.student.findUnique({ where: { id: studentId }, select: { guardians: { select: { id: true, userId: true } } } })
  if ((await (await import('@/lib/students/stop')).deceasedIds()).includes(studentId)) throw no('CLOSED', 'No messages for this child', 'مفيش رسايل للطفل ده', 409)
  if (v === 'STAFF') {
    const g = child?.guardians.find((x) => x.id === guardianId)
    if (!g) throw no('NO_GUARDIAN', 'Choose the parent', 'اختار ولي الأمر')
    if (g.userId && !(await mayRead(g.userId, studentId))) throw no('NOT_HIS', 'This parent may not see the child’s learning', 'ولي الأمر ده مقفول عنه تعليم الطفل', 409)
  }
  const expiresAt = new Date(Date.now() + days * 86_400_000), who = v === 'STAFF' ? { guardianId } : { createdById: user.id, guardianId: null }
  const old = await prisma.childReportLink.findFirst({ where: { studentId, ...alive(), ...who } })
  return view(old ? await prisma.childReportLink.update({ where: { id: old.id }, data: { expiresAt } })
    : await prisma.childReportLink.create({ data: { studentId, guardianId: v === 'STAFF' ? guardianId : null, token: randomBytes(24).toString('base64url'), createdById: user.id, expiresAt } }))
}
export async function stopLink(user: User, studentId: string, id: string) {
  const v = await maker(user, studentId)
  const n = await prisma.childReportLink.updateMany({ where: { id, studentId, revokedAt: null, ...(v === 'PARENT' ? { createdById: user.id } : {}) }, data: { revokedAt: new Date() } })
  if (!n.count) throw no('NOT_FOUND', 'Link not found', 'اللينك مش موجود', 404)
}
async function mayRead(userId: string, studentId: string) {
  return (await assertGuardianAccessToStudent(userId, studentId)) && (await import('@/lib/family/access')).parentMay(userId, studentId, 'LEARNING')
}

/** The page behind the link. null = stopped, over or closed (the visitor is never told which). */
export async function publicChildReport(token: string) {
  const l = await prisma.childReportLink.findUnique({ where: { token } })
  if (!l || l.revokedAt || l.expiresAt < new Date()) return null
  const studentId = l.studentId
  const [child, guardian, gone] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, guardians: { select: { id: true, userId: true } } } }),
    l.guardianId ? prisma.guardian.findUnique({ where: { id: l.guardianId }, select: { userId: true } }) : null,
    (await import('@/lib/students/stop')).deceasedIds(),
  ])
  if (!child || gone.includes(studentId)) return null
  if (l.guardianId ? !child.guardians.some((g) => g.id === l.guardianId) || (guardian?.userId && !(await mayRead(guardian.userId, studentId))) : !(await mayRead(l.createdById, studentId))) return null
  await prisma.childReportLink.update({ where: { id: l.id }, data: { views: { increment: 1 }, lastOpenedAt: new Date() } })
  const [{ studentAttendanceTimeline }, { studentAssignments }, { studentUpcomingSessions }] = await Promise.all([import('@/lib/attendance/timeline'), import('@/lib/assignments/engine'), import('@/lib/schedule/student-upcoming')])
  const [time, work, next, board, words] = await Promise.all([
    studentAttendanceTimeline(studentId, { limit: 60 }), studentAssignments(studentId).catch(() => []), studentUpcomingSessions(studentId, { limit: 1 }).catch(() => null), childStudyBoard(studentId),
    prisma.sessionReportStudent.findFirst({ where: { studentId, comment: { not: null }, report: { status: 'SENT' } }, orderBy: { report: { sessionDate: 'desc' } }, select: { comment: true, report: { select: { sessionDate: true, homeTip: true } } } }),
  ])
  const items = (work as { items: { status: string }[] }[]).flatMap((g) => g.items), waiting = items.filter((i) => ['TODO', 'DRAFT', 'RETURNED'].includes(i.status)).length
  return {
    name: child.firstName, expiresAt: l.expiresAt, board,
    groups: time.groups.filter((g) => !g.finished && g.sessions.length).slice(0, 3).map((g) => ({ course: g.course ?? g.group, level: g.level, pct: g.stats.pct, sessions: g.sessions.slice(-8).map((s) => ({ n: s.n, date: s.date, status: s.status })) })),
    homework: items.length ? { done: items.length - waiting, waiting } : null,
    next: next?.sessions[0]?.date ?? null,
    words: words ? { text: words.comment!, date: words.report.sessionDate.toISOString().slice(0, 10), tip: words.report.homeTip } : null,
  }
}
