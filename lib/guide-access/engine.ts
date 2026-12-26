/** 2-د: the guide of a partner's teacher — opening days, the printed file's QR, one device at a time. Rules: ./rules. Server only. */
import { readPlan } from '@/lib/lesson-plan/rules'
import { randomInt } from 'crypto'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { groupLessons, canManageGroupLessons } from '@/lib/lms/engine'
import { getTeacherByUserId, getTeacherClassSectionIds, teacherCoveredSections } from '@/lib/academic/teacher-scope'
import { partnerPrefs } from '@/lib/partners/settings'
import { groupWhere, type Places } from '@/lib/places/server'
import { notifyUsers } from '@/lib/notifications/events'
import { bestState, guideState, readWeekCode, type GuideRule, type GuideState } from './rules'

export class GuideError extends Error { constructor(public code: string, message: string, public status = 409) { super(message) } }
type Who = { id: string; role: string }

/** The partner whose rules bind this person; null = nobody's (TechNova's own team is free). */
async function boundTo(user: Who) {
  if (user.role !== 'TEACHER') return null
  const t = await prisma.teacher.findUnique({ where: { userId: user.id }, select: { id: true, partnerId: true } })
  if (!t?.partnerId) return null
  const prefs = await partnerPrefs(t.partnerId)
  return { teacherId: t.id, partnerId: t.partnerId, guide: prefs.guide }
}
const ruleOf = (g: { window: boolean; before: number; after: number; weekFile: boolean }): GuideRule => ({ window: g.window, before: g.before, after: g.after, weekFile: g.weekFile })
export async function guideBound(user: Who) { const b = await boundTo(user); return !!b && (b.guide.window || b.guide.weekFile) }

async function groupsOf(teacherId: string) {
  const day = cairoToday()
  const [own, covered] = await Promise.all([getTeacherClassSectionIds(teacherId), teacherCoveredSections(teacherId, day, day)])
  return prisma.classSection.findMany({ where: { id: { in: [...own, ...covered.map((c: { classSectionId: string }) => c.classSectionId)] }, isActive: true, status: 'ACTIVE' }, select: { id: true, levelId: true } })
}

/** May this person open this curriculum session now? null = not limited. */
export async function guideFor(user: Who, sessionId: string): Promise<GuideState | null> {
  const b = await boundTo(user)
  if (!b || !(b.guide.window || b.guide.weekFile)) return null
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { number: true, editionId: true } })
  const ed = s && (await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { levelId: true } }))
  if (!s || !ed) return bestState([])
  const groups = (await groupsOf(b.teacherId)).filter((g) => g.levelId === ed.levelId)
  const files = await prisma.weekFile.findMany({ where: { classSectionId: { in: groups.map((g) => g.id) }, sessionNumber: s.number, openedAt: { not: null }, cancelledAt: null }, select: { classSectionId: true, kind: true, openedAt: true } })
  const states = await Promise.all(groups.map(async (g) => {
    const row = (await groupLessons(g.id))?.sessions.find((x) => x.number === s.number), mine = files.filter((f) => f.classSectionId === g.id)
    const em = mine.filter((f) => f.kind === 'EMERGENCY').map((f) => cairoToday(f.openedAt!)).sort().pop() ?? null
    return guideState(cairoToday(), ruleOf(b.guide), { date: row?.scheduledAt ? cairoToday(new Date(row.scheduledAt)) : null, fileOpened: mine.some((f) => f.kind === 'FILE'), emergencyOn: em })
  }))
  return bestState(states)
}
/** The sentence a teacher reads instead of the guide. */
export function guideText(s: GuideState): string {
  const d = (x: string | null) => (x ? x.split('-').reverse().join('/') : '')
  if (s.why === 'EARLY') return `This guide opens on ${d(s.opensOn)} · الدليل ده هيفتح يوم ${d(s.opensOn)}`
  if (s.why === 'CLOSED') return `This guide closed on ${d(s.closesOn)} · الدليل ده اتقفل يوم ${d(s.closesOn)}`
  if (s.why === 'NEEDS_FILE') return 'Scan the code on the printed file of this session first · امسح الكود اللي على ملف الحصة المطبوع الأول'
  return 'This session has no date in your groups. Ask TechNova · الحصة دي مالهاش ميعاد في جروباتك. كلّم TechNova'
}

