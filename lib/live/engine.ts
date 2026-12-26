/**
 * Item 8-أ (owner 3/12) — the live classroom. Pure rules: ./rules.ts. Tables LiveClass, LiveJoin.
 *  - the instructor (or a manager of the group) starts the live lesson from the group's lessons: a 6-digit code + a projector link
 *    (no sign-in on the classroom computer: S177 / S231)
 *  - a signed-in student joins at once (S82 own phone); a shared device joins with the code + his name and waits for the
 *    instructor's OK (owner: nobody joins from home in a classmate's name)
 *  - every device follows the instructor's step; «eyes on me» locks the screens; a wall shows who follows / is away / gone (S180)
 *  - the content of the whole lesson is sent once (S233); the 3-second call is tiny (S225)
 *  - attendance: joined = present (late after 5 minutes), the instructor confirms and saves through the normal attendance API
 *  - the lesson comes only from the published curriculum (S200: the instructor cannot change it here)
 */
import { randomBytes, randomInt } from 'crypto'
import { prisma } from '@/lib/prisma'
import { canManageGroupLessons, studentSafeData } from '@/lib/lms/engine'
import { readPlan } from '@/lib/lesson-plan/rules'
import { visibleTo } from '@/lib/curriculum/blocks'
import { addRoomIp, attendanceFromLive, classCode, clampStep, deviceState, lateMinutes, liveSteps, nameFree, outsideRoom, shortName } from './rules'

type Who = { id: string; role: string; campusId?: string | null }
export class LiveError extends Error { constructor(public code: string, message: string) { super(message) } }
const fail = (code: string, en: string, ar: string) => { throw new LiveError(code, `${en} · ${ar}`) }
const token = () => randomBytes(18).toString('base64url')
const OPEN_HOURS = 6

const openWhere = () => ({ endedAt: null, startedAt: { gte: new Date(Date.now() - OPEN_HOURS * 3_600_000) } })

/** security review 2 (9/12): the join / projector links stop giving the lesson 2 hours after the live lesson ended. */
const endedLongAgo = (endedAt: Date | null) => !!endedAt && Date.now() - endedAt.getTime() > 2 * 3600_000

async function stepsOf(sessionId: string) {
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId }, select: { id: true, order: true, type: true, audience: true, titleEn: true, titleAr: true, data: true } })
  return liveSteps(blocks)
}

/** Start (or reopen) the live lesson of a group. */
export async function startLive(user: Who, groupId: string, sessionId: string) {
  if (!(await canManageGroupLessons(user, groupId))) fail('FORBIDDEN', 'Not your group', 'مش جروبك')
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { curriculumEditionId: true, levelId: true } })
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { id: true, editionId: true, plan: true } })
  const ed = s ? await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { levelId: true, status: true } }) : null
  if (!g || !s || !ed || ed.levelId !== g.levelId || !['PUBLISHED', 'ARCHIVED'].includes(ed.status)) fail('INVALID', 'This lesson is not in the group’s published curriculum', 'الدرس ده مش في منهج الجروب المنشور')
  const guide = await (await import('@/lib/guide-access/engine')).guideFor(user, sessionId)
  if (guide && !guide.open) fail('GUIDE_CLOSED', 'This session is not open now', 'الحصة دي مش مفتوحة دلوقتي')
  // a practical session may have a plan for the instructor and nothing on the children's screens
  if (!(await stepsOf(sessionId)).length && !readPlan(s!.plan)?.parts.length) fail('EMPTY', 'The lesson has nothing for students yet', 'الدرس لسه مفيهوش حاجة للطلاب')
  const open = await prisma.liveClass.findFirst({ where: { groupId, sessionId, ...openWhere() }, select: { id: true } })
  if (open) return { id: open.id, reopened: true }
  const old = await prisma.liveClass.findMany({ where: { groupId, endedAt: null }, select: { id: true } })
  await prisma.liveClass.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { endedAt: new Date() } })
  for (const o of old) await (await import('@/lib/lesson-plan/engine')).freezePlan(o.id)
  for (let i = 0; i < 6; i++) {
    const code = classCode(() => randomInt(0, 1_000_000) / 1_000_000) // security review 2: crypto, not Math.random
    if (await prisma.liveClass.findFirst({ where: { code, ...openWhere() }, select: { id: true } })) continue
    const l = await prisma.liveClass.create({ data: { groupId, sessionId, code, displayToken: token(), startedById: user.id } })
    await tellOnlineGroup(groupId, code)
    return { id: l.id, reopened: false }
  }
  fail('BUSY', 'Try again', 'جرّب تاني')
}

