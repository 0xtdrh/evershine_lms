/**
 * Events batch 3 (owner 18/12) — what an event leaves behind: the next lesson opens for our students who came (S1294), the
 * family's CRM file knows it came (S1295), and the reports / portfolio show what the child practised and made.
 */
import { prisma } from '@/lib/prisma'
import type { Full } from './engine'
import { addDays, marketingOf } from './marketing-rules'

/** Called once, when the event is closed. Each part stands alone: a problem in one never stops the others. */
export async function afterClose(userId: string, e: Full, came: { id: string; studentId: string | null }[]) {
  const students = [...new Set(came.map((c) => c.studentId).filter((x): x is string => !!x))]
  const lesson = marketingOf(e.marketing).lesson
  if (lesson && students.length) {
    try {
      const enr = await prisma.studentEnrollment.findMany({ where: { studentId: { in: students }, status: 'ACTIVE', classSection: { levelId: lesson.levelId, status: 'ACTIVE' } }, select: { studentId: true, classSectionId: true } })
      await prisma.studentLessonUnlock.createMany({ data: enr.map((x) => ({ classSectionId: x.classSectionId, studentId: x.studentId, sessionNumber: lesson.number, byUserId: userId })), skipDuplicates: true })
    } catch (err) { console.warn('[EVENT_LESSON]', err) }
  }
  const families = await prisma.eventBooking.findMany({ where: { eventId: e.id, guardianId: { not: null }, attendees: { some: { id: { in: came.map((c) => c.id) } } } }, select: { guardianId: true } })
  const { touchContact } = await import('@/lib/crm/engine')
  for (const id of new Set(families.map((f) => f.guardianId!))) {
    try {
      const g = await prisma.guardian.findUnique({ where: { id }, select: { firstName: true, lastName: true, phoneNumber: true } })
      if (g) await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId: id, campusId: e.campusId, source: `EVENT:${e.slug}`, event: { kind: 'EVENT_CAME', refType: 'EVENT', refId: e.id, note: e.titleAr } })
    } catch (err) { console.warn('[EVENT_CRM]', err) }
  }
}

/** S1229: one call to each partner of the event: was it happy, what next (a partner of events only has nobody else to ask it). */
export async function partnersAfter(userId: string, e: Full) {
  const rows = await prisma.eventPartner.findMany({ where: { eventId: e.id }, select: { id: true, partnerId: true } })
  if (!rows.length) return
  const names = new Map((await prisma.partner.findMany({ where: { id: { in: rows.map((r) => r.partnerId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]))
  await (await import('./partners')).thankPartners(e).catch((err) => console.warn('[EVENT_PARTNER_THANKS]', err))
  const { eventTask } = await import('./marketing')
  const { cairoToday } = await import('@/lib/dates/cairo')
  const due = addDays(cairoToday(), 2)
  for (const r of rows) await eventTask(e, `EVENT_PARTNER_NEXT:${r.id}`, `🤝 كلّم ${names.get(r.partnerId) ?? 'الشريك'} عن «${e.titleAr}»: كان مبسوط؟ وإيه الجاي؟ (وقيّمه)`, 'MANAGER', due, { userId, href: `/dashboard/events?id=${e.id}&part=PARTNERS` })
}

/** The events a student came to (a closed event, days inside [from, to]) with the course skills practised there. Shown beside the marks, never mixed into them. */
export async function eventsOf(studentId: string, from?: string | null, to?: string | null) {
  const rows = await prisma.eventAttendee.findMany({
    where: { studentId, booking: { status: 'CONFIRMED' }, checkins: { some: {} }, event: { status: 'DONE' } },
    select: { projectUrl: true, event: { select: { id: true, titleEn: true, titleAr: true, guest: true, days: { select: { date: true }, orderBy: { date: 'asc' }, take: 1 } } } },
  })
  const list = rows.map((r) => ({ ...r.event, projectUrl: r.projectUrl, date: r.event.days[0]?.date ?? '', skillIds: ((r.event.guest as { skillIds?: string[] } | null)?.skillIds ?? []) }))
    .filter((x) => (!from || x.date >= from) && (!to || x.date <= to)).sort((a, b) => a.date.localeCompare(b.date))
  const skills = new Map((await prisma.courseSkill.findMany({ where: { id: { in: list.flatMap((x) => x.skillIds) } }, select: { id: true, nameEn: true, nameAr: true } })).map((s) => [s.id, { en: s.nameEn, ar: s.nameAr }]))
  return list.map((x) => ({ id: x.id, titleEn: x.titleEn, titleAr: x.titleAr, date: x.date, projectUrl: x.projectUrl, skills: x.skillIds.map((i) => skills.get(i)).filter((s): s is { en: string; ar: string } => !!s) }))
}
