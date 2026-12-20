/**
 * Events batch 5 — the people around an event: our older students who help (S1198) and what went wrong (S1286).
 * The messages that go by themselves are in ./sweep.ts.
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { studentWhere } from '@/lib/places/rules'
import { canSeeStudent, loadPlaces, type Who } from '@/lib/places/server'
import { EventsError, dayLine, eventFor, firstDay, type Full } from './engine'
import { ageOn, totalHours } from './rules'
import { volunteerHours } from './special-rules'
import { specialSettings } from './special-settings'

const num = (v: unknown) => Number(v ?? 0)
const namesOf = async (ids: string[]) => new Map((await prisma.student.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } })).map((s) => [s.id, `${s.firstName} ${s.lastName}`.trim()]))
const ageOf = (birth: Date | null | undefined, on: string) => (birth ? ageOn(birth.toISOString().slice(0, 10), on) : null)

// ── volunteers (S1198) ──────────────────────────────────────────────────────

export async function volunteers(user: Who, eventId: string) {
  await eventFor(user, eventId)
  const rows = await prisma.eventVolunteer.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' } })
  const who = await namesOf(rows.map((r) => r.studentId))
  return rows.map((r) => ({ id: r.id, studentId: r.studentId, name: who.get(r.studentId) ?? '—', task: r.task, status: r.status, came: r.came, hours: r.hours == null ? null : num(r.hours), certificateId: r.certificateId }))
}

/** Who can be asked: our students old enough, by name, in the places this person sees. */
export async function volunteerSearch(user: Who, raw: string) {
  const q = raw.trim()
  if (q.length < 2) return []
  const min = (await specialSettings()).volunteerAge, today = cairoToday()
  const rows = await prisma.student.findMany({
    where: { AND: [studentWhere(await loadPlaces(user)), { isActive: true, OR: [{ firstName: { contains: q } }, { lastName: { contains: q } }, { registrationNumber: { contains: q } }] }] },
    select: { id: true, firstName: true, lastName: true, registrationNumber: true, dateOfBirth: true }, take: 60,
  })
  return rows.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), number: s.registrationNumber, age: ageOf(s.dateOfBirth, today) })).filter((s) => s.age !== null && s.age >= min).slice(0, 12)
}

export async function askVolunteer(user: Who, eventId: string, input: unknown) {
  const v = z.object({ studentId: z.string().min(1).max(40), task: z.string().trim().max(120).nullish() }).parse(input)
  const e = await eventFor(user, eventId)
  if (e.status !== 'PUBLISHED') throw new EventsError('STATE', 'Publish the event first · انشر الفعالية الأول', 409)
  if (!(await canSeeStudent(user, v.studentId))) throw new EventsError('NOT_FOUND', 'Student not found · الطالب مش موجود', 404)
  const st = await prisma.student.findUnique({ where: { id: v.studentId }, select: { firstName: true, dateOfBirth: true, isActive: true, guardians: { where: { isActive: true }, select: { id: true } } } })
  const min = (await specialSettings()).volunteerAge
  const age = ageOf(st?.dateOfBirth, firstDay(e).date)
  if (!st?.isActive || age === null || age < min) throw new EventsError('AGE', `A volunteer is ${min} or older · المتطوّع من سن ${min}`, 409)
  if (await prisma.eventAttendee.count({ where: { eventId, studentId: v.studentId, booking: { status: { not: 'CANCELLED' } } } })) throw new EventsError('BOOKED', 'He is booked as a child of this event · هو حاجز في الفعالية كطفل', 409)
  if (await prisma.eventVolunteer.count({ where: { eventId, studentId: v.studentId } })) throw new EventsError('TWICE', 'Asked already · اتطلب منه قبل كده', 409)
  await prisma.eventVolunteer.create({ data: { eventId, studentId: v.studentId, task: v.task || null, createdById: user.id } })
  const { notifyGuardian } = await import('@/lib/notifications/events')
  for (const g of st.guardians) await notifyGuardian(g.id, 'EVENT_UPDATE', {
    title: `Would ${st.firstName} like to help us?`, titleAr: `${st.firstName} يحب يساعدنا؟`, relatedId: eventId,
    message: `We would love ${st.firstName} as a volunteer in «${e.titleEn}», ${dayLine(e, false)}. Answer from the events page.`, messageAr: `نفسنا ${st.firstName} يبقى متطوّع معانا في «${e.titleAr}»، ${dayLine(e, true)}. ردّوا من صفحة الفعاليات.`,
  })
  return volunteers(user, eventId)
}