/** S2059: an online / hybrid group hears that the live lesson started (children in the branch room need no message). Never throws. */
async function tellOnlineGroup(groupId: string, code: string) {
  try {
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { deliveryMode: true, className: true, sectionName: true } })
    if (!g || g.deliveryMode === 'PHYSICAL') return
    const kids = (await roster(groupId)).map((r) => r.studentId)
    const group = [g.className, g.sectionName].filter(Boolean).join(' ')
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies(kids, 'LIVE_STARTED', (st) => ({
      title: `The live lesson of ${group} started`, titleAr: `الحصة المباشرة لـ ${group} بدأت`,
      message: `${st.firstName} can join now from «Live lesson» — code ${code}.`, messageAr: `${st.firstName} يقدر يدخل دلوقتي من «الحصة المباشرة» — الكود ${code}.`,
      relatedId: groupId,
    }), { includeStudent: true })
  } catch (e) { console.error('[LIVE_TELL]', e) }
}

async function ownLive(user: Who, id: string) {
  const l = await prisma.liveClass.findUnique({ where: { id } })
  if (!l) fail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  if (!(await canManageGroupLessons(user, l!.groupId))) fail('FORBIDDEN', 'Not your group', 'مش جروبك')
  return l!
}

async function roster(groupId: string) {
  return prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { id: true, studentId: true, student: { select: { firstName: true, lastName: true } } }, orderBy: { student: { firstName: 'asc' } } })
}

/** The instructor's remote: steps (with instructor notes), the wall of devices, waiting names, attendance draft. */
export async function liveForStaff(user: Who, id: string, ip: string | null = null) {
  const l = await ownLive(user, id)
  await noteRoomIp(l.id, l.roomIps, ip)
  const roomIps = (addRoomIp(l.roomIps, ip) ?? (Array.isArray(l.roomIps) ? l.roomIps : [])) as string[]
  const [blocks, joins, people, session, group] = await Promise.all([
    prisma.curriculumBlock.findMany({ where: { sessionId: l.sessionId }, select: { id: true, order: true, type: true, audience: true, titleEn: true, titleAr: true, data: true }, orderBy: { order: 'asc' } }),
    prisma.liveJoin.findMany({ where: { liveId: id } }),
    roster(l.groupId),
    prisma.curriculumSession.findUnique({ where: { id: l.sessionId }, select: { number: true, titleAr: true, titleEn: true, instructorNotes: true } }),
    prisma.classSection.findUnique({ where: { id: l.groupId }, select: { className: true, sectionName: true } }),
  ])
  const steps = liveSteps(blocks)
  const now = new Date()
  const names = new Map(people.map((p) => [p.studentId, `${p.student.firstName} ${p.student.lastName}`]))
  return {
    feedback: l.feedback, feedbackNote: l.feedbackNote,
    id: l.id, code: l.code, displayToken: l.displayToken, step: l.step, locked: l.locked, version: l.version, startedAt: l.startedAt, endedAt: l.endedAt, attendanceSavedAt: l.attendanceSavedAt,
    group: { id: l.groupId, name: `${group?.className ?? ''} ${group?.sectionName ?? ''}`.trim() },
    lesson: { number: session?.number ?? 0, title: session?.titleAr || session?.titleEn || '', notes: session?.instructorNotes ?? null },
    steps: steps.map((b) => ({ id: b.id, type: b.type, titleEn: b.titleEn, titleAr: b.titleAr })),
    // instructor-only parts are shown to him beside the step that follows them
    notes: blocks.filter((b) => !visibleTo(b.audience, 'STUDENT')).map((b) => ({ id: b.id, order: b.order, titleEn: b.titleEn, titleAr: b.titleAr, data: b.data })),
    joins: joins.map((j) => ({ studentId: j.studentId, name: names.get(j.studentId) ?? '—', viaAccount: j.viaAccount, approved: j.approved, late: j.late, state: deviceState(j, now, l.step), outside: outsideRoom(j, roomIps) })),
    attendance: attendanceFromLive(people.map((p) => ({ id: p.id, studentId: p.studentId })), joins.map((j) => ({ studentId: j.studentId, approved: j.approved, late: j.late }))).map((a) => ({ ...a, name: names.get(a.studentId) ?? '—' })),
  }
}

