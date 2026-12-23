/**
 * G2 engine (docs/design-G2.md): challenges for children in a scope, progress from Nova points (reward given once, as soon
 * as the target is reached, through give() — refKey CH:<challenge>:<child>), «we did it» claims approved by a person, the
 * closing sweep (groups race winners), teams inside a group per month, the groups race in a branch. Nothing while Nova is off.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { give, novaNotify, novaOn } from './engine'
import { challengeSchema, kindStopped, groupsRace, makeTeams, perChild, progressOf, READY_CHALLENGES, thisWeek, type ChallengeInput, type Metric } from './challenges-rules'

type Ch = Awaited<ReturnType<typeof prisma.novaChallenge.findFirst>> & {}

/** active groups of a child (group + campus) */
async function groupsOf(studentId: string) {
  const en = await prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE' }, select: { classSectionId: true, classSection: { select: { campusId: true, className: true, sectionName: true } } } })
  return en.map((e) => ({ groupId: e.classSectionId, campusId: e.classSection.campusId, name: `${e.classSection.className} ${e.classSection.sectionName}`.trim() }))
}
const inScope = (c: { scope: string; scopeId: string }, gs: { groupId: string; campusId: string }[]) =>
  c.scope === 'COMPANY' ? gs.length > 0 : c.scope === 'CAMPUS' ? gs.some((g) => g.campusId === c.scopeId) : gs.some((g) => g.groupId === c.scopeId)

async function rowsOf(studentId: string, from: string, to: string) {
  return prisma.novaPoint.findMany({ where: { studentId, voidedAt: null, day: { gte: from, lte: to }, source: { not: 'CHALLENGE' } }, select: { source: true, xp: true, day: true } })
}

async function reward(c: NonNullable<Ch>, studentId: string, byId?: string | null) {
  await prisma.novaChallengeEntry.upsert({ where: { challengeId_studentId: { challengeId: c.id, studentId } }, create: { challengeId: c.id, studentId, status: 'DONE', decidedById: byId ?? null, decidedAt: new Date() }, update: { status: 'DONE', decidedById: byId ?? null, decidedAt: new Date() } })
  const row = await give({ studentId, source: 'CHALLENGE', refKey: `CH:${c.id}:${studentId}`, xp: c.rewardXp, reason: c.titleAr, byId: byId ?? null })
  // S2051: told once (give() refuses a second reward with the same refKey)
  if (row) await novaNotify(studentId, 'NOVA_CHALLENGE', (n) => ({
    title: `${n} finished the challenge «${c.titleEn || c.titleAr}» 🎯`, titleAr: `${n} خلّص تحدّي «${c.titleAr}» 🎯`,
    message: c.rewardXp ? `+${c.rewardXp} Nova points` : 'Well done!', messageAr: c.rewardXp ? `+${c.rewardXp} نقطة نوفا` : 'برافو!',
  }))
}

/** the child's challenges now (and the ones that ended in the last 3 days), with progress; gives the reward when reached */
export async function childChallenges(studentId: string) {
  if (!(await novaOn())) return null
  const today = cairoToday()
  const back = new Date(`${today}T00:00:00Z`); back.setUTCDate(back.getUTCDate() - 3)
  const gs = await groupsOf(studentId)
  const list = (await prisma.novaChallenge.findMany({ where: { status: { in: ['ACTIVE', 'DONE'] }, fromDate: { lte: today }, toDate: { gte: back.toISOString().slice(0, 10) } }, orderBy: { toDate: 'asc' } })).filter((c) => inScope(c, gs) && c.kind !== 'GROUPS' && !kindStopped(c.kind)) // S2082: a stopped kind is hidden from families
  const entries = await prisma.novaChallengeEntry.findMany({ where: { studentId, challengeId: { in: list.map((c) => c.id) } } })
  const out = []
  for (const c of list) {
    let e = entries.find((x) => x.challengeId === c.id) ?? null
    const progress = c.metric === 'CLAIM' ? (e?.status === 'DONE' ? 1 : 0) : progressOf(c.metric as Metric, await rowsOf(studentId, c.fromDate, c.toDate), c.fromDate, c.toDate)
    if (c.metric !== 'CLAIM' && progress >= c.target && e?.status !== 'DONE' && c.status === 'ACTIVE') { await reward(c, studentId); e = { ...(e ?? ({} as never)), status: 'DONE' } }
    out.push({ id: c.id, kind: c.kind, titleAr: c.titleAr, titleEn: c.titleEn, descAr: c.descAr, descEn: c.descEn, metric: c.metric, target: c.target, progress: Math.min(progress, c.target), toDate: c.toDate, rewardXp: c.rewardXp, state: e?.status ?? (c.toDate < today ? 'ENDED' : 'OPEN'), ended: c.toDate < today })
  }
  return out
}

