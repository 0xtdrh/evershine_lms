/**
 * Owner 5/12 — the first week of a new family (server). Rules: ./rules.ts.
 * Runs from the daily job (`firstWeekDailyJob`); the family answers on the parent home (FirstWeekCard).
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { branchStaffUserIds, notifyFamilies, notifyUsers } from '@/lib/notifications/events'
import { guaranteeSettings } from '@/lib/guarantee/engine'
import { guaranteeOn } from '@/lib/guarantee/rules'
import { canAnswer, DEFAULT_FIRST_WEEK, firstWeekReport, firstWeekSettingsSchema, needsStaff, stepsDue, summaryText, type FirstWeekAnswer, type FirstWeekSettings } from './rules'

export class FirstWeekError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const KEY = 'firstWeek.settings'
export async function firstWeekSettings(): Promise<FirstWeekSettings> {
  return firstWeekSettingsSchema.catch(DEFAULT_FIRST_WEEK).parse(await getSetting(KEY, DEFAULT_FIRST_WEEK))
}
export async function saveFirstWeekSettings(userId: string, patch: Partial<FirstWeekSettings>) {
  const next = firstWeekSettingsSchema.parse({ ...(await firstWeekSettings()), ...patch })
  await setSetting(KEY, next, userId)
  return next
}

type Enr = { id: string; studentId: string; createdAt: Date; classSection: { id: string; className: string; campusId: string | null; level: { subjectId: string } | null } }

/** New children in their FIRST group ever (not a recorded course), joined in the last 3 weeks. */
async function newcomers(now: Date): Promise<Enr[]> {
  const since = new Date(now.getTime() - 21 * 86_400_000)
  const rows = await prisma.studentEnrollment.findMany({
    where: { createdAt: { gte: since }, status: 'ACTIVE', classSection: { kind: { not: 'RECORDED' }, familyMessages: true /* ش1 16/12 */ } } as never,
    select: { id: true, studentId: true, createdAt: true, classSection: { select: { id: true, className: true, campusId: true, level: { select: { subjectId: true } } } } } as never,
    orderBy: { createdAt: 'asc' },
    take: 3000,
  }) as unknown as Enr[]
  const out: Enr[] = []
  const seen = new Set<string>()
  for (const e of rows) {
    if (seen.has(e.studentId)) continue
    seen.add(e.studentId)
    const older = await prisma.studentEnrollment.count({ where: { studentId: e.studentId, createdAt: { lt: e.createdAt }, classSection: { kind: { not: 'RECORDED' } } } as never })
    if (!older) out.push(e)
  }
  return out
}

async function firstAttended(enrollmentId: string) {
  return prisma.enrollmentAttendanceRecord.findFirst({ where: { studentEnrollmentId: enrollmentId, status: { in: ['PRESENT', 'LATE'] } }, orderBy: { attendanceDate: 'asc' }, select: { attendanceDate: true } })
}

async function nextSessionText(studentId: string): Promise<{ en: string; ar: string } | null> {
  try {
    const { studentUpcomingSessions } = await import('@/lib/schedule/student-upcoming')
    const u = await studentUpcomingSessions(studentId, { days: 14, limit: 1 })
    const s = u.sessions.find((x) => x.status !== 'CANCELLED')
    if (!s) return null
    const d = new Date(`${s.date}T12:00:00Z`)
    return {
      en: `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })} at ${s.time}`,
      ar: `${d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })} الساعة ${s.time}`,
    }
  } catch { return null }
}

/** Daily: welcome, «how was it?» and the day-7 summary. Never throws for one child. */
export async function firstWeekDailyJob(now = new Date()) {
  const s = await firstWeekSettings()
  if (!s.enabled) return { welcomed: 0, asked: 0, summaries: 0 }
  const g = await guaranteeSettings()
  let welcomed = 0, asked = 0, summaries = 0
  for (const e of await newcomers(now)) {
    try {
      const state = (await prisma.firstWeekState.findUnique({ where: { studentId: e.studentId } }))
        ?? (await prisma.firstWeekState.create({ data: { studentId: e.studentId, groupId: e.classSection.id } }))
      const first = await firstAttended(e.id)
      const steps = stepsDue(state, {
        joinedAt: e.createdAt, firstSessionAt: first?.attendanceDate ?? null,
        guaranteeOn: guaranteeOn(g, { groupId: e.classSection.id, courseId: e.classSection.level?.subjectId ?? null, campusId: e.classSection.campusId }),
      }, now, s)
      const group = e.classSection.className
      if (steps.includes('WELCOME')) {
        const next = first ? null : await nextSessionText(e.studentId)
        await notifyFamilies([e.studentId], 'FIRST_WEEK_WELCOME', (st) => ({
          title: `Welcome ${st.firstName} to TechNova 🎉`, titleAr: `أهلاً بـ ${st.firstName} في TechNova 🎉`,
          message: `Group ${group}.${next ? ` First session: ${next.en}.` : ''} Download the app for reminders: /app`,
          messageAr: `جروب ${group}.${next ? ` أول حصة: ${next.ar}.` : ''} نزّل التطبيق عشان التنبيهات: /app`,
          relatedId: e.studentId,
        }))
        await prisma.firstWeekState.update({ where: { id: state.id }, data: { welcomedAt: now } })
        welcomed++
      }
      if (steps.includes('ASK')) {
        await notifyFamilies([e.studentId], 'FIRST_WEEK_ASK', (st) => ({
          title: `How was ${st.firstName}'s first session?`, titleAr: `أول حصة لـ ${st.firstName} كانت إزاي؟`,
          message: 'Tell us in one tap on the home page', messageAr: 'قولنا بضغطة من الصفحة الرئيسية', relatedId: e.studentId,
        }))
        await prisma.firstWeekState.update({ where: { id: state.id }, data: { askedAt: now } })
        asked++
      }
      if (steps.includes('SUMMARY') && first) {
        const recs = await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: e.id, attendanceDate: { gte: first.attendanceDate } }, select: { status: true } })
        const attended = recs.filter((r) => ['PRESENT', 'LATE'].includes(String(r.status))).length
        await notifyFamilies([e.studentId], 'FIRST_WEEK_SUMMARY', (st) => {
          const t = summaryText(st.firstName, attended, recs.length)
          return { title: `${st.firstName}'s first week`, titleAr: `أول أسبوع لـ ${st.firstName}`, message: t.en, messageAr: t.ar, relatedId: e.studentId }
        })
        await prisma.firstWeekState.update({ where: { id: state.id }, data: { summaryAt: now } })
        summaries++
      }
    } catch (err) {
      console.error('[FIRST_WEEK]', e.studentId, err)
    }
  }
  return { welcomed, asked, summaries }
}