/** The team: the family's yes by phone, came / hours after the day, or taken off the list. */
export async function setVolunteer(user: Who, eventId: string, input: unknown) {
  const v = z.object({ id: z.string().max(40), status: z.enum(['YES', 'NO']).optional(), came: z.boolean().optional(), hours: z.number().min(0).max(200).nullish(), remove: z.boolean().optional() }).parse(input)
  const e = await eventFor(user, eventId)
  const row = await prisma.eventVolunteer.findFirst({ where: { id: v.id, eventId } })
  if (!row) throw new EventsError('NOT_FOUND', 'Volunteer not found · المتطوّع مش موجود', 404)
  if (e.status === 'DONE' || e.status === 'CANCELLED') throw new EventsError('ENDED', 'This event is closed · الفعالية دي اتقفلت', 409)
  if (v.remove) {
    await prisma.eventVolunteer.delete({ where: { id: row.id } })
    return volunteers(user, eventId)
  }
  if (v.came && (v.status ?? row.status) !== 'YES') throw new EventsError('NO_YES', 'The family has not agreed yet · العيلة لسه ماوافقتش', 409)
  if (v.came && firstDay(e).date > cairoToday()) throw new EventsError('NOT_YET', 'The event has not started · الفعالية لسه مابدأتش', 409)
  await prisma.eventVolunteer.update({
    where: { id: row.id },
    data: { ...(v.status ? { status: v.status, answeredAt: new Date(), ...(v.status === 'NO' ? { came: false } : {}) } : {}), ...(v.came !== undefined ? { came: v.came } : {}), ...(v.hours !== undefined ? { hours: v.hours == null ? null : volunteerHours(v.hours) } : {}) },
  })
  return volunteers(user, eventId)
}

/** The family's side: what its children were asked to help in, and its answer. */
export async function familyVolunteering(guardianId: string) {
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } }, isActive: true }, select: { id: true, firstName: true } })
  if (!kids.length) return []
  const rows = await prisma.eventVolunteer.findMany({ where: { studentId: { in: kids.map((k) => k.id) } } })
  const events = new Map((await prisma.event.findMany({ where: { id: { in: rows.map((r) => r.eventId) }, status: 'PUBLISHED', days: { some: { date: { gte: cairoToday() } } } }, include: { days: true } })).map((e) => [e.id, e]))
  return rows.filter((r) => events.has(r.eventId)).map((r) => {
    const e = events.get(r.eventId)!
    return { id: r.id, child: kids.find((k) => k.id === r.studentId)!.firstName, title: { en: e.titleEn, ar: e.titleAr }, when: { en: dayLine(e, false), ar: dayLine(e, true) }, task: r.task, status: r.status, came: r.came }
  })
}
export async function answerVolunteer(guardianId: string, id: string, yes: boolean) {
  const mine = (await familyVolunteering(guardianId)).find((r) => r.id === id)
  if (!mine) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (mine.came) throw new EventsError('CAME', 'He came already · حضر بالفعل', 409)
  const row = await prisma.eventVolunteer.update({ where: { id }, data: { status: yes ? 'YES' : 'NO', answeredAt: new Date() } })
  const e = await prisma.event.findUnique({ where: { id: row.eventId }, select: { titleEn: true, titleAr: true, managerUserId: true, createdById: true } })
  const { notifyUsers } = await import('@/lib/notifications/events')
  if (e) await notifyUsers([e.managerUserId ?? e.createdById], 'EVENT_TEAM', { title: `${yes ? 'A volunteer said yes' : 'A volunteer cannot come'}: ${mine.child}`, titleAr: `${yes ? 'متطوّع وافق' : 'متطوّع مش هيقدر'}: ${mine.child}`, message: e.titleEn, messageAr: e.titleAr, relatedId: row.eventId })
  return familyVolunteering(guardianId)
}

const STAMP = { code: 'EVENT_VOLUNTEER', nameEn: 'Volunteer', nameAr: 'متطوّع', descriptionEn: 'Helped the team in a TechNova event', descriptionAr: 'ساعد الفريق في فعالية من فعاليات TechNova', kind: 'EVENT' as const, repeatable: true, icon: '🤝', color: '#0F766E' }
/** At closing: hours (the event's own when none was written), a stamp and a certificate for each volunteer who came. */
export async function closeVolunteers(userId: string, e: Full) {
  const rows = await prisma.eventVolunteer.findMany({ where: { eventId: e.id, status: 'YES', came: true } })
  if (!rows.length) return 0
  const stamp = await prisma.passportStamp.upsert({ where: { code: STAMP.code }, create: STAMP, update: {}, select: { id: true } })
  const { ensurePassport } = await import('@/lib/passport/engine')
  const { issueCertificate } = await import('@/lib/certificates/engine')
  let n = 0
  for (const r of rows) {
    const hours = r.hours == null ? volunteerHours(totalHours(e.days)) : num(r.hours)
    const ref = `EVENT_VOL:${e.id}`
    try {
      await ensurePassport(r.studentId)
      await prisma.studentStamp.create({ data: { stampId: stamp.id, studentId: r.studentId, refKey: ref, label: e.titleAr.slice(0, 160), source: 'EVENT', awardedById: userId } }).catch(() => null) // has it already
      const c = await issueCertificate({ studentId: r.studentId, type: 'COMPLETION', title: `Volunteer, ${hours} h — ${e.titleEn} · شهادة متطوّع، ${hours} ساعة — ${e.titleAr}`.slice(0, 190), issuedBy: userId, scopeKey: ref, remarks: ref, auto: false, isRevealed: true })
      await prisma.eventVolunteer.update({ where: { id: r.id }, data: { hours, certificateId: c.id } })
      n++
    } catch (err) { console.warn('[EVENT_VOLUNTEER]', err) }
  }
  return n
}