/** Remote buttons: step, lock, approve / refuse a name, end. Every change moves the version (the devices pick it up). */
export async function controlLive(user: Who, id: string, v: { step?: number; locked?: boolean; approve?: string; refuse?: string; end?: boolean; attendanceSaved?: boolean; feedback?: number; feedbackNote?: string | null }) {
  const l = await ownLive(user, id)
  const afterEnd = v.attendanceSaved || v.feedback !== undefined
  if (l.endedAt && !afterEnd) fail('ENDED', 'The live lesson ended', 'الحصة المباشرة خلصت')
  const data: Record<string, unknown> = {}
  if (v.step !== undefined) data.step = clampStep(v.step, (await stepsOf(l.sessionId)).length)
  if (v.locked !== undefined) data.locked = !!v.locked
  if (v.end) data.endedAt = new Date()
  if (v.attendanceSaved) data.attendanceSavedAt = new Date()
  if (v.feedback !== undefined) { data.feedback = Math.min(3, Math.max(1, Math.round(v.feedback))); data.feedbackNote = v.feedbackNote?.trim().slice(0, 2000) || null }
  if (v.approve === 'ALL') {
    // security review 2: «let all in» skips names taken outside the classroom network (each one is let in by hand)
    const roomIps = (Array.isArray(l.roomIps) ? l.roomIps : []) as string[]
    const waiting = await prisma.liveJoin.findMany({ where: { liveId: id, approved: false }, select: { id: true, viaAccount: true, ip: true } })
    const ok = waiting.filter((j) => !outsideRoom(j, roomIps)).map((j) => j.id)
    if (ok.length) await prisma.liveJoin.updateMany({ where: { id: { in: ok } }, data: { approved: true } })
  } else if (v.approve) await prisma.liveJoin.updateMany({ where: { liveId: id, approved: false, studentId: v.approve }, data: { approved: true } })
  if (v.refuse) await prisma.liveJoin.deleteMany({ where: { liveId: id, studentId: v.refuse, viaAccount: false } })
  await prisma.liveClass.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
  if (v.end) await (await import('@/lib/lesson-plan/engine')).freezePlan(id)
  return { ok: true }
}

/** Public (shared device): the open class of a code and its names (first name + initial), which are taken. */
export async function rosterByCode(code: string) {
  const l = await prisma.liveClass.findFirst({ where: { code, ...openWhere() }, select: { id: true, groupId: true } })
  if (!l) fail('NOT_FOUND', 'No live lesson with this code now', 'مفيش حصة مباشرة بالكود ده دلوقتي')
  const [people, joins] = await Promise.all([roster(l!.groupId), prisma.liveJoin.findMany({ where: { liveId: l!.id }, select: { studentId: true, deviceKey: true, viaAccount: true } })])
  const taken = new Map(joins.map((j) => [j.studentId, j.viaAccount ? 'account' : j.deviceKey]))
  return { names: people.map((p) => ({ studentId: p.studentId, name: shortName(p.student.firstName, p.student.lastName), taken: taken.has(p.studentId) && !!taken.get(p.studentId) })) }
}

/** Public: a shared device takes a name (waits for the instructor). */
export async function joinByName(code: string, studentId: string, deviceKey: string, ip: string | null = null) {
  const l = await prisma.liveClass.findFirst({ where: { code, ...openWhere() }, select: { id: true, groupId: true, startedAt: true } })
  if (!l) fail('NOT_FOUND', 'No live lesson with this code now', 'مفيش حصة مباشرة بالكود ده دلوقتي')
  if (!(await prisma.studentEnrollment.count({ where: { classSectionId: l!.groupId, studentId, status: 'ACTIVE' } }))) fail('NOT_IN_GROUP', 'Not in this group', 'مش في الجروب ده')
  const had = await prisma.liveJoin.findUnique({ where: { liveId_studentId: { liveId: l!.id, studentId } } })
  if (!nameFree(had, deviceKey)) fail('TAKEN', 'This name is already on another device — ask the instructor', 'الاسم ده داخل من جهاز تاني — كلّم المدرب')
  if (had) return { token: had.token }
  // security review 2 (9/12): one device = one name (a second name needs the instructor to remove the first)
  if (await prisma.liveJoin.count({ where: { liveId: l!.id, deviceKey, studentId: { not: studentId } } })) fail('DEVICE_USED', 'This device already joined with another name — ask the instructor', 'الجهاز ده داخل باسم تاني — كلّم المدرب')
  const now = new Date()
  const j = await prisma.liveJoin.create({ data: { liveId: l!.id, studentId, deviceKey, ip: ip?.slice(0, 64) ?? null, token: token(), viaAccount: false, approved: false, late: lateMinutes(l!.startedAt, now), lastSeenAt: now } })
  await prisma.liveClass.update({ where: { id: l!.id }, data: { version: { increment: 1 } } })
  return { token: j.token }
}

