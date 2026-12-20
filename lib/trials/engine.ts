/**
 * S1287 smart trial lesson — engine. Desk books → instructor answers 3 questions → suggestion (level + group with a seat) →
 * the desk sends the family a report link (/trial/<token>) → the family books with one press (/book/<groupId>).
 * Places: a team member sees the trials of their places; an instructor (TEACHER) sees only the ones given to them.
 */
import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { allowsCampus, campusWhere } from '@/lib/places/rules'
import { loadPlaces, requestPlaces, teachersOfPlaceWhere } from '@/lib/places/server'
import { availableGroups, groupSeats } from '@/lib/groups/capacity'
import { withNamedLock } from '@/lib/db/named-lock'
import { bookableGroupPlaces } from '@/lib/partners/join'
import { nextSlotDate } from '@/lib/groups/start-rules'
import { addDays, cairoToday, cairoYmd, ymdKey } from '@/lib/dates/cairo'
import { whatsappLink } from '@/lib/messages/render'
import { canFill, needsTeacher, rankGroups, reportMessage, sameChild, suggestLevel, trialPhone, trialCreateSchema, trialFillSchema, type Fit, type TrialCreate } from './rules'

type User = { id: string; role: string }
export class TrialError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
/**
 * S1342: the group to offer a family. The one offered before stays while it still has a seat; otherwise the best one now.
 * Seats by `groupSeats` (students waiting to pay, offered seats and joining groups count), and only places this family may
 * book: our own, partners open to the public, and the place of the trial itself.
 */
async function offerGroup(levelId: string, campusId: string, keepId?: string | null): Promise<string | null> {
  const where = { OR: [...bookableGroupPlaces(null, null), { campusId }], cancelledAt: null }
  const free = async (id: string) => { const s = await groupSeats(id); return s.free == null || s.free > 0 }
  if (keepId && await prisma.classSection.count({ where: { id: keepId, levelId, kind: 'GROUP', isActive: true, status: 'ACTIVE', ...where } }) && await free(keepId)) return keepId
  const today = cairoToday()
  const groups = await availableGroups(levelId, { where })
  for (const g of rankGroups(groups.map((x) => ({ id: x.id, campusId: x.campus.id, free: x.free, started: x.started, nextDate: nextSlotDate(x.scheduleSlots, today) })), campusId)) {
    if (await free(g.id)) return g.id
  }
  return null
}

/** S1342: checks the offered group again (sending / opening the report); saved only when it changed. */
async function freshGroup(t: { id: string; levelId: string; campusId: string; suggestedLevelId: string | null; suggestedGroupId: string | null }): Promise<string | null> {
  try {
    const id = await offerGroup(t.suggestedLevelId ?? t.levelId, t.campusId, t.suggestedGroupId)
    if (id !== t.suggestedGroupId) await prisma.trialLesson.update({ where: { id: t.id }, data: { suggestedGroupId: id } })
    return id
  } catch (e) { console.error('[TRIAL_GROUP]', e); return t.suggestedGroupId }
}

const cairoTomorrow = () => ymdKey(addDays(cairoYmd(), 1))
const isStaff = (u: User) => checkPermission(u.role as never, 'trial_lessons', 'update') && u.role !== 'TEACHER'

async function one(user: User, id: string) {
  const t = await prisma.trialLesson.findUnique({ where: { id } })
  if (!t) throw new TrialError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (user.role === 'TEACHER') { if (t.teacherUserId !== user.id) throw new TrialError('NOT_FOUND', 'Not found · مش موجود', 404) }
  else if (!allowsCampus(await loadPlaces(user), t.campusId)) throw new TrialError('NOT_FOUND', 'Not found · مش موجود', 404)
  return t
}

