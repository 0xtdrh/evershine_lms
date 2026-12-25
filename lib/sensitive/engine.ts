/**
 * Step 8 / S339: «who saw what». `logSensitive` writes one row and never breaks the action (a failed log is only printed).
 * `sensitiveLog` lists rows for the Super Admin page with names (viewer + student) and filters. Server-only.
 */
import { isRealDay } from '@/lib/validation/day'
import { prisma } from '@/lib/prisma'
import { staffNames } from '@/lib/contacts/contact-log'
import { canSeeStudent } from '@/lib/places/server'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { MASS_LIMITS, massAlertDue, mayReadMedical, SENSITIVE_KINDS, type SensitiveKind } from './rules'
import { cairoMidnight, cairoToday } from '@/lib/dates/cairo'

export async function logSensitive(viewerId: string, kind: SensitiveKind, studentId?: string | null, detail?: string | null) {
  try {
    await prisma.sensitiveView.create({ data: { viewerId, kind, studentId: studentId ?? null, detail: detail ? detail.slice(0, 160) : null } })
    // S487: many phones / exports in one day → one alert to the Super Admins
    if (MASS_LIMITS[kind]) {
      const today = await prisma.sensitiveView.count({ where: { viewerId, kind, at: { gte: cairoMidnight(cairoToday()) } } })
      if (massAlertDue(kind, today)) {
        const u = await prisma.user.findUnique({ where: { id: viewerId }, select: { email: true, role: true } })
        if (u && u.role !== 'SUPER_ADMIN') {
          const { securityAlert } = await import('@/lib/security/alerts')
          const what = kind === 'PHONE' ? ['parent phone numbers opened', 'رقم ولي أمر اتفتح'] : ['lists exported', 'قايمة اتصدّرت']
          await securityAlert('MASS_VIEW', { actorId: viewerId, text: `${today} ${what[0]} today by ${u.email ?? viewerId} (Who saw what)`, textAr: `${today} ${what[1]} النهارده من ${u.email ?? viewerId} (صفحة «مين شاف إيه»)` })
        }
      }
    }
  } catch (e) {
    console.error('[SENSITIVE_LOG]', kind, e)
  }
}

export type SensitiveFilter = { viewerId?: string | null; studentId?: string | null; kind?: string | null; from?: string | null; to?: string | null; page?: number }

const DAY = { test: isRealDay }
const PAGE = 50

export async function sensitiveLog(f: SensitiveFilter) {
  const at: { gte?: Date; lt?: Date } = {}
  // Cairo days: the row time is UTC, a Cairo day starts 2–3 h earlier; ±3 h is close enough for a filter
  const day = (v: string | null | undefined) => { if (!v || !DAY.test(v)) return null; const d = new Date(`${v}T00:00:00+02:00`); return Number.isNaN(d.getTime()) ? null : d } // 2026-99-99 looks like a day but is not one
  const fromDay = day(f.from), toDay = day(f.to)
  if (fromDay) at.gte = fromDay
  if (toDay) at.lt = new Date(toDay.getTime() + 86_400_000)
  const where = {
    ...(f.viewerId && { viewerId: f.viewerId }),
    ...(f.studentId && { studentId: f.studentId }),
    ...(f.kind && (SENSITIVE_KINDS as readonly string[]).includes(f.kind) && { kind: f.kind }),
    ...((at.gte || at.lt) && { at }),
  }
  const page = Math.max(1, Math.min(500, Math.floor(f.page ?? 1)))
  const [total, rows, byKind] = await Promise.all([
    prisma.sensitiveView.count({ where }),
    prisma.sensitiveView.findMany({ where, orderBy: { at: 'desc' }, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.sensitiveView.groupBy({ by: ['kind'], where, _count: { _all: true } }),
  ])
  const viewers = await staffNames([...new Set(rows.map((r) => r.viewerId))])
  const sids = [...new Set(rows.map((r) => r.studentId).filter((x): x is string => !!x))]
  const students = new Map((await prisma.student.findMany({ where: { id: { in: sids } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } }))
    .map((s) => [s.id, `${s.firstName} ${s.lastName ?? ''}`.trim() + (s.registrationNumber ? ` (${s.registrationNumber})` : '')]))
  return {
    total, page, pages: Math.max(1, Math.ceil(total / PAGE)),
    counts: Object.fromEntries(byKind.map((k) => [k.kind, k._count._all])),
    rows: rows.map((r) => ({ id: r.id, at: r.at, kind: r.kind, detail: r.detail, viewerId: r.viewerId, viewer: viewers.get(r.viewerId) ?? '—', studentId: r.studentId, student: r.studentId ? students.get(r.studentId) ?? '—' : null })),
  }
}

/** Medical note: management of the child's place, or an instructor who teaches the child now (owner answer 1). */
export async function canReadMedical(user: { id: string; role: string; campusId?: string | null }, studentId: string): Promise<boolean> {
  if (!mayReadMedical(user.role)) return false
  if (!(await canSeeStudent(user as never, studentId))) return false
  if (user.role !== 'TEACHER') return true
  const t = await getTeacherByUserId(user.id)
  if (!t) return false
  const groups = await getTeacherClassSectionIds(t.id)
  return groups.length > 0 && (await prisma.studentEnrollment.count({ where: { studentId, classSectionId: { in: groups }, status: 'ACTIVE' } })) > 0
}