/** A signed-in student: the open live lesson of one of his groups → joined at once. */
export async function joinByAccount(studentId: string) {
  const groups = (await prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE' }, select: { classSectionId: true } })).map((e) => e.classSectionId)
  const l = await prisma.liveClass.findFirst({ where: { groupId: { in: groups.length ? groups : ['-'] }, ...openWhere() }, orderBy: { startedAt: 'desc' }, select: { id: true, startedAt: true } })
  if (!l) return null
  const had = await prisma.liveJoin.findUnique({ where: { liveId_studentId: { liveId: l.id, studentId } } })
  const now = new Date()
  if (had) {
    if (!had.approved || had.deviceKey) await prisma.liveJoin.update({ where: { id: had.id }, data: { approved: true, viaAccount: true, deviceKey: null } })
    return { token: had.token }
  }
  const j = await prisma.liveJoin.create({ data: { liveId: l.id, studentId, token: token(), viaAccount: true, approved: true, late: lateMinutes(l.startedAt, now), lastSeenAt: now } })
  await prisma.liveClass.update({ where: { id: l.id }, data: { version: { increment: 1 } } })
  return { token: j.token }
}

/** security review 2: remember the classroom address (projector / remote) — only when it is new. */
async function noteRoomIp(id: string, list: unknown, ip: string | null) {
  const next = addRoomIp(list, ip)
  if (next) await prisma.liveClass.update({ where: { id }, data: { roomIps: next } }).catch(() => undefined)
}

/** The tiny 3-second call of a student device (also its heartbeat). */
export async function pollStudent(tok: string, seen: { hidden?: boolean; step?: number | null }) {
  const j = await prisma.liveJoin.findUnique({ where: { token: tok }, select: { id: true, approved: true, liveId: true, studentId: true } })
  if (!j) fail('NOT_FOUND', 'Join again', 'ادخل تاني')
  await prisma.liveJoin.update({ where: { id: j!.id }, data: { lastSeenAt: new Date(), hidden: !!seen.hidden, step: seen.step ?? null } })
  const l = await prisma.liveClass.findUnique({ where: { id: j!.liveId }, select: { step: true, locked: true, version: true, endedAt: true } })
  return { approved: j!.approved, step: l!.step, locked: l!.locked, version: l!.version, ended: !!l!.endedAt }
}

/** The projector's call. */
export async function pollScreen(displayToken: string, ip: string | null = null) {
  const l = await prisma.liveClass.findUnique({ where: { displayToken }, select: { roomIps: true, id: true, step: true, locked: true, version: true, endedAt: true, code: true } })
  if (!l) fail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  await noteRoomIp(l!.id, l!.roomIps, ip)
  const joined = await prisma.liveJoin.count({ where: { liveId: l!.id, approved: true } })
  return { step: l!.step, locked: l!.locked, version: l!.version, ended: !!l!.endedAt, code: l!.code, joined, plan: await (await import('@/lib/lesson-plan/teams')).screenPlan(l!.id) }
}

/** The whole lesson once (S233): student parts with media through the live link. For a student (approved) or the projector. */
export async function liveContent(tok: string, kind: 'student' | 'screen') {
  const l = kind === 'screen'
    ? await prisma.liveClass.findUnique({ where: { displayToken: tok } })
    : await (async () => { const j = await prisma.liveJoin.findUnique({ where: { token: tok }, select: { approved: true, liveId: true } }); if (!j?.approved) fail('WAITING', 'Waiting for the instructor', 'مستني المدرب'); return prisma.liveClass.findUnique({ where: { id: j!.liveId } }) })()
  if (!l) fail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  if (endedLongAgo(l!.endedAt)) fail('ENDED', 'This live lesson has ended', 'الحصة المباشرة خلصت')
  const [steps, session] = await Promise.all([stepsOf(l!.sessionId), prisma.curriculumSession.findUnique({ where: { id: l!.sessionId }, select: { titleAr: true, titleEn: true, number: true } })])
  const q = `t=${encodeURIComponent(tok)}&k=${kind}`
  return {
    title: session?.titleAr || session?.titleEn || '', number: session?.number ?? 0,
    steps: steps.map((b) => {
      // security review 2 (9/12): the same filter as the lessons page — no answers, hidden tests, files or private media ids
      const raw = (b.data ?? {}) as Record<string, unknown> & { media?: { publicId?: string } }
      const { media, protected: _p, ...d } = studentSafeData(b.type, raw, `live:${l!.id}`, b.id) as Record<string, unknown> & { media?: { publicId?: string; format?: string }; protected?: unknown }
      return { id: b.id, type: b.type, audience: b.audience, titleEn: b.titleEn, titleAr: b.titleAr, data: { ...d, ...(_p ? { protected: true } : {}), ...(media?.publicId ? { mediaUrl: `/api/live/media/${b.id}?${q}`, mediaFormat: media.format } : {}) } }
    }),
  }
}

/** Media of a live step (checks the token and that the part is in the live lesson). */
export async function liveMedia(tok: string, kind: string, blockId: string) {
  const liveId = kind === 'screen'
    ? (await prisma.liveClass.findUnique({ where: { displayToken: tok }, select: { id: true } }))?.id
    : (await prisma.liveJoin.findFirst({ where: { token: tok, approved: true }, select: { liveId: true } }))?.liveId
  if (!liveId) fail('FORBIDDEN', 'Not allowed', 'مش مسموح')
  const l = await prisma.liveClass.findUnique({ where: { id: liveId! }, select: { sessionId: true, endedAt: true } })
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { sessionId: true, audience: true, data: true } })
  if (!b || b.sessionId !== l?.sessionId || !visibleTo(b.audience, 'STUDENT')) fail('NOT_FOUND', 'File not found', 'الملف مش موجود')
  if (endedLongAgo(l!.endedAt)) fail('ENDED', 'This live lesson has ended', 'الحصة المباشرة خلصت')
  return (b!.data as { media?: { publicId?: string; resourceType?: 'image' | 'video' | 'raw'; format?: string } })?.media ?? null
}