/** The list (newest date first) + names for the screen + what the add form needs. */
export async function listTrials(user: User, q: { status?: string | null; campusId?: string | null }) {
  const where: Record<string, unknown> = user.role === 'TEACHER'
    ? { teacherUserId: user.id }
    : campusWhere(await requestPlaces(user, q.campusId))
  const today = cairoToday()
  const tomorrow = cairoTomorrow()
  if (q.status && q.status !== 'ALL') where.status = q.status === 'TO_SEND' ? 'DONE' : q.status === 'NO_TEACHER' ? 'BOOKED' : q.status
  if (q.status === 'NO_TEACHER') Object.assign(where, { teacherUserId: null, date: { lte: tomorrow } })
  if (q.status === 'TO_SEND') where.sentAt = null
  const rows = await prisma.trialLesson.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 300 })
  const levelIds = [...new Set(rows.flatMap((r) => [r.levelId, r.suggestedLevelId]).filter(Boolean) as string[])]
  const groupIds = [...new Set(rows.flatMap((r) => [r.classSectionId, r.suggestedGroupId]).filter(Boolean) as string[])]
  const userIds = [...new Set(rows.map((r) => r.teacherUserId).filter(Boolean) as string[])]
  const [levels, groups, campuses, users] = await Promise.all([
    prisma.level.findMany({ where: { id: { in: levelIds } }, select: { id: true, name: true, subject: { select: { name: true } } } }),
    prisma.classSection.findMany({ where: { id: { in: groupIds } }, select: { id: true, className: true, sectionName: true } }),
    prisma.campus.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.campusId))] } }, select: { id: true, name: true } }),
    prisma.teacher.findMany({ where: { userId: { in: userIds } }, select: { userId: true, firstName: true, lastName: true } }),
  ])
  const L = new Map(levels.map((l) => [l.id, `${l.subject?.name ?? ''} — ${l.name}`]))
  const G = new Map(groups.map((g) => [g.id, `${g.className} ${g.sectionName}`.trim()]))
  const C = new Map(campuses.map((c) => [c.id, c.name]))
  const T = new Map(users.map((t) => [t.userId, `${t.firstName} ${t.lastName}`]))
  return {
    today,
    staff: isStaff(user),
    rows: rows.map((r) => ({
      ...r, tokenHash: undefined, sent: !!r.sentAt,
      level: L.get(r.levelId) ?? '', suggestedLevel: r.suggestedLevelId ? L.get(r.suggestedLevelId) ?? '' : null,
      group: r.classSectionId ? G.get(r.classSectionId) ?? null : null, suggestedGroup: r.suggestedGroupId ? G.get(r.suggestedGroupId) ?? null : null,
      campus: C.get(r.campusId) ?? '', teacher: r.teacherUserId ? T.get(r.teacherUserId) ?? null : null,
      toFill: r.status === 'BOOKED' && r.date <= today, noTeacher: needsTeacher(r, tomorrow),
    })),
  }
}