// ── the printed files ───────────────────────────────────────────────────────
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => `WK-${Array.from({ length: 10 }, () => ABC[randomInt(ABC.length)]).join('')}`

const groupIn = async (places: Places, id: string) => {
  const g = await prisma.classSection.findFirst({ where: { AND: [groupWhere(places), { id }] }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true, partnerId: true } } } })
  if (!g) throw new GuideError('NOT_FOUND', 'Group not found · الجروب مش موجود', 404)
  return g
}
export async function weekFiles(places: Places, groupId: string) {
  const g = await groupIn(places, groupId)
  const prefs = g.campus.partnerId ? (await partnerPrefs(g.campus.partnerId)).guide : null
  if (!prefs?.weekFile) return { on: false as const, group: `${g.className} ${g.sectionName}`.trim(), place: g.campus.name, sessions: [] }
  const [gl, rows] = await Promise.all([groupLessons(groupId), prisma.weekFile.findMany({ where: { classSectionId: groupId, cancelledAt: null }, orderBy: { createdAt: 'desc' } })])
  return {
    on: true as const, group: `${g.className} ${g.sectionName}`.trim(), place: g.campus.name,
    sessions: (gl?.sessions ?? []).filter((s) => s.number >= gl!.range.from && s.number <= gl!.range.to).map((s) => {
      const f = rows.find((r) => r.sessionNumber === s.number && r.kind === 'FILE'), e = rows.find((r) => r.sessionNumber === s.number && r.kind === 'EMERGENCY')
      return { number: s.number, titleAr: s.titleAr, titleEn: s.titleEn, date: s.scheduledAt, code: f?.code ?? null, openedAt: f?.openedAt ?? null, wrongScans: f?.wrongScans ?? 0, emergency: e ? { code: e.openedAt ? null : e.code, openedAt: e.openedAt } : null }
    }),
  }
}
/** S2748: the paper itself — the plan of the sessions that have a waiting file (the office prints it; a session with no plan has a cover only). */
export async function weekGuides(places: Places, groupId: string, numbers: number[]) {
  const w = await weekFiles(places, groupId)
  if (!w.on) return []
  const want = new Set(w.sessions.filter((s) => s.code && !s.openedAt && (!numbers.length || numbers.includes(s.number))).map((s) => s.number)), gl = await groupLessons(groupId)
  const rows = await prisma.curriculumSession.findMany({ where: { id: { in: (gl?.sessions ?? []).filter((s) => want.has(s.number)).map((s) => s.id) } }, orderBy: { number: 'asc' }, select: { number: true, titleAr: true, titleEn: true, plan: true } })
  return rows.flatMap((r) => { const plan = readPlan(r.plan); return plan ? [{ ...r, plan }] : [] })
}
/** New files for some sessions. A session that has one gets a new code and the old paper stops (a file that was opened already stays). */
export async function makeWeekFiles(places: Places, by: Who, i: { groupId: string; numbers: number[] }) {
  const w = await weekFiles(places, i.groupId)
  if (!w.on) throw new GuideError('OFF', 'Week files are off for this partner · ملفات الأسبوع مقفولة عند الشريك ده')
  const known = w.sessions.filter((s) => i.numbers.includes(s.number) && !s.openedAt)
  if (!known.length) throw new GuideError('NOTHING', 'Nothing to print: these sessions are opened already or not in this group · مفيش حاجة تتطبع: الحصص دي اتفتحت أو مش في الجروب')
  await prisma.$transaction([
    prisma.weekFile.updateMany({ where: { classSectionId: i.groupId, kind: 'FILE', sessionNumber: { in: known.map((s) => s.number) }, openedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } }),
    prisma.weekFile.createMany({ data: known.map((s) => ({ code: newCode(), classSectionId: i.groupId, sessionNumber: s.number, createdById: by.id })) }),
  ])
  return weekFiles(places, i.groupId)
}
/** The file was lost / the net is down there: six numbers told by phone, for one use, with the reason written. */
export async function emergencyCode(places: Places, by: Who, i: { groupId: string; emergency: number; note: string }) {
  const g = await groupIn(places, i.groupId)
  if (!g.campus.partnerId) throw new GuideError('OFF', 'Only for a partner’s group · لجروب عند شريك بس')
  if (!(await groupLessons(i.groupId))?.sessions.some((s) => s.number === i.emergency)) throw new GuideError('NOT_FOUND', 'Session not found · الحصة مش موجودة', 404)
  await prisma.weekFile.updateMany({ where: { classSectionId: i.groupId, sessionNumber: i.emergency, kind: 'EMERGENCY', openedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } })
  for (let n = 0; n < 8; n++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    try { await prisma.weekFile.create({ data: { code, classSectionId: i.groupId, sessionNumber: i.emergency, kind: 'EMERGENCY', note: i.note, createdById: by.id } }); return { code } } catch { /* the number is taken: another */ }
  }
  throw new GuideError('BUSY', 'Try again · جرّب تاني')
}