/** S224 pilot: the recent live lessons of the person's places — group, instructor, who joined, attendance saved, the instructor's opinion. */
export async function listLives(user: Who, days = 30) {
  const { loadPlaces } = await import('@/lib/places/server')
  const { groupWhere } = await import('@/lib/places/rules')
  const p = await loadPlaces(user)
  const groups = await prisma.classSection.findMany({ where: groupWhere(p), select: { id: true, className: true, sectionName: true } })
  const gName = new Map(groups.map((g) => [g.id, `${g.className} ${g.sectionName}`.trim()]))
  const lives = await prisma.liveClass.findMany({ where: { groupId: { in: groups.map((g) => g.id).concat('-') }, startedAt: { gte: new Date(Date.now() - Math.min(Math.max(days, 1), 365) * 86_400_000) } }, orderBy: { startedAt: 'desc' }, take: 300 })
  const [joins, sessions, starters] = await Promise.all([
    prisma.liveJoin.groupBy({ by: ['liveId'], where: { liveId: { in: lives.map((l) => l.id) }, approved: true }, _count: { _all: true } }),
    prisma.curriculumSession.findMany({ where: { id: { in: lives.map((l) => l.sessionId) } }, select: { id: true, number: true, titleAr: true, titleEn: true } }),
    (await import('@/lib/contacts/contact-log')).staffNames(lives.map((l) => l.startedById)),
  ])
  const sName = new Map(sessions.map((x) => [x.id, `${x.number}. ${x.titleAr || x.titleEn}`]))
  return lives.map((l) => ({
    id: l.id, group: gName.get(l.groupId) ?? '—', lesson: sName.get(l.sessionId) ?? '—', by: starters.get(l.startedById) ?? '—', startedAt: l.startedAt,
    minutes: l.endedAt ? Math.round((l.endedAt.getTime() - l.startedAt.getTime()) / 60_000) : null, joined: joins.find((j) => j.liveId === l.id)?._count._all ?? 0,
    attendanceSaved: !!l.attendanceSavedAt, feedback: l.feedback, feedbackNote: l.feedbackNote, open: !l.endedAt,
  }))
}
