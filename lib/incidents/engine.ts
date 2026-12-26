/**
 * S547 — the incident log (server only). Rules: ./rules.ts. Design: docs/design-incidents.md.
 * Reading: incidents:read = every incident of my places; without it only the ones I wrote. Nothing is deleted or edited: every step is
 * a new line with who and when. Families hear about their own child only; the partner reads a summary with no names.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission, type Action } from '@/lib/rbac'
import { cairoDateTimeToUtc, cairoToday } from '@/lib/dates/cairo'
import { isRealDay } from '@/lib/validation/day'
import { takeNumber } from '@/lib/ids/counter'
import { canSeeGroup, canSeeStudent, loadPlaces, visibleUserIds, type Who } from '@/lib/places/server'
import { allowsCampus, groupWhere, studentWhere } from '@/lib/places/rules'
import { KIND_TEXT, SEVERITIES, actSchema, closeProblem, nameInside, needsFollow, reportSchema, sameReport, savedNames, timeProblem, withoutNames, type Kind, type Report } from './rules'

export class IncidentError extends Error { constructor(public code: string, message: string, public status = 400, public openId?: string) { super(message) } }
const no = (code: string, message: string, status = 400): never => { throw new IncidentError(code, message, status) }
const can = (u: Who, a: Action) => checkPermission(u.role as never, 'incidents', a)
const groupName = (g: { className: string; sectionName: string } | null | undefined) => (g ? `${g.className} ${g.sectionName}`.trim() : null)

async function mineWhere(user: Who): Promise<Prisma.IncidentWhereInput> {
  if (!can(user, 'read')) return { createdById: user.id }
  const p = await loadPlaces(user)
  if (p.onlyGroups) return { createdById: user.id }
  if (p.all) return {}
  return { OR: [{ createdById: user.id }, { campusId: { in: p.campusIds.length ? p.campusIds : ['__none__'] } }, ...(p.groupIds.length ? [{ classSectionId: { in: p.groupIds } }] : [])] }
}

const include = { students: true, notes: { orderBy: { createdAt: 'asc' as const } } }
type Row = Prisma.IncidentGetPayload<{ include: typeof include }>

async function dress(user: Who, rows: Row[]) {
  const people = [...new Set(rows.flatMap((r) => [r.createdById, r.ownerId, ...r.notes.map((n) => n.byUserId), ...r.students.map((s) => s.toldById)]).filter((x): x is string => !!x))]
  const [students, groups, places, names] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => r.students.map((s) => s.studentId)))] } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true, familyMessages: true } }),
    prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId) } }, select: { id: true, name: true, partnerId: true } }),
    import('@/lib/contacts/contact-log').then((m) => m.staffNames(people)),
  ])
  const today = cairoToday(), now = new Date(), edit = can(user, 'update')
  return rows.map((r) => {
    const g = groups.find((x) => x.id === r.classSectionId), place = places.find((x) => x.id === r.campusId)
    return {
      id: r.id, number: r.number, kind: r.kind as Kind, severity: r.severity, status: r.status, at: r.happenedAt, where: r.whereText, text: r.text, witnesses: r.witnesses, action: r.action, thing: r.thing,
      place: place?.name ?? '—', partner: !!place?.partnerId, group: groupName(g), quietFamilies: g?.familyMessages === false,
      by: names.get(r.createdById) ?? '', mine: r.createdById === user.id, owner: r.ownerId ? names.get(r.ownerId) ?? null : null, ownerId: r.ownerId, followUpAt: r.followUpAt, due: needsFollow(r, today, now),
      partnerToldAt: r.partnerToldAt, closedAt: r.closedAt, closeNote: r.closeNote,
      students: r.students.map((s) => { const st = students.find((x) => x.id === s.studentId); return { id: s.studentId, name: st ? `${st.firstName} ${st.lastName}`.trim() : '—', firstName: st?.firstName ?? '', toldHow: s.toldHow, toldAt: s.toldAt, toldBy: s.toldById ? names.get(s.toldById) ?? null : null } }),
      // S2610: a note «for the management only» never reaches the instructor / the one who reported
      notes: r.notes.filter((n) => edit || !n.managersOnly).map((n) => ({ id: n.id, private: n.managersOnly, kind: n.kind, text: n.text, by: names.get(n.byUserId) ?? '', at: n.createdAt })),
      can: { act: edit, note: r.status !== 'CLOSED' && (edit || r.createdById === user.id) },
    }
  })
}
export type IncidentView = Awaited<ReturnType<typeof dress>>[number]

export interface IncidentFilter { status?: string; kind?: string; campusId?: string; studentId?: string; q?: string; from?: string; to?: string; id?: string }
export async function listIncidents(user: Who, f: IncidentFilter = {}) {
  const mine = await mineWhere(user)
  const where: Prisma.IncidentWhereInput = { AND: [mine,
    f.id ? { id: f.id } : {}, f.kind ? { kind: f.kind } : {}, f.campusId ? { campusId: f.campusId } : {}, f.studentId ? { students: { some: { studentId: f.studentId } } } : {},
    f.status === 'LIVE' ? { status: { not: 'CLOSED' } } : f.status ? { status: f.status } : {},
    f.from && isRealDay(f.from) ? { happenedAt: { gte: cairoDateTimeToUtc(f.from, '00:00') } } : {}, f.to && isRealDay(f.to) ? { happenedAt: { lt: new Date(cairoDateTimeToUtc(f.to, '00:00').getTime() + 86_400_000) } } : {},
    f.q ? { OR: [{ number: { contains: f.q } }, { text: { contains: f.q } }, { thing: { contains: f.q } }] } : {},
  ] }
  const month = cairoDateTimeToUtc(`${cairoToday().slice(0, 7)}-01`, '00:00')
  const [rows, live, thisMonth] = await Promise.all([
    prisma.incident.findMany({ where, include, orderBy: { happenedAt: 'desc' }, take: 300 }),
    prisma.incident.findMany({ where: { AND: [mine, { status: { not: 'CLOSED' } }] }, select: { status: true, severity: true, followUpAt: true, createdAt: true, partnerToldAt: true, students: { select: { toldHow: true } } } }),
    prisma.incident.count({ where: { AND: [mine, { happenedAt: { gte: month } }] } }),
  ])
  const today = cairoToday(), now = new Date()
  const list = await dress(user, rows)
  return {
    rows: list.sort((a, b) => Number(b.due) - Number(a.due) || b.at.getTime() - a.at.getTime()),
    totals: { open: live.length, due: live.filter((i) => needsFollow(i, today, now)).length, familyNotTold: live.filter((i) => i.students.some((s) => !s.toldHow)).length, thisMonth },
    can: { create: can(user, 'create'), act: can(user, 'update'), seesAll: can(user, 'read') },
  }
}

async function one(user: Who, id: string): Promise<Row> {
  const r = await prisma.incident.findFirst({ where: { AND: [{ id }, await mineWhere(user)] }, include })
  return r ?? no('NOT_FOUND', 'Report not found · البلاغ مش موجود', 404)
}
export const incidentView = async (user: Who, id: string) => (await dress(user, [await one(user, id)]))[0]

/** For the form: my groups and places; the children of one group; or children by name (no group). */
export async function reportOptions(user: Who, q: { groupId?: string | null; name?: string | null }) {
  const p = await loadPlaces(user)
  if (q.groupId) {
    if (!(await canSeeGroup(user, q.groupId))) no('NOT_FOUND', 'Group not found · الجروب مش موجود', 404)
    const rows = await prisma.studentEnrollment.findMany({ where: { classSectionId: q.groupId, status: 'ACTIVE' }, select: { student: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { student: { firstName: 'asc' } } })
    return { students: rows.map((r) => ({ id: r.student.id, name: `${r.student.firstName} ${r.student.lastName}`.trim() })) }
  }
  if (q.name && q.name.trim().length >= 2) {
    const n = q.name.trim()
    const rows = await prisma.student.findMany({ where: { AND: [studentWhere(p), { isActive: true, OR: [{ firstName: { contains: n } }, { lastName: { contains: n } }, { registrationNumber: { contains: n } }] }] }, select: { id: true, firstName: true, lastName: true }, take: 12 })
    return { students: rows.map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`.trim() })) }
  }
  const [groups, places] = await Promise.all([
    prisma.classSection.findMany({ where: { AND: [groupWhere(p), { status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' } }] }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true } } }, orderBy: { className: 'asc' }, take: 400 }),
    prisma.campus.findMany({ where: { isActive: true, ...(p.all ? {} : { id: { in: p.campusIds } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ])
  return { groups: groups.map((g) => ({ id: g.id, name: groupName(g)!, place: g.campus?.name ?? '' })), places }
}

/** Who hears about it: light / medium = the branch manager of the place (the management when there is none); serious = everybody in charge at once. */
async function ring(i: { id: string; number: string; kind: Kind; severity: string; campusId: string }, byUserId: string) {
  const place = await prisma.campus.findUnique({ where: { id: i.campusId }, select: { name: true } })
  const { managerUserIds, notifyUsers } = await import('@/lib/notifications/events')
  const all = await managerUserIds(i.campusId), serious = i.severity === 'SERIOUS', k = KIND_TEXT[i.kind]
  const branch = (await prisma.user.findMany({ where: { id: { in: all }, role: 'BRANCH_MANAGER' }, select: { id: true } })).map((u) => u.id)
  const who = (serious || !branch.length ? all : branch).filter((id) => id !== byUserId)
  await notifyUsers(who, 'INCIDENT_NEW', { title: `${serious ? 'SERIOUS — ' : ''}${k.en} at ${place?.name ?? ''}`, titleAr: `${serious ? 'خطيرة — ' : ''}${k.ar} في ${place?.name ?? ''}`, message: `${i.number}: open it and follow it up.`, messageAr: `${i.number}: افتحها وتابعها.`, relatedId: i.id }, { campusId: i.campusId })
}

/** The report this tap already made (null = none). The same words = the same report; other words are refused with the way to the first one, never dropped. */
async function already(user: Who, v: Report, at: Date) {
  const r = v.clientKey ? await prisma.incident.findUnique({ where: { clientKey: v.clientKey }, include }) : null
  if (!r) return null
  if (r.createdById !== user.id) return no('CONFLICT', 'Close the form, open it again and send · اقفل الشاشة وافتحها تاني وابعت', 409)
  if (!sameReport(v, at, r)) throw new IncidentError('ALREADY_REPORTED', `Already reported as ${r.number}; what you changed was not sent. Open it and write the change there · اتبلّغ عنها قبل كده برقم ${r.number}، واللي غيّرته ماتبعتش. افتح البلاغ واكتب التغيير فيه`, 409, r.id)
  return incidentView(user, r.id)
}

export async function report(user: Who, input: unknown) {
  if (!can(user, 'create')) no('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const v = reportSchema.parse(input)
  const at = cairoDateTimeToUtc(v.date, v.time), before = await already(user, v, at)
  if (before) return before
  const t = timeProblem(at, new Date())
  if (t) no('TIME', t === 'FUTURE' ? 'This time has not come yet · الوقت ده لسه ماجاش' : 'Older than a month: tell the management · أقدم من شهر: كلّم الإدارة')
  const p = await loadPlaces(user)
  let campusId = v.campusId ?? '', classSectionId: string | null = null
  if (v.classSectionId) {
    const g = await prisma.classSection.findUnique({ where: { id: v.classSectionId }, select: { id: true, campusId: true } })
    if (!g || !(await canSeeGroup(user, v.classSectionId))) return no('NOT_FOUND', 'Group not found · الجروب مش موجود', 404)
    campusId = g.campusId; classSectionId = g.id
  } else if (!allowsCampus(p, campusId) || !(await prisma.campus.count({ where: { id: campusId } }))) no('PLACE', 'Choose one of your places · اختار مكان من أماكنك')
  const studentIds = [...new Set(v.studentIds)]
  for (const id of studentIds) if (!(await canSeeStudent(user, id))) no('NOT_FOUND', 'Student not found · الطالب مش موجود', 404)
  const number = await takeNumber(prisma, { prefix: `TN-INC-${cairoToday().slice(0, 4)}-`, pad: 5, table: 'Incident', column: 'number' })
  const told = v.toldInPerson ? { toldHow: 'IN_PERSON', toldAt: new Date(), toldById: user.id } : {}
  let row: { id: string }
  try {
    row = await prisma.incident.create({
      data: {
        number, kind: v.kind, severity: v.severity, campusId, classSectionId, happenedAt: at, whereText: v.whereText || null, text: v.text, witnesses: v.witnesses || null, action: v.action || null, thing: v.thing || null, clientKey: v.clientKey || null, createdById: user.id,
        students: { create: studentIds.map((studentId) => ({ studentId, ...told })) },
        notes: { create: [{ kind: 'REPORTED', byUserId: user.id }, ...(v.toldInPerson ? [{ kind: 'FAMILY_TOLD', text: 'IN_PERSON', byUserId: user.id }] : [])] },
      }, select: { id: true },
    })
  } catch (e) {
    // two taps at the same moment: the first one is the report
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && v.clientKey) { const first = await already(user, v, at); if (first) return first }
    throw e
  }
  await ring({ id: row.id, number, kind: v.kind, severity: v.severity, campusId }, user.id)
  return incidentView(user, row.id)
}

/** Every name that must not leave in the words of these reports: the children in them and the others of their groups (a report may say «زياد زقّه» without choosing زياد). */
export async function namesAround(ids: string[]): Promise<Map<string, { id: string; names: string[] }[]>> {
  const rows = await prisma.incident.findMany({ where: { id: { in: ids } }, select: { id: true, classSectionId: true, students: { select: { studentId: true } } } })
  const groups = [...new Set(rows.map((r) => r.classSectionId).filter((x): x is string => !!x))]
  const enrolled = groups.length ? await prisma.studentEnrollment.findMany({ where: { classSectionId: { in: groups } }, select: { classSectionId: true, studentId: true } }) : []
  const inside = (r: (typeof rows)[number]) => new Set([...r.students.map((s) => s.studentId), ...enrolled.filter((e) => e.classSectionId === r.classSectionId).map((e) => e.studentId)])
  const all = [...new Set(rows.flatMap((r) => [...inside(r)]))]
  const kids = new Map((await prisma.student.findMany({ where: { id: { in: all } }, select: { id: true, firstName: true, lastName: true, fullNameAr: true, fullNameEn: true } })).map((s) => [s.id, { id: s.id, names: savedNames(s) }]))
  return new Map(rows.map((r) => [r.id, [...inside(r)].flatMap((id) => kids.get(id) ?? [])]))
}

export async function act(user: Who, id: string, input: unknown) {
  const v = actSchema.parse(input), r = await one(user, id), edit = can(user, 'update')
  if (v.action !== 'NOTE' && !edit) no('FORBIDDEN', 'A manager does this · المدير هو اللي بيعمل دي', 403)
  if (v.action === 'NOTE' && !edit && r.createdById !== user.id) no('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const line = (kind: string, text?: string | null, managersOnly = false) => prisma.incidentNote.create({ data: { incidentId: r.id, kind, text: text || null, managersOnly, byUserId: user.id } })
  const working = r.status === 'OPEN' ? { status: 'FOLLOW_UP' } : {}
  /** a change of the report itself; somebody may have closed it since it was read: it stays closed */
  const put = (data: Prisma.IncidentUpdateManyMutationInput) => prisma.incident.updateMany({ where: { id: r.id, status: { not: 'CLOSED' } }, data })
  const closedNow = () => no('CLOSED', 'It is closed: open it again first · البلاغ اتقفل: افتحه تاني الأول', 409)
  const kids = async () => (await namesAround([r.id])).get(r.id) ?? []
  if (r.status === 'CLOSED' && v.action !== 'REOPEN') closedNow()
  switch (v.action) {
    case 'NOTE': await prisma.$transaction([line('NOTE', v.text, edit && !!v.managersOnly), ...(edit ? [put(working)] : [])]); break
    case 'SEVERITY':
      if (v.severity === r.severity) break
      // S2704: only the one who really changed it writes the line and rings
      let from: string = r.severity
      while (!(await prisma.incident.updateMany({ where: { id: r.id, severity: from, status: { not: 'CLOSED' } }, data: { severity: v.severity } })).count) {
        const now = await prisma.incident.findUnique({ where: { id: r.id }, select: { status: true, severity: true } })
        if (!now || now.status === 'CLOSED') return closedNow()
        // S2715: somebody else changed it at the same moment: the stricter of the two stays, whoever came first
        if (SEVERITIES.indexOf(now.severity as never) >= SEVERITIES.indexOf(v.severity)) return incidentView(user, r.id)
        from = now.severity
      }
      await line('NOTE', `SEVERITY:${from}>${v.severity}`)
      // it turned out to be serious: the people in charge hear it now, not only the branch
      if (v.severity === 'SERIOUS') await ring({ id: r.id, number: r.number, kind: r.kind as Kind, severity: v.severity, campusId: r.campusId }, user.id)
      break
    case 'TOLD': {
      const s = r.students.find((x) => x.studentId === v.studentId) ?? no('NOT_FOUND', 'Student not found · الطالب مش موجود', 404)
      if (v.how === 'APP') {
        const g = r.classSectionId ? await prisma.classSection.findUnique({ where: { id: r.classSectionId }, select: { familyMessages: true } }) : null
        if (g?.familyMessages === false) no('SCHOOL_TELLS', 'The school talks to these families: tell the school · المدرسة هي اللي بتكلم الأهالي دي: بلّغ المدرسة', 409)
        const text = v.text ?? ''
        if (text.length < 10) no('TEXT', 'Write the message to the family · اكتب الرسالة للأهل')
        const around = await kids(), own = around.find((x) => x.id === v.studentId)?.names ?? []
        // his own family may read his name, also when another «أحمد» is there
        const other = nameInside(withoutNames(text, own), around.filter((x) => x.id !== v.studentId).flatMap((x) => x.names))
        if (other) no('NAMES', `Another child's name is in the message: «${other}» · اسم طفل تاني مكتوب في الرسالة: «${other}»`)
        const { notifyFamilies } = await import('@/lib/notifications/events')
        const sent = await notifyFamilies([v.studentId], 'INCIDENT_FAMILY', (st) => ({ title: `About ${st.firstName}`, titleAr: `بخصوص ${st.firstName}`, message: text, messageAr: text, relatedId: r.id }), { includeStudent: false })
        if (!sent) no('NOT_SENT', 'This family has no account in the app: call them · الأسرة مالهاش حساب في التطبيق: كلّمهم', 409)
      }
      await prisma.$transaction([
        prisma.incidentStudent.update({ where: { id: s.id }, data: { toldHow: v.how, toldAt: new Date(), toldById: user.id } }),
        line('FAMILY_TOLD', `${v.how}${v.text ? `: ${v.text}` : ''}`), put(working),
      ])
      break
    }
    case 'PARTNER': {
      const place = await prisma.campus.findUnique({ where: { id: r.campusId }, select: { partnerId: true } })
      if (!place?.partnerId) return no('NO_PARTNER', 'This is not a partner’s place · المكان ده مش بتاع شريك')
      const name = nameInside(v.text, (await kids()).flatMap((x) => x.names))
      if (name) no('NAMES', `No child names to the partner: «${name}» · ماينفعش اسم طفل في كلام الشريك: «${name}»`)
      if (!(await put({ partnerToldAt: new Date(), ...working })).count) closedNow()
      await line('PARTNER_TOLD', v.text)
      const { managersOf } = await import('./partner')
      const { notifyUsers } = await import('@/lib/notifications/events')
      const k = KIND_TEXT[r.kind as Kind]
      await notifyUsers(await managersOf(place.partnerId, r.campusId), 'INCIDENT_PARTNER', { title: `Something happened at your place: ${k.en}`, titleAr: `حاجة حصلت في المكان عندكم: ${k.ar}`, message: v.text, messageAr: v.text, relatedId: r.id })
      break
    }
    case 'FOLLOW': {
      if (v.date < cairoToday()) no('DATE', 'Choose today or later · اختار النهارده أو بعده')
      if (v.ownerId) {
        const seen = await visibleUserIds(user)
        const u = await prisma.user.findFirst({ where: { id: v.ownerId, isActive: true }, select: { id: true, role: true } })
        // the owner of the follow-up must be able to open it
        if (!u || (seen && !seen.includes(v.ownerId)) || !(await prisma.incident.count({ where: { AND: [{ id: r.id }, await mineWhere({ id: u.id, role: String(u.role) })] } }))) no('OWNER', 'This person cannot open the report: choose a manager · الشخص ده مايقدرش يفتح البلاغ: اختار مدير')
      }
      if (!(await put({ status: 'FOLLOW_UP', followUpAt: v.date, ...(v.ownerId !== undefined && { ownerId: v.ownerId || null }) })).count) closedNow()
      await line('FOLLOW_UP', `${v.date}${v.text ? `: ${v.text}` : ''}`)
      break
    }
    case 'CLOSE': {
      if (closeProblem(r)) no('TELL_FAMILY', 'Tell the family of every child first · بلّغ أهل كل طفل الأول', 409)
      // the follow-up day stays on it: opened again, it is back in the list as it was
      const done = await put({ status: 'CLOSED', closedAt: new Date(), closedById: user.id, closeNote: v.text })
      if (done.count) await line('CLOSED', v.text)
      break
    }
    case 'REOPEN': {
      const done = await prisma.incident.updateMany({ where: { id: r.id, status: 'CLOSED' }, data: { status: 'FOLLOW_UP', closedAt: null, closedById: null, closeNote: null } })
      if (!done.count) no('OPEN', 'It is open already · البلاغ مفتوح أصلًا', 409)
      await line('REOPENED', v.text)
    }
  }
  return incidentView(user, r.id)
}

// ── the rest of the system ──────────────────────────────────────────────────

export async function incidentsDue(user: Who): Promise<number> {
  const rows = await prisma.incident.findMany({ where: { AND: [await mineWhere(user), { status: { not: 'CLOSED' } }] }, select: { status: true, severity: true, followUpAt: true, createdAt: true } })
  const today = cairoToday(), now = new Date()
  return rows.filter((r) => needsFollow(r, today, now)).length
}
/** the automatic task: one per incident and follow-up day */
export async function incidentsForTasks() {
  const rows = await prisma.incident.findMany({ where: { status: { not: 'CLOSED' } }, select: { id: true, number: true, kind: true, campusId: true, ownerId: true, status: true, severity: true, followUpAt: true, createdAt: true } })
  const today = cairoToday(), now = new Date()
  return rows.filter((r) => needsFollow(r, today, now)).map((r) => ({ id: r.id, ref: `${r.id}:${r.followUpAt ?? 'new'}`, title: `${KIND_TEXT[r.kind as Kind]?.ar ?? ''} ${r.number}`, campusId: r.campusId, ownerId: r.ownerId }))
}