/** The family's open «how was it?» questions. */
export async function familyFirstWeek(guardianId: string, now = new Date()) {
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } }, isActive: true }, select: { id: true, firstName: true } })
  if (!kids.length) return { items: [] }
  const states = await prisma.firstWeekState.findMany({ where: { studentId: { in: kids.map((k) => k.id) } } })
  const groups = await prisma.classSection.findMany({ where: { id: { in: states.map((s) => s.groupId ?? '-') } }, select: { id: true, className: true } })
  return {
    items: states.filter((s) => canAnswer(s, now)).map((s) => ({
      studentId: s.studentId, firstName: kids.find((k) => k.id === s.studentId)?.firstName ?? '', groupName: groups.find((g) => g.id === s.groupId)?.className ?? '',
    })),
  }
}

/** The family answers (once per child). TALK / UNHAPPY → the branch's front desk is told. */
export async function answerFirstWeek(guardianId: string, v: { studentId: string; answer: FirstWeekAnswer; note?: string | null }, now = new Date()) {
  const kid = await prisma.student.findFirst({ where: { id: v.studentId, guardians: { some: { id: guardianId } } }, select: { id: true, firstName: true, lastName: true, campusId: true } })
  if (!kid) throw new FirstWeekError('NOT_FOUND', 'Not your child · مش ابنك', 404)
  const st = await prisma.firstWeekState.findUnique({ where: { studentId: kid.id } })
  if (!st || !canAnswer(st, now)) throw new FirstWeekError('CLOSED', 'This question is closed · السؤال ده اتقفل', 409)
  await prisma.firstWeekState.update({ where: { id: st.id }, data: { answer: v.answer, answerNote: v.note?.slice(0, 300) || null, answeredAt: now } })
  if (needsStaff(v.answer)) {
    const group = st.groupId ? await prisma.classSection.findUnique({ where: { id: st.groupId }, select: { className: true, campusId: true } }) : null
    const ids = await branchStaffUserIds(group?.campusId ?? kid.campusId)
    const name = `${kid.firstName} ${kid.lastName}`.trim()
    const bad = v.answer === 'UNHAPPY'
    await notifyUsers(ids, 'FIRST_WEEK_ALERT', {
      title: bad ? `Not happy after the first session: ${name}` : `Family wants to talk: ${name}`,
      titleAr: bad ? `مش مبسوطين بعد أول حصة: ${name}` : `العيلة عايزة تتكلم معانا: ${name}`,
      message: `${group?.className ?? ''}${v.note ? ` — ${v.note.slice(0, 120)}` : ''}. Call them today.`,
      messageAr: `${group?.className ?? ''}${v.note ? ` — ${v.note.slice(0, 120)}` : ''}. كلّمهم النهارده.`,
      relatedId: kid.id,
    })
  }
  return { ok: true, told: needsStaff(v.answer) }
}

/** Staff list: new families of the last 30 days in the person's places + numbers. */
export async function firstWeekList(campusIds: string[] | null) {
  const since = new Date(Date.now() - 30 * 86_400_000)
  const rows = await prisma.firstWeekState.findMany({ where: { createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 500 })
  const students = await prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId).concat('-') } }, select: { id: true, firstName: true, lastName: true, campusId: true } })
  const groups = await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.groupId ?? '-') } }, select: { id: true, className: true, campusId: true } })
  const list = rows.map((r) => {
    const s = students.find((x) => x.id === r.studentId)
    const g = groups.find((x) => x.id === r.groupId)
    return { id: r.id, studentId: r.studentId, name: s ? `${s.firstName} ${s.lastName}`.trim() : '—', group: g?.className ?? '', campusId: g?.campusId ?? s?.campusId ?? null, welcomedAt: r.welcomedAt, askedAt: r.askedAt, answer: r.answer, answerNote: r.answerNote, answeredAt: r.answeredAt, summaryAt: r.summaryAt }
  }).filter((r) => !campusIds || (r.campusId && campusIds.includes(r.campusId)))
  return { report: firstWeekReport(list), rows: list }
}

export type { FirstWeekAnswer }