const MANAGERS = async (partnerId: string | null) => {
  const p = partnerId ? await prisma.partner.findUnique({ where: { id: partnerId }, select: { accountManagerId: true, leadCampusId: true } }) : null
  const rows = await prisma.user.findMany({ where: { isActive: true, OR: [{ role: { in: ['SUPER_ADMIN', 'ADMIN'] } }, ...(p?.accountManagerId ? [{ id: p.accountManagerId }] : []), ...(p?.leadCampusId ? [{ branchManager: { campusId: p.leadCampusId } }] : [])] }, select: { id: true } })
  return rows.map((r) => r.id)
}
/** The teacher scans the file: the guide of that session opens. The same paper again by the same teacher just opens it. */
export async function openWeekFile(user: Who, raw: string) {
  const code = readWeekCode(raw)
  const bad = () => new GuideError('BAD_CODE', 'This code is not right. Check the paper or call TechNova · الكود ده مش صح. بص على الورقة أو كلّم TechNova', 404)
  if (!code) throw bad()
  const f = await prisma.weekFile.findUnique({ where: { code } })
  if (!f || f.cancelledAt) throw bad()
  const t = await getTeacherByUserId(user.id)
  if (!t) throw new GuideError('NOT_YOURS', 'Only the teacher of the group opens it · مدرّسة الجروب بس اللي بتفتحه', 403)
  const mine = !!(await canManageGroupLessons(user, f.classSectionId)), emergencyOver = f.kind === 'EMERGENCY' && (f.openedAt ?? f.createdAt).getTime() < Date.now() - 2 * 86_400_000
  if (!mine || (f.openedById && f.openedById !== user.id) || emergencyOver) {
    if (!emergencyOver || !mine) await wrongScan(f, user, mine)
    throw mine ? new GuideError('USED', 'This code was used already. Call TechNova · الكود ده اتستخدم قبل كده. كلّم TechNova') : new GuideError('NOT_YOURS', 'This file is not for your group · الملف ده مش لجروبك', 403)
  }
  if (!f.openedAt) await prisma.weekFile.updateMany({ where: { code, openedAt: null, cancelledAt: null }, data: { openedAt: new Date(), openedById: user.id } })
  const now = await prisma.weekFile.findUnique({ where: { code }, select: { openedById: true } })
  if (now?.openedById !== user.id) throw new GuideError('USED', 'This code was used already. Call TechNova · الكود ده اتستخدم قبل كده. كلّم TechNova')
  const s = (await groupLessons(f.classSectionId))?.sessions.find((x) => x.number === f.sessionNumber)
  if (!s) throw new GuideError('NOT_FOUND', 'The session has no guide yet · الحصة لسه مالهاش دليل', 404)
  const g = await guideFor(user, s.id)
  return { sessionId: s.id, titleAr: s.titleAr, titleEn: s.titleEn, number: s.number, open: !g || g.open, text: g && !g.open ? guideText(g) : null }
}
async function wrongScan(f: { code: string; classSectionId: string; sessionNumber: number }, user: Who, mine: boolean) {
  await prisma.weekFile.update({ where: { code: f.code }, data: { wrongScans: { increment: 1 }, lastWrongAt: new Date(), lastWrongById: user.id, seenAt: null } })
  try {
    const [g, who] = await Promise.all([prisma.classSection.findUnique({ where: { id: f.classSectionId }, select: { className: true, sectionName: true, campus: { select: { partnerId: true, name: true } } } }), prisma.teacher.findUnique({ where: { userId: user.id }, select: { firstName: true, lastName: true } })])
    const name = `${who?.firstName ?? ''} ${who?.lastName ?? ''}`.trim() || '—', group = `${g?.className ?? ''} ${g?.sectionName ?? ''}`.trim()
    await notifyUsers(await MANAGERS(g?.campus.partnerId ?? null), 'GUIDE_ALERT', {
      title: 'A week file was scanned again', titleAr: 'ملف أسبوع اتمسح تاني',
      message: `${name} scanned the file of session ${f.sessionNumber} of ${group} (${g?.campus.name ?? ''}) ${mine ? 'after someone else used it' : 'and it is not their group'}.`,
      messageAr: `${name} مسح ملف حصة ${f.sessionNumber} بتاع ${group} (${g?.campus.name ?? ''}) ${mine ? 'بعد ما حد تاني استخدمه' : 'وهو مش جروبه'}.`,
      relatedId: f.classSectionId,
    } as never)
  } catch (e) { console.error('[GUIDE_ALERT]', e) }
}

