/** 3-أ — the practical work in teams, on the server. Rules: ./team-rules.ts. Tables LiveTeam, LiveTeamLog, PracticeEvidence. */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { linkAllowed } from '@/lib/community/rules'
import { shortName } from '@/lib/live/rules'
import { livePlanOf, logsOf, planFail, programOfLive, qualitySettings } from './engine'
import { isTeamPart, PART_LABEL, type LessonPlan, type PlanPart } from './rules'
import { boardOrder, cleanScore, confirmPoint, EVIDENCE_KINDS, MAX_PHOTO, needsPiece, photoType, planPoints, rungs, scorePct, splitTeams, teamMove, withRoles, type Member, type Score, type TeamMove } from './team-rules'

type Who = { id: string; role: string; campusId?: string | null }
const json = (v: unknown) => v as Prisma.InputJsonValue
const membersOf = (v: unknown) => (Array.isArray(v) ? (v as Member[]) : [])

/** The children in the class now: joined on a device, else everyone of the group (no devices). */
async function present(liveId: string, groupId: string) {
  const [joins, people] = await Promise.all([
    prisma.liveJoin.findMany({ where: { liveId, approved: true }, select: { studentId: true } }),
    prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { studentId: true, student: { select: { firstName: true, lastName: true } } }, orderBy: { student: { firstName: 'asc' } } }),
  ])
  const all = people.map((p) => ({ studentId: p.studentId, name: shortName(p.student.firstName, p.student.lastName) })), here = new Set(joins.map((j) => j.studentId))
  return { all, here: here.size ? all.filter((p) => here.has(p.studentId)) : all }
}
const turnOf = (groupId: string, startedAt: Date) => prisma.liveClass.count({ where: { groupId, startedAt: { lt: startedAt } } })

/** The first practical part makes the teams (once). */
export async function ensureTeams(liveId: string) {
  if (await prisma.liveTeam.count({ where: { liveId } })) return
  const x = await livePlanOf(liveId)
  if (!x?.plan) return
  const [{ here }, turn, program] = await Promise.all([present(liveId, x.live.groupId), turnOf(x.live.groupId, x.live.startedAt), programOfLive(x.live.sessionId)])
  const teams = splitTeams(here, x.plan.perTeam, turn, program)
  // unique (live, number): two presses at once make them once
  if (teams.length) await prisma.liveTeam.createMany({ data: teams.map((m, i) => ({ liveId, number: i + 1, members: json(m) })), skipDuplicates: true })
}

type TeamRow = NonNullable<Awaited<ReturnType<typeof prisma.liveTeam.findUnique>>>
const stateOf = (t: TeamRow) => ({ status: t.status, point: t.point, rung: t.rung, pieceOk: t.pieceOk })
const showTeam = (t: TeamRow, plan: LessonPlan) => ({ id: t.id, number: t.number, members: membersOf(t.members), ...stateOf(t), stuckOn: t.stuckOn, since: t.since, score: (t.score as Score | null) ?? null, later: t.later, points: planPoints(plan), needsPiece: needsPiece(plan), rungs: rungs(plan) })

async function ownLive(user: Who, liveId: string) {
  const x = await livePlanOf(liveId)
  if (!x) return planFail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  if (!(await canManageGroupLessons(user, x.live.groupId))) return planFail('FORBIDDEN', 'Not your group', 'مش جروبك')
  if (!x.plan) return planFail('NO_PLAN', 'This session has no plan', 'الحصة دي مالهاش خطة')
  return { ...x, plan: x.plan }
}

/** The instructor's activity board (S203). */
export async function teamBoard(user: Who, liveId: string) {
  const x = await ownLive(user, liveId)
  const [teams, files, { all }] = await Promise.all([
    prisma.liveTeam.findMany({ where: { liveId } }), prisma.practiceEvidence.findMany({ where: { liveId }, orderBy: { createdAt: 'asc' }, select: { id: true, teamId: true, kind: true, text: true, status: true } }), present(liveId, x.live.groupId),
  ])
  const inTeam = new Set(teams.flatMap((t) => membersOf(t.members).map((m) => m.studentId)))
  return {
    teams: boardOrder(teams.map((t) => ({ ...showTeam(t, x.plan), evidence: files.filter((f) => f.teamId === t.id).map(({ teamId: _t, ...f }) => f) }))),
    waiting: all.filter((k) => !inTeam.has(k.studentId)), pieceTest: x.plan.pieceTest, errors: x.plan.errors,
  }
}