/** What the add form needs: places, levels (by course), instructors of the chosen place, groups of the chosen level. */
export async function formOptions(user: User, campusId?: string | null, levelId?: string | null) {
  const p = await loadPlaces(user)
  const campuses = await prisma.campus.findMany({ where: { isActive: true, ...campusWhere(p, 'id') }, select: { id: true, name: true }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] })
  const levels = await prisma.level.findMany({ where: { isActive: true }, select: { id: true, name: true, order: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] })
  const teachers = campusId && allowsCampus(p, campusId)
    ? await prisma.teacher.findMany({ where: { ...teachersOfPlaceWhere(campusId), user: { isActive: true } }, select: { userId: true, firstName: true, lastName: true }, orderBy: { firstName: 'asc' } })
    : []
  const groups = campusId && levelId && allowsCampus(p, campusId)
    ? await prisma.classSection.findMany({ where: { campusId, levelId, isActive: true, status: 'ACTIVE' }, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' } })
    : []
  return {
    campuses,
    levels: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })),
    teachers: teachers.map((t) => ({ id: t.userId, name: `${t.firstName} ${t.lastName}` })),
    groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName}`.trim() })),
  }
}

/** S1341: the instructor really works in this place. */
async function checkTeacher(campusId: string, teacherUserId: string) {
  const ok = await prisma.teacher.count({ where: { userId: teacherUserId, ...teachersOfPlaceWhere(campusId), user: { isActive: true } } })
  if (!ok) throw new TrialError('INVALID', 'The instructor does not work in this place · المدرب مش شغال في المكان ده')
}

async function tellTeacher(row: { id: string; childName: string; date: string; teacherUserId: string | null }, byId: string) {
  if (!row.teacherUserId || row.teacherUserId === byId) return
  const { notifyUsers } = await import('@/lib/notifications/events')
  await notifyUsers([row.teacherUserId], 'TRIAL_ASSIGNED', { title: `Trial lesson: ${row.childName} on ${row.date}`, message: 'After it, answer the 3 questions (Trial lessons)', titleAr: `حصة تجريبية: ${row.childName} يوم ${row.date}`, messageAr: 'بعد الحصة جاوب الـ 3 أسئلة (الحصص التجريبية)', relatedId: row.id })
}

export async function createTrial(user: User, body: unknown) {
  const v = trialCreateSchema.parse(body)
  // S1343: one at a time per mobile, so a double press cannot pass the duplicate check twice
  return withNamedLock(`tn-trial:${trialPhone(v.phone)}`, () => createOnce(user, v), () => { throw new TrialError('BUSY', 'Being saved — try again in a moment · بيتحفظ دلوقتي — جرّب تاني بعد لحظة', 409) })
}

async function createOnce(user: User, v: TrialCreate) {
  if (!allowsCampus(await loadPlaces(user), v.campusId)) throw new TrialError('FORBIDDEN', 'Not your place · المكان ده مش من أماكنك', 403)
  if (v.classSectionId) {
    const g = await prisma.classSection.findUnique({ where: { id: v.classSectionId }, select: { campusId: true, levelId: true } })
    if (!g || g.campusId !== v.campusId) throw new TrialError('INVALID', 'The group is not in this place · الجروب مش في المكان ده')
  }
  if (v.teacherUserId) await checkTeacher(v.campusId, v.teacherUserId)
  const phone = trialPhone(v.phone)
  if (!v.again) {
    const twin = (await prisma.trialLesson.findMany({ where: { phone, date: v.date, status: { in: ['BOOKED', 'DONE'] } }, select: { childName: true, time: true } })).find((t) => sameChild(t.childName, v.childName))
    if (twin) throw new TrialError('DUPLICATE', `«${twin.childName}» already has a trial lesson that day${twin.time ? ` at ${twin.time}` : ''} · «${twin.childName}» متحجزله حصة تجريبية في نفس اليوم${twin.time ? ` الساعة ${twin.time}` : ''}`, 409)
  }
  let crmContactId: string | null = null
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    crmContactId = await touchContact({ kind: 'FAMILY', name: v.parentName ?? null, phone, campusId: v.campusId, source: 'TRIAL', children: [{ firstName: v.childName.split(/\s+/)[0], dob: v.childDob ?? undefined }], byUserId: user.id, event: { kind: 'NOTE', note: `Trial lesson booked ${v.date} · حصة تجريبية متحجزة ${v.date}` } })
  } catch (e) { console.error('[TRIAL_CRM]', e) }
  const row = await prisma.trialLesson.create({ data: { childName: v.childName!, campusId: v.campusId!, levelId: v.levelId!, date: v.date!, phone, childDob: v.childDob ?? null, parentName: v.parentName ?? null, classSectionId: v.classSectionId ?? null, teacherUserId: v.teacherUserId ?? null, time: v.time ?? null, crmContactId, createdById: user.id } })
  await tellTeacher(row, user.id)
  return row
}

/** The instructor's 3 answers → level + group suggestion; the desk is told the report is ready to send. */
export async function fillTrial(user: User, id: string, body: unknown) {
  const t = await one(user, id)
  if (!canFill(t, { id: user.id, staff: isStaff(user) })) throw new TrialError('FORBIDDEN', 'Only the instructor of this trial · المدرب بتاع الحصة بس', 403)
  if (t.date > cairoToday()) throw new TrialError('EARLY', 'The trial has not happened yet · الحصة لسه ماحصلتش', 409)
  const v = trialFillSchema.parse(body)
  const lvl = await prisma.level.findUnique({ where: { id: t.levelId }, select: { subjectId: true } })
  const siblings = lvl ? await prisma.level.findMany({ where: { subjectId: lvl.subjectId, isActive: true }, select: { id: true, order: true } }) : []
  const suggestedLevelId = suggestLevel(siblings, t.levelId, v.fit as Fit)
  const suggestedGroupId = await offerGroup(suggestedLevelId, t.campusId)
  const row = await prisma.trialLesson.update({ where: { id }, data: { status: 'DONE', fit: v.fit, enjoy: v.enjoy, strength: v.strength, staffNote: v.staffNote ?? null, suggestedLevelId, suggestedGroupId, filledById: user.id, filledAt: new Date() } })
  try {
    if (t.crmContactId) {
      await prisma.crmEvent.create({ data: { contactId: t.crmContactId, kind: 'DEMO_DONE', note: `Trial lesson done (${v.fit}) · الحصة التجريبية خلصت`, refType: 'TRIAL', refId: id, byUserId: user.id } })
      await (await import('@/lib/crm/engine')).refresh(t.crmContactId)
    }
  } catch (e) { console.error('[TRIAL_CRM_EVENT]', e) }
  if (t.createdById !== user.id) {
    const { notifyUsers } = await import('@/lib/notifications/events')
    await notifyUsers([t.createdById], 'TRIAL_FILLED', { title: `Trial report ready: ${t.childName}`, message: 'Send the family the report link', titleAr: `تقرير الحصة التجريبية جاهز: ${t.childName}`, messageAr: 'ابعت للأهل لينك التقرير', relatedId: id })
  }
  return row
}

export async function setStatus(user: User, id: string, status: 'NO_SHOW' | 'CANCELLED' | 'BOOKED') {
  const t = await one(user, id)
  if (!isStaff(user)) throw new TrialError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  if (t.status === 'DONE') throw new TrialError('INVALID', 'The report is already written · التقرير اتكتب خلاص', 409)
  return prisma.trialLesson.update({ where: { id }, data: { status } })
}

/** S1341: the desk chooses (or changes) the instructor of a booked trial; he is told. */
export async function setTeacher(user: User, id: string, teacherUserId: string) {
  const t = await one(user, id)
  if (!isStaff(user)) throw new TrialError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  if (t.status !== 'BOOKED') throw new TrialError('INVALID', 'This trial is not waiting any more · الحصة دي مابقتش مستنية', 409)
  await checkTeacher(t.campusId, teacherUserId)
  if (t.teacherUserId === teacherUserId) return t
  const row = await prisma.trialLesson.update({ where: { id }, data: { teacherUserId } })
  await tellTeacher(row, user.id)
  return row
}

/** A new report link (the old one stops) + the WhatsApp message. The desk sends it by hand. */
export async function sendLink(user: User, id: string, origin: string) {
  const t = await one(user, id)
  if (!isStaff(user)) throw new TrialError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  if (t.status !== 'DONE') throw new TrialError('INVALID', 'The instructor has not answered yet · المدرب لسه ماجاوبش', 409)
  const suggestedGroupId = await freshGroup(t)
  const token = randomBytes(18).toString('base64url')
  await prisma.trialLesson.update({ where: { id }, data: { tokenHash: sha(token), sentAt: t.sentAt ?? new Date() } })
  const url = `${origin}/trial/${token}`
  const text = reportMessage({ childName: t.childName, parentName: t.parentName, url })
  return { url, text, whatsapp: whatsappLink(t.phone, text), groupChanged: suggestedGroupId !== t.suggestedGroupId, hasGroup: !!suggestedGroupId }
}

/** The family's page (no sign-in). First open tells the person who booked it. Never the instructor's private note. */
export async function publicReport(token: string) {
  if (!/^[\w-]{20,40}$/.test(token)) throw new TrialError('NOT_FOUND', 'Not found · مش موجود', 404)
  const t = await prisma.trialLesson.findUnique({ where: { tokenHash: sha(token) } })
  if (!t || t.status !== 'DONE') throw new TrialError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (!t.openedAt) {
    await prisma.trialLesson.update({ where: { id: t.id }, data: { openedAt: new Date() } })
    try {
      const { notifyUsers } = await import('@/lib/notifications/events')
      await notifyUsers([t.createdById], 'TRIAL_FILLED', { title: `The family opened the trial report: ${t.childName}`, message: 'A good time to call them', titleAr: `الأهل فتحوا تقرير الحصة التجريبية: ${t.childName}`, messageAr: 'وقت كويس تكلّمهم', relatedId: t.id })
    } catch { /* never breaks the page */ }
  }
  const groupId = await freshGroup(t)
  const [tried, sug, group, campus, teacher] = await Promise.all([
    prisma.level.findUnique({ where: { id: t.levelId }, select: { name: true, subject: { select: { name: true } } } }),
    t.suggestedLevelId ? prisma.level.findUnique({ where: { id: t.suggestedLevelId }, select: { name: true, subject: { select: { name: true } } } }) : null,
    groupId ? prisma.classSection.findUnique({ where: { id: groupId }, select: { id: true, className: true, sectionName: true, scheduleSlots: true, isActive: true, status: true, campus: { select: { name: true } } } }) : null,
    prisma.campus.findUnique({ where: { id: t.campusId }, select: { name: true, whatsapp: true, phone: true } }),
    t.teacherUserId ? prisma.teacher.findUnique({ where: { userId: t.teacherUserId }, select: { firstName: true } }) : null,
  ])
  const openGroup = group && group.isActive && group.status === 'ACTIVE' ? group : null
  const ask = whatsappLink(campus?.whatsapp || campus?.phone || '', `أهلاً، عندي سؤال عن تقرير الحصة التجريبية بتاعة ${t.childName.split(/\s+/)[0]}`)
  return {
    childFirst: t.childName.trim().split(/\s+/)[0], date: t.date,
    tried: tried ? `${tried.subject?.name ?? ''} — ${tried.name}` : '', instructor: teacher?.firstName ?? null,
    fit: t.fit as Fit, enjoy: t.enjoy ?? 2, strength: t.strength ?? '',
    suggested: sug ? `${sug.subject?.name ?? ''} — ${sug.name}` : null,
    group: openGroup ? { id: openGroup.id, name: `${openGroup.className} ${openGroup.sectionName}`.trim(), campus: openGroup.campus?.name ?? '', slots: openGroup.scheduleSlots } : null,
    branch: campus?.name ?? '', ask,
  }
}

/** Today: trials the instructor still has to answer (the day came) · reports ready that nobody sent · S1341: no instructor yet. */
export async function todayCounts(user: User) {
  const today = cairoToday()
  const staff = isStaff(user)
  const places = staff ? campusWhere(await loadPlaces(user)) : {}
  const [toFill, toSend, noTeacher] = await Promise.all([
    prisma.trialLesson.count({ where: { teacherUserId: user.id, status: 'BOOKED', date: { lte: today } } }),
    staff ? prisma.trialLesson.count({ where: { status: 'DONE', sentAt: null, ...places } }) : 0,
    staff ? prisma.trialLesson.count({ where: { status: 'BOOKED', teacherUserId: null, date: { lte: cairoTomorrow() }, ...places } }) : 0,
  ])
  return { toFill, toSend, noTeacher }
}