/** «we did it» — a parent of the child or the child itself; only CLAIM challenges, inside the dates */
export async function claim(challengeId: string, studentId: string, byId: string, note: string) {
  const c = await prisma.novaChallenge.findUnique({ where: { id: challengeId } })
  const today = cairoToday()
  if (!c || c.metric !== 'CLAIM' || c.status !== 'ACTIVE' || kindStopped(c.kind) || today < c.fromDate || today > c.toDate) return { error: 'NOT_OPEN' as const }
  if (!inScope(c, await groupsOf(studentId))) return { error: 'NOT_OPEN' as const }
  const old = await prisma.novaChallengeEntry.findUnique({ where: { challengeId_studentId: { challengeId, studentId } } })
  if (old?.status === 'DONE') return { error: 'DONE' as const }
  const e = await prisma.novaChallengeEntry.upsert({ where: { challengeId_studentId: { challengeId, studentId } }, create: { challengeId, studentId, note: note.slice(0, 500) || null, claimedById: byId }, update: { status: 'CLAIMED', note: note.slice(0, 500) || null, claimedById: byId } })
  return { ok: true as const, id: e.id }
}

/** approve / refuse a claim (the instructor of one of the child's groups, or staff of its place) */
export async function decide(entryId: string, approve: boolean, byId: string) {
  const e = await prisma.novaChallengeEntry.findUnique({ where: { id: entryId } })
  if (!e || e.status !== 'CLAIMED') return null
  const c = await prisma.novaChallenge.findUnique({ where: { id: e.challengeId } })
  if (!c) return null
  if (approve) await reward(c, e.studentId, byId)
  else {
    await prisma.novaChallengeEntry.update({ where: { id: e.id }, data: { status: 'REFUSED', decidedById: byId, decidedAt: new Date() } })
    await novaNotify(e.studentId, 'NOVA_CHALLENGE', (n) => ({
      title: `«${c.titleEn || c.titleAr}»: not accepted this time`, titleAr: `«${c.titleAr}»: المرة دي ماتقبلتش`,
      message: `${n} can try again while the challenge is open.`, messageAr: `${n} يقدر يحاول تاني طول ما التحدّي مفتوح.`,
    }))
  }
  return { studentId: e.studentId, approved: approve }
}

export async function createChallenge(input: unknown, byId: string) {
  const c = challengeSchema.parse(input) as ChallengeInput
  return prisma.novaChallenge.create({ data: { ...(c as Required<ChallengeInput>), scopeId: c.scope === 'COMPANY' ? 'ALL' : c.scopeId, createdById: byId } })
}
/** S1573: switch a ready challenge on for this week (company-wide, or one branch / group) */
export async function startReady(i: number, scope: 'COMPANY' | 'CAMPUS' | 'GROUP', scopeId: string, byId: string) {
  const r = READY_CHALLENGES[i]
  if (!r || kindStopped(r.kind)) return null // S2082: a stopped kind cannot start
  const w = thisWeek(cairoToday())
  return createChallenge({ ...r, scope, scopeId, fromDate: w.from, toDate: w.to }, byId)
}