// ── «your work today» ───────────────────────────────────────────────────────
export async function wrongScans(places: Places) {
  const rows = await prisma.weekFile.findMany({ where: { wrongScans: { gt: 0 }, seenAt: null, lastWrongAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { lastWrongAt: 'desc' }, take: 50 })
  if (!rows.length) return []
  const gs = await prisma.classSection.findMany({ where: { AND: [groupWhere(places), { id: { in: rows.map((r) => r.classSectionId) } }] }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true } } } })
  const who = await prisma.teacher.findMany({ where: { userId: { in: rows.map((r) => r.lastWrongById ?? '') } }, select: { userId: true, firstName: true, lastName: true } })
  return rows.flatMap((r) => { const g = gs.find((x) => x.id === r.classSectionId), t = who.find((x) => x.userId === r.lastWrongById); return g ? [{ code: r.code, group: `${g.className} ${g.sectionName}`.trim(), place: g.campus.name, number: r.sessionNumber, times: r.wrongScans, at: r.lastWrongAt, by: t ? `${t.firstName} ${t.lastName}` : '—' }] : [] })
}
export async function seenScan(places: Places, code: string) {
  if (!(await wrongScans(places)).some((r) => r.code === code)) throw new GuideError('NOT_FOUND', 'Not found · مش موجود', 404)
  await prisma.weekFile.update({ where: { code }, data: { seenAt: new Date() } })
  return { ok: true }
}

// ── one device at a time ────────────────────────────────────────────────────
export const OTHER_DEVICE = 'otherdevice:'
/** Called at sign-in, before the new session is made: a partner's teacher on «one device» signs the older devices out. Never blocks a sign-in. */
export async function oneDevice(user: Who) {
  try {
    const b = await boundTo(user)
    if (!b?.guide.oneDevice) return
    await prisma.user.update({ where: { id: user.id }, data: { sessionsRevokedAt: new Date(Date.now() - 1) } })
    await prisma.rateLimitHit.create({ data: { key: `${OTHER_DEVICE}${user.id}` } })
    const [{ stampRights }, { forgetSessionState }] = await Promise.all([import('@/lib/cache/rights-stamp'), import('@/lib/session-cache')])
    await stampRights(prisma, user.id); forgetSessionState(user.id)
  } catch (e) { console.error('[ONE_DEVICE]', e) }
}