export interface BoardAct { action: 'SPLIT' | 'YES' | 'NOT_YET' | 'HELPED' | 'SCORE' | 'LATER' | 'MOVE' | 'FILE'; teamId?: string; studentId?: string; score?: unknown; later?: 'HOME' | 'NEXT' | null; fileId?: string; ok?: boolean }
export async function boardAct(user: Who, liveId: string, v: BoardAct) {
  const x = await ownLive(user, liveId), now = new Date()
  if (v.action === 'SPLIT') { await ensureTeams(liveId); return { ok: true } }
  if (v.action === 'FILE') {
    const n = await prisma.practiceEvidence.updateMany({ where: { id: v.fileId ?? '-', liveId }, data: v.ok ? { status: 'APPROVED', decidedById: user.id } : { status: 'REFUSED', decidedById: user.id, data: null, text: null } })
    return n.count ? { ok: true } : planFail('NOT_FOUND', 'Not found', 'مش موجودة')
  }
  if (v.action === 'MOVE') {
    // a child to another team by one tap (a late child has no team yet)
    const { all } = await present(liveId, x.live.groupId), kid = all.find((k) => k.studentId === v.studentId)
    if (!kid) return planFail('NOT_IN_GROUP', 'Not in this group', 'مش في الجروب ده')
    await prisma.$transaction(async (tx) => {
      const teams = await tx.liveTeam.findMany({ where: { liveId } }), to = teams.find((t) => t.id === v.teamId)
      if (!to) return planFail('NOT_FOUND', 'Team not found', 'الفريق مش موجود')
      for (const t of teams) { const m = membersOf(t.members); if (t.id !== to.id && m.some((k) => k.studentId === kid.studentId)) await tx.liveTeam.update({ where: { id: t.id }, data: { members: json(m.filter((k) => k.studentId !== kid.studentId)) } }) }
      const m = membersOf(to.members)
      if (!m.some((k) => k.studentId === kid.studentId)) await tx.liveTeam.update({ where: { id: to.id }, data: { members: json([...m, withRoles([kid], m.length, m.length && !m[0].role ? 'EXPLORERS' : null)[0]]) } })
    })
    return { ok: true }
  }
  const t = await prisma.liveTeam.findFirst({ where: { id: v.teamId ?? '-', liveId } })
  if (!t) return planFail('NOT_FOUND', 'Team not found', 'الفريق مش موجود')
  if (v.action === 'YES' || v.action === 'NOT_YET') {
    if (v.action === 'NOT_YET' && t.status !== 'ASKING') return { ok: true }
    if (t.status === 'DONE') return { ok: true }
    // the instructor saw it himself: he may confirm without being asked. status + point in the where: two presses = one point
    const n = confirmPoint(stateOf(t), v.action === 'YES', x.plan)
    const done = await prisma.liveTeam.updateMany({ where: { id: t.id, status: t.status, point: t.point }, data: { status: n.status, point: n.point, since: null, stuckOn: null, ...(n.status === 'DONE' ? { doneAt: now } : {}) } })
    if (done.count) await prisma.liveTeamLog.updateMany({ where: { teamId: t.id, closedAt: null }, data: { closedAt: now, byId: user.id } })
  } else if (v.action === 'HELPED') {
    await prisma.liveTeam.updateMany({ where: { id: t.id, status: 'STUCK' }, data: { status: 'WORKING', stuckOn: null, since: null } })
    await prisma.liveTeamLog.updateMany({ where: { teamId: t.id, kind: 'STUCK', closedAt: null }, data: { closedAt: now, byId: user.id } })
  } else if (v.action === 'SCORE') await prisma.liveTeam.update({ where: { id: t.id }, data: { score: json(cleanScore(v.score) ?? {}), scoredById: user.id } })
  else if (v.action === 'LATER') {
    const later = v.later ?? null
    const was = await prisma.liveTeam.updateMany({ where: { id: t.id, OR: later ? [{ later: null }, { later: { not: later } }] : [{ later: { not: null } }] }, data: { later, laterSeenAt: null } })
    if (later === 'HOME' && was.count) await tellHome(t, x.plan, x.session?.titleAr ?? '', x.session?.titleEn ?? '')
  }
  return { ok: true }
}