/** the groups race in one branch for the dates (S1595) */
export async function race(campusId: string, from: string, to: string) {
  const groups = await prisma.classSection.findMany({ where: { campusId, status: 'ACTIVE' }, select: { id: true, className: true, sectionName: true } })
  if (!groups.length) return []
  const en = await prisma.studentEnrollment.findMany({ where: { classSectionId: { in: groups.map((g) => g.id) }, status: 'ACTIVE' }, select: { classSectionId: true, studentId: true } })
  const pts = await prisma.novaPoint.groupBy({ by: ['studentId'], where: { studentId: { in: [...new Set(en.map((e) => e.studentId))] }, voidedAt: null, day: { gte: from, lte: to }, source: { not: 'CHALLENGE' } }, _sum: { xp: true } })
  const xpOf = new Map(pts.map((p) => [p.studentId, p._sum.xp ?? 0]))
  return groupsRace(groups.map((g) => { const kids = en.filter((e) => e.classSectionId === g.id).map((e) => e.studentId); return { groupId: g.id, name: `${g.className} ${g.sectionName}`.trim(), children: kids.length, xp: kids.reduce((s, k) => s + (xpOf.get(k) ?? 0), 0) } }))
}

/** S1594: the group's teams this month + points per child of each team */
export async function teams(groupId: string, ym = cairoToday().slice(0, 7), size = 4) {
  const en = await prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { studentId: true, student: { select: { firstName: true } } } })
  const t = makeTeams(en.map((e) => e.studentId), groupId, ym, size)
  const pts = await prisma.novaPoint.groupBy({ by: ['studentId'], where: { studentId: { in: en.map((e) => e.studentId) }, voidedAt: null, day: { gte: `${ym}-01`, lte: `${ym}-31` } }, _sum: { xp: true } })
  const xpOf = new Map(pts.map((p) => [p.studentId, p._sum.xp ?? 0]))
  const first = new Map(en.map((e) => [e.studentId, e.student.firstName]))
  return t.map((x) => ({ nameAr: x.name[0], nameEn: x.name[1], members: x.members.map((id) => ({ id, firstName: first.get(id) ?? '' })), score: perChild(x.members.reduce((s, id) => s + (xpOf.get(id) ?? 0), 0), x.members.length) }))
}

/** daily: close ended challenges — reward reached auto targets that were never opened, the groups race winner per branch */
export async function challengesSweep() {
  if (!(await novaOn())) return { closed: 0 }
  const today = cairoToday()
  const ended = await prisma.novaChallenge.findMany({ where: { status: 'ACTIVE', toDate: { lt: today } } })
  for (const c of ended) {
    if (c.kind === 'GROUPS') {
      const campuses = c.scope === 'CAMPUS' ? [c.scopeId] : c.scope === 'GROUP' ? [] : (await prisma.campus.findMany({ where: { isActive: true }, select: { id: true } })).map((x) => x.id)
      for (const campusId of campuses) {
        const top = (await race(campusId, c.fromDate, c.toDate))[0]
        if (!top || top.avg < c.target) continue
        const kids = await prisma.studentEnrollment.findMany({ where: { classSectionId: top.groupId, status: 'ACTIVE' }, select: { studentId: true } })
        for (const k of kids) await reward(c, k.studentId)
      }
    } else if (c.metric !== 'CLAIM') {
      const where = c.scope === 'GROUP' ? { classSectionId: c.scopeId } : c.scope === 'CAMPUS' ? { classSection: { campusId: c.scopeId } } : {}
      const kids = [...new Set((await prisma.studentEnrollment.findMany({ where: { ...where, status: 'ACTIVE' }, select: { studentId: true } })).map((k) => k.studentId))]
      const done = new Set((await prisma.novaChallengeEntry.findMany({ where: { challengeId: c.id, status: 'DONE' }, select: { studentId: true } })).map((x) => x.studentId))
      for (const k of kids) if (!done.has(k) && progressOf(c.metric as Metric, await rowsOf(k, c.fromDate, c.toDate), c.fromDate, c.toDate) >= c.target) await reward(c, k)
    }
    await prisma.novaChallenge.update({ where: { id: c.id }, data: { status: 'DONE', closedAt: new Date() } })
  }
  return { closed: ended.length }
}