// ── what went wrong (S1286) ─────────────────────────────────────────────────

export const INCIDENT_KINDS = ['INJURY', 'LOST', 'BEHAVIOUR', 'OTHER'] as const
export async function incidents(user: Who, eventId: string) {
  await eventFor(user, eventId)
  const rows = await prisma.eventIncident.findMany({ where: { eventId }, orderBy: { createdAt: 'desc' } })
  const kids = new Map((await prisma.eventAttendee.findMany({ where: { id: { in: rows.map((r) => r.attendeeId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]))
  const by = await (await import('@/lib/contacts/contact-log')).staffNames([...new Set(rows.map((r) => r.createdById))])
  return rows.map((r) => ({ id: r.id, kind: r.kind, child: r.attendeeId ? kids.get(r.attendeeId) ?? '—' : null, text: r.text, action: r.action, familyTold: r.familyTold, closedAt: r.closedAt, at: r.createdAt, by: by.get(r.createdById) ?? '' }))
}

/** The managers know at once; the child's family too when the writer says so (it reads the writer's own words). */
export async function addIncident(user: Who, eventId: string, input: unknown) {
  const v = z.object({ kind: z.enum(INCIDENT_KINDS), attendeeId: z.string().max(40).nullish(), text: z.string().trim().min(5).max(1000), action: z.string().trim().max(1000).nullish(), tellFamily: z.boolean().default(false) }).parse(input)
  const e = await eventFor(user, eventId)
  if (e.status === 'DRAFT') throw new EventsError('STATE', 'The event is not running · الفعالية مش شغالة', 409)
  const a = v.attendeeId ? await prisma.eventAttendee.findFirst({ where: { id: v.attendeeId, eventId }, select: { id: true, name: true, booking: { select: { guardianId: true, contactPhone: true, emergency: true } } } }) : null
  if (v.attendeeId && !a) throw new EventsError('NOT_FOUND', 'Child not found · الطفل مش موجود', 404)
  const row = await prisma.eventIncident.create({ data: { eventId, kind: v.kind, attendeeId: a?.id ?? null, text: v.text, action: v.action || null, createdById: user.id } })
  const { managerUserIds, notifyGuardian, notifyUsers } = await import('@/lib/notifications/events')
  const line = [a?.name, v.text, a && (a.booking.emergency ?? a.booking.contactPhone)].filter(Boolean).join(' · ').slice(0, 400)
  const bosses = [...new Set([...(await managerUserIds(e.campusId)), ...(e.managerUserId ? [e.managerUserId] : [])])].filter((x) => x !== user.id)
  await notifyUsers(bosses, 'EVENT_INCIDENT', { title: `Incident: ${e.titleEn}`, titleAr: `حادثة في فعالية: ${e.titleAr}`, message: line, messageAr: line, relatedId: eventId })
  if (v.tellFamily && a?.booking.guardianId) {
    const said = [v.text, v.action].filter(Boolean).join('. ').slice(0, 600)
    const told = await notifyGuardian(a.booking.guardianId, 'EVENT_UPDATE', { title: `About ${a.name} at ${e.titleEn}`, titleAr: `بخصوص ${a.name} في ${e.titleAr}`, message: said, messageAr: said, relatedId: eventId })
    if (told) await prisma.eventIncident.update({ where: { id: row.id }, data: { familyTold: true } })
  }
  return incidents(user, eventId)
}
export async function closeIncident(user: Who, eventId: string, input: unknown) {
  const v = z.object({ id: z.string().max(40), action: z.string().trim().min(3).max(1000) }).parse(input)
  await eventFor(user, eventId)
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'The managers close it · المسؤولين هما اللي بيقفلوها', 403)
  const n = await prisma.eventIncident.updateMany({ where: { id: v.id, eventId, closedAt: null }, data: { action: v.action, closedAt: new Date(), closedById: user.id } })
  if (!n.count) throw new EventsError('CLOSED', 'Closed already · اتقفلت قبل كده', 409)
  return incidents(user, eventId)
}
/** Today: incidents nobody closed. */
export async function openIncidents(campusIds: string[] | null) {
  const rows = await prisma.eventIncident.findMany({ where: { closedAt: null }, select: { eventId: true } })
  if (!rows.length || !campusIds) return rows.length
  const mine = new Set((await prisma.event.findMany({ where: { id: { in: rows.map((r) => r.eventId) }, OR: [{ campusId: null }, { campusId: { in: campusIds } }] }, select: { id: true } })).map((e) => e.id))
  return rows.filter((r) => mine.has(r.eventId)).length
}