/** «Finish it at home» → the family and the child: what is left (S213). */
async function tellHome(t: TeamRow, plan: LessonPlan, titleAr: string, titleEn: string) {
  try {
    const left = planPoints(plan).slice(t.point), { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies(membersOf(t.members).map((m) => m.studentId), 'PRACTICE_HOME', (st) => ({
      title: `Finish it at home: ${titleEn || titleAr}`, titleAr: `كمّلها في البيت: ${titleAr || titleEn}`,
      message: `${st.firstName} has a little left: ${left.join(' · ') || plan.homework || 'the last step'}`, messageAr: `${st.firstName} فاضله حاجة بسيطة: ${left.join(' · ') || plan.homework || 'آخر خطوة'}`,
      relatedId: t.liveId,
    }), { includeStudent: true })
  } catch (e) { console.error('[PRACTICE_HOME]', e) }
}

// ───────── the team's device ─────────
async function mine(tok: string) {
  const j = await prisma.liveJoin.findUnique({ where: { token: tok }, select: { approved: true, liveId: true, studentId: true } })
  if (!j) return planFail('NOT_FOUND', 'Join again', 'ادخل تاني')
  if (!j.approved) return planFail('WAITING', 'Waiting for the instructor', 'مستني المدرب')
  const x = await livePlanOf(j.liveId)
  if (!x?.plan) return { x: null, team: null, studentId: j.studentId, part: null }
  const [teams, logs] = await Promise.all([prisma.liveTeam.findMany({ where: { liveId: j.liveId } }), logsOf(j.liveId)])
  const run = logs.find((l) => l.status === 'RUNNING'), part = x.plan.parts.find((p) => p.id === run?.partId) ?? null
  return { x: { ...x, plan: x.plan }, team: teams.find((t) => membersOf(t.members).some((m) => m.studentId === j.studentId)) ?? null, studentId: j.studentId, part }
}
/** Only what a child may see of a part: never the script or the mistakes. */
const partForKids = (p: PlanPart | null) => (p && isTeamPart(p.type) ? { type: p.type, title: p.title, student: p.student, steps: p.steps, code: p.code, codeLang: p.codeLang } : null)

export async function teamForDevice(tok: string) {
  const { x, team, part } = await mine(tok)
  if (!x || !team || x.live.endedAt || !isTeamPart(part?.type ?? '')) return null
  const files = await prisma.practiceEvidence.findMany({ where: { teamId: team.id }, orderBy: { createdAt: 'asc' }, select: { id: true, kind: true, status: true } })
  const { score: _s, ...t } = showTeam(team, x.plan), program = await programOfLive(x.live.sessionId)
  return { team: t, part: partForKids(part), pieceTest: needsPiece(x.plan) && !team.pieceOk ? x.plan.pieceTest : null, stuckReasons: x.plan.errors.map((e) => e.problem), files, simple: program === 'EXPLORERS', safety: part?.safety ? x.plan.safety : [] }
}

export async function deviceAct(tok: string, move: TeamMove, reason?: string) {
  const { x, team, part } = await mine(tok), now = new Date()
  if (!x || !team || !isTeamPart(part?.type ?? '')) return planFail('INVALID', 'The practical part is not open', 'الجزء العملي مش مفتوح')
  if (x.live.endedAt) return planFail('ENDED', 'The live lesson ended', 'الحصة المباشرة خلصت')
  const r = teamMove(stateOf(team), move, x.plan)
  if (r.ok === false) return r.why === 'ALREADY' ? { ok: true } : r.why === 'PIECE_FIRST' ? planFail('PIECE_FIRST', 'Test the new piece first', 'اختبروا القطعة الجديدة الأول') : planFail('INVALID', 'No harder challenge', 'مفيش تحدي أصعب')
  const why = move === 'STUCK' ? (reason ?? '').trim().slice(0, 200) || null : null
  const n = await prisma.liveTeam.updateMany({ where: { id: team.id, status: team.status, point: team.point, rung: team.rung }, data: { status: r.next.status, rung: r.next.rung, pieceOk: r.next.pieceOk, stuckOn: why, since: ['STUCK', 'ASKING'].includes(r.next.status) ? now : null } })
  if (!n.count) return { ok: true } // a friend pressed at the same moment
  if (move === 'UNSTUCK') await prisma.liveTeamLog.updateMany({ where: { teamId: team.id, kind: 'STUCK', closedAt: null }, data: { closedAt: now } })
  else if (move !== 'HARDER') await prisma.liveTeamLog.create({ data: { teamId: team.id, liveId: team.liveId, sessionId: x.live.sessionId, kind: move === 'ASK' ? 'POINT' : move, point: team.point, reason: why, ...(move === 'PIECE' ? { closedAt: now } : {}) } })
  return { ok: true }
}

const MAX_FILES = 6
/** S208: the proof of the work. The picture: hands and kit only (written beside the button); the instructor approves it. */
export async function addEvidence(tok: string, v: { kind: string; text?: string | null; photo?: Uint8Array | null }) {
  const { x, team, part } = await mine(tok)
  if (!x || !team || !isTeamPart(part?.type ?? '') || x.live.endedAt) return planFail('INVALID', 'The practical part is not open', 'الجزء العملي مش مفتوح')
  if (!(EVIDENCE_KINDS as readonly string[]).includes(v.kind)) return planFail('INVALID', 'Wrong data', 'بيانات غلط')
  if ((await prisma.practiceEvidence.count({ where: { teamId: team.id, status: { not: 'REFUSED' } } })) >= MAX_FILES) return planFail('INVALID', 'Your team sent enough', 'فريقك بعت كفاية')
  const text = v.text?.trim().slice(0, 20_000) || null
  let mime: string | null = null
  if (v.kind === 'PHOTO') {
    if (!v.photo?.length || v.photo.length > MAX_PHOTO) return planFail('INVALID', 'The picture is too big', 'الصورة كبيرة')
    mime = photoType(v.photo)
    if (!mime) return planFail('INVALID', 'Send a picture', 'ابعت صورة')
  } else if (!text) return planFail('INVALID', 'Nothing was written', 'مفيش حاجة مكتوبة')
  else if (v.kind === 'LINK' && !linkAllowed(text)) return planFail('INVALID', 'A project link only (Scratch, MakeCode, Tinkercad…)', 'لينك مشروع بس (Scratch أو MakeCode أو Tinkercad…)')
  await prisma.practiceEvidence.create({ data: { liveId: team.liveId, teamId: team.id, sessionId: x.live.sessionId, studentIds: json(membersOf(team.members).map((m) => m.studentId)), kind: v.kind, text: v.kind === 'PHOTO' ? null : text, mime, data: v.kind === 'PHOTO' ? Buffer.from(v.photo!) : null } })
  return { ok: true }
}

/** Who may open a picture: the team's device in the live lesson, staff of the group, the child and (setting) the family once it is approved. */
export async function evidenceFile(id: string, by: { token?: string | null; user?: Who | null }) {
  const f = await prisma.practiceEvidence.findUnique({ where: { id }, select: { teamId: true, liveId: true, status: true, studentIds: true, mime: true, data: true } })
  if (!f?.data || !f.mime) return planFail('NOT_FOUND', 'File not found', 'الملف مش موجود')
  const kids = Array.isArray(f.studentIds) ? (f.studentIds as string[]) : []
  let ok = false
  if (by.token) { const j = await prisma.liveJoin.findUnique({ where: { token: by.token }, select: { approved: true, liveId: true, studentId: true } }); ok = !!j?.approved && j.liveId === f.liveId && kids.includes(j.studentId) }
  else if (by.user) {
    const l = await prisma.liveClass.findUnique({ where: { id: f.liveId }, select: { groupId: true } })
    ok = !['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER'].includes(by.user.role) ? !!l && (await canManageGroupLessons(by.user, l.groupId)) : f.status === 'APPROVED' && (await familyMay(by.user, kids))
  }
  if (!ok) return planFail('FORBIDDEN', 'Not allowed', 'مش مسموح')
  return { mime: f.mime, data: f.data }
}
async function familyMay(user: Who, kids: string[]) {
  if (user.role !== 'STUDENT' && !(await qualitySettings()).parentsSeePhotos) return false
  const { studentViewer } = await import('@/lib/students/access')
  for (const k of kids) if (await studentViewer(user, k)) return true
  return false
}

/** The projector: which part is on, and the teams' points (numbers only — never who is stuck, never a ranking). */
export async function screenPlan(liveId: string) {
  const x = await livePlanOf(liveId)
  if (!x?.plan) return null
  const logs = await logsOf(liveId), run = logs.find((l) => l.status === 'RUNNING'), of = planPoints(x.plan).length
  const teams = isTeamPart(run?.type ?? '') ? await prisma.liveTeam.findMany({ where: { liveId }, orderBy: { number: 'asc' }, select: { number: true, point: true, status: true } }) : []
  return { parts: x.plan.parts.filter((p) => logs.find((l) => l.partId === p.id)?.status !== 'SKIPPED').map((p) => ({ title: p.title || PART_LABEL[p.type][1], icon: PART_LABEL[p.type][2], state: p.id === run?.partId ? 'NOW' : logs.some((l) => l.partId === p.id) ? 'DONE' : 'NEXT' })), teams: teams.map((t) => ({ number: t.number, done: t.point, of, finished: t.status === 'DONE' })) }
}

/** The child's own practical work: approved proofs + the team's stars (profile → my works). */
export async function practiceOf(studentId: string, forFamily: boolean) {
  const photos = !forFamily || (await qualitySettings()).parentsSeePhotos
  const files = await prisma.practiceEvidence.findMany({ where: { status: 'APPROVED', studentIds: { array_contains: studentId } }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, teamId: true, kind: true, text: true, sessionId: true, createdAt: true } })
  const [sessions, teams] = await Promise.all([
    prisma.curriculumSession.findMany({ where: { id: { in: files.map((f) => f.sessionId) } }, select: { id: true, titleAr: true, titleEn: true } }), prisma.liveTeam.findMany({ where: { id: { in: files.map((f) => f.teamId) } }, select: { id: true, score: true } }),
  ])
  return files.filter((f) => photos || f.kind !== 'PHOTO').map((f) => { const s = sessions.find((y) => y.id === f.sessionId); return { id: f.id, kind: f.kind, text: f.text?.slice(0, 2000) ?? null, at: f.createdAt, titleAr: s?.titleAr || s?.titleEn || '', titleEn: s?.titleEn || s?.titleAr || '', stars: scorePct((teams.find((t) => t.id === f.teamId)?.score as Score | null) ?? null) } })
}
/** The team's stars as skill items (one per session, on the skills of that lesson). */
export async function practiceItems(studentId: string, groupIds: string[]) {
  const lives = await prisma.liveClass.findMany({ where: { groupId: { in: groupIds }, planPct: { not: null } }, select: { id: true, sessionId: true } })
  if (!lives.length) return []
  const teams = (await prisma.liveTeam.findMany({ where: { liveId: { in: lives.map((l) => l.id) }, scoredById: { not: null } }, select: { liveId: true, members: true, score: true } })).filter((t) => membersOf(t.members).some((m) => m.studentId === studentId))
  if (!teams.length) return []
  const sessions = await prisma.curriculumSession.findMany({ where: { id: { in: lives.map((l) => l.sessionId) } }, select: { id: true, skillIds: true } })
  return teams.flatMap((t) => { const pct = scorePct(t.score as Score | null), s = sessions.find((y) => y.id === lives.find((l) => l.id === t.liveId)?.sessionId); return pct === null ? [] : [{ skillIds: (s?.skillIds as string[] | null) ?? [], points: pct / 10, max: 10 }] })
}
