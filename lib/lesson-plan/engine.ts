/**
 * 3-أ — the lesson plan on the server: written in a curriculum draft, followed on the instructor's remote, frozen into a report.
 * Rules: ./rules.ts. Teams: ./teams.ts. Reports and preparation: ./quality.ts. Tables LivePartLog, LessonNoPlan, LiveObservation.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { LiveError } from '@/lib/live/engine'
import { readMarks } from '@/lib/session-marks/rules'
import { catchUp, isTeamPart, liveReport, minPracticeOf, planProblems, planSchema, programOf, qualitySettingsSchema, readPlan, skipAsk, spentMinutes, whereNow, type LessonPlan, type PartLog, type Program, type QualitySettings, type Wait } from './rules'

type Who = { id: string; role: string; campusId?: string | null }
export const planFail = (code: string, en: string, ar: string): never => { throw new LiveError(code, `${en} · ${ar}`) }
const json = (v: unknown) => v as Prisma.InputJsonValue

// ───────── settings ─────────
const KEY = 'lesson.quality'
export const qualitySettings = async (): Promise<QualitySettings> => qualitySettingsSchema.catch(qualitySettingsSchema.parse({})).parse(await getSetting<unknown>(KEY, {}))
export async function saveQualitySettings(v: QualitySettings, userId: string) { await setSetting(KEY, v, userId); return qualitySettings() }

// ───────── in the curriculum ─────────
/** The programme of a level by its names (Explorers, Builders…). */
export async function programOfLevel(levelId: string): Promise<Program | null> {
  const l = await prisma.level.findUnique({ where: { id: levelId }, select: { name: true, subject: { select: { name: true, track: { select: { name: true } } } } } })
  return programOf(l?.subject?.track?.name, l?.subject?.name, l?.name)
}
/** Why this version cannot be sent / published (sessions with a plan only; at most five lines). */
export async function editionPlanProblems(editionId: string) {
  const [ed, sessions, q] = await Promise.all([
    prisma.curriculumEdition.findUnique({ where: { id: editionId }, select: { levelId: true } }),
    prisma.curriculumSession.findMany({ where: { editionId }, orderBy: { number: 'asc' }, select: { number: true, durationMin: true, plan: true } }), qualitySettings(),
  ])
  const min = minPracticeOf(q, ed ? await programOfLevel(ed.levelId) : null)
  return sessions.flatMap((s) => { const p = readPlan(s.plan); return p ? planProblems(p, s.durationMin, min).map((x) => ({ number: s.number, ...x })) : [] }).slice(0, 5)
}
/** Save (or clear) the plan of a session — a draft only (S200). */
export async function savePlan(sessionId: string, raw: unknown) {
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { id: true, editionId: true, durationMin: true } })
  const ed = s ? await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { status: true, levelId: true } }) : null
  if (!s || !ed) return planFail('NOT_FOUND', 'Session not found', 'الحصة مش موجودة')
  if (ed.status !== 'DRAFT') return planFail('LOCKED', 'Only a draft can be changed', 'المسودة بس اللي تتعدّل')
  if (raw === null) { await prisma.curriculumSession.update({ where: { id: sessionId }, data: { plan: (await import('@prisma/client')).Prisma.DbNull } }); return { problems: [] } }
  const plan = planSchema.parse(raw)
  if (!plan.parts.length) planFail('INVALID', 'Add at least one part', 'ضيف جزء واحد على الأقل')
  if (new Set(plan.parts.map((p) => p.id)).size !== plan.parts.length) planFail('INVALID', 'Two parts have the same id', 'فيه جزئين بنفس الرقم')
  const own = new Set((await prisma.curriculumBlock.findMany({ where: { sessionId }, select: { id: true } })).map((b) => b.id))
  plan.parts = plan.parts.map((p) => ({ ...p, blockIds: p.blockIds.filter((b) => own.has(b)) }))
  await prisma.curriculumSession.update({ where: { id: sessionId }, data: { plan: json(plan) } })
  return { problems: planProblems(plan, s.durationMin, minPracticeOf(await qualitySettings(), await programOfLevel(ed.levelId))) }
}
/** S198: what an instructor added in class → the last part of the draft of the same level (null = no draft open now). */
export async function keepAddition(logId: string, keep: boolean) {
  const l = await prisma.livePartLog.findUnique({ where: { id: logId } })
  if (!l || l.status !== 'ADDED') return planFail('NOT_FOUND', 'Not found', 'مش موجودة')
  let added = false
  if (keep) {
    const live = await prisma.liveClass.findUnique({ where: { id: l.liveId }, select: { sessionId: true } })
    const from = live ? await prisma.curriculumSession.findUnique({ where: { id: live.sessionId }, select: { number: true, editionId: true } }) : null
    const ed = from ? await prisma.curriculumEdition.findUnique({ where: { id: from.editionId }, select: { levelId: true, variantId: true } }) : null
    const draft = ed ? await prisma.curriculumEdition.findFirst({ where: { levelId: ed.levelId, variantId: ed.variantId, status: 'DRAFT' }, orderBy: { number: 'desc' }, select: { id: true } }) : null
    const to = draft ? await prisma.curriculumSession.findUnique({ where: { editionId_number: { editionId: draft.id, number: from!.number } }, select: { id: true, plan: true } }) : null
    const plan = readPlan(to?.plan)
    if (to && plan && plan.parts.length < 30) {
      plan.parts.push({ id: `a${Math.random().toString(36).slice(2, 7)}`, type: 'LEARN', title: l.title.slice(0, 120), minutes: Math.max(1, spentMinutes(toLog(l))), need: 'OPTIONAL', teacher: (l.note ?? '').slice(0, 1500), student: '', script: '', mistakes: '', blockIds: [], safety: false, markKeys: [], points: [], code: '', codeLang: '', steps: '' })
      await prisma.curriculumSession.update({ where: { id: to.id }, data: { plan: json(plan) } }); added = true
    }
  }
  await prisma.livePartLog.update({ where: { id: logId }, data: { decision: keep ? 'KEEP' : 'NO' } })
  return { added }
}

// ───────── in the class ─────────
type LogRow = { id: string; partId: string; type: string; title: string; need: string; planned: number; status: string; reason: string | null; note: string | null; waits: unknown; safetyOk: boolean; startedAt: Date; endedAt: Date | null }
export const toLog = (l: LogRow): PartLog & { id: string } => ({ ...l, waits: Array.isArray(l.waits) ? (l.waits as Wait[]) : [] })
export const logsOf = async (liveId: string) => (await prisma.livePartLog.findMany({ where: { liveId }, orderBy: { startedAt: 'asc' } })).map(toLog)

export async function livePlanOf(liveId: string) {
  const l = await prisma.liveClass.findUnique({ where: { id: liveId } })
  if (!l) return null
  const s = await prisma.curriculumSession.findUnique({ where: { id: l.sessionId }, select: { id: true, plan: true, durationMin: true, editionId: true, number: true, titleAr: true, titleEn: true, marks: true } })
  return { live: l, session: s, plan: readPlan(s?.plan) }
}
export async function programOfLive(sessionId: string): Promise<Program | null> {
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { editionId: true } })
  const e = s ? await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { levelId: true } }) : null
  return e ? programOfLevel(e.levelId) : null
}
async function own(user: Who, liveId: string) {
  const x = await livePlanOf(liveId)
  if (!x) return planFail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  if (!(await canManageGroupLessons(user, x.live.groupId))) return planFail('FORBIDDEN', 'Not your group', 'مش جروبك')
  return x
}

/** What the remote (or a supervisor's screen) shows. */
export async function planView(x: NonNullable<Awaited<ReturnType<typeof livePlanOf>>>) {
  if (!x.plan) return null
  const logs = await logsOf(x.live.id), w = whereNow(x.plan, logs)
  // S213: what teams of this group left for «the first thing next session»
  const before = await prisma.liveClass.findMany({ where: { groupId: x.live.groupId, id: { not: x.live.id }, startedAt: { lt: x.live.startedAt } }, orderBy: { startedAt: 'desc' }, take: 3, select: { id: true } })
  const left = before.length ? await prisma.liveTeam.findMany({ where: { liveId: { in: before.map((b) => b.id) }, later: 'NEXT', laterSeenAt: null }, select: { id: true, members: true, point: true } }) : []
  return {
    plan: x.plan, marks: readMarks(x.session?.marks).map((m) => ({ key: m.key, ar: m.ar, en: m.en })), now: Date.now(), running: w.running, next: w.next, left: w.left.map((p) => p.id), catchUp: catchUp(w.left).map((p) => p.id),
    logs: logs.map((l) => ({ ...l, spent: spentMinutes(l) })),
    leftOver: left.map((t) => ({ id: t.id, names: ((t.members as { name: string }[]) ?? []).map((m) => m.name).join('، '), point: t.point })),
  }
}
export const planForStaff = async (user: Who, liveId: string) => planView(await own(user, liveId))
/** S2748: for whoever teaches now (a substitute too) — what the last session left. */
export const lastForStaff = async (user: Who, liveId: string) => { const x = await own(user, liveId); return (await import('./links')).lastTime(x.live.groupId, x.live) }

export interface PlanAct { action: 'START' | 'SKIP' | 'WAIT' | 'RESUME' | 'ADD' | 'DONE' | 'SEEN_LEFT'; partId?: string; reason?: string; note?: string; title?: string; safetyOk?: boolean }

/** The remote's buttons. START closes the running part and opens the next one (or a named one). */
export async function planAct(user: Who, liveId: string, v: PlanAct) {
  const x = await own(user, liveId)
  if (!x.plan) return planFail('NO_PLAN', 'This session has no plan', 'الحصة دي مالهاش خطة')
  if (x.live.endedAt) return planFail('ENDED', 'The live lesson ended', 'الحصة المباشرة خلصت')
  const plan: LessonPlan = x.plan, logs = await logsOf(liveId), w = whereNow(plan, logs), run = w.running as (PartLog & { id: string }) | null, now = new Date()
  const openWait = run?.waits.find((y) => !y.to)
  const closeWait = () => (run?.waits ?? []).map((y) => (y.to ? y : { ...y, to: now.toISOString() }))
  const close = async () => { if (run) await prisma.livePartLog.updateMany({ where: { id: run.id, status: 'RUNNING' }, data: { status: 'DONE', endedAt: now, waits: json(closeWait()) } }) }

  if (v.action === 'START') {
    const part = v.partId ? w.left.find((p) => p.id === v.partId) : w.next
    if (!part) return planFail('INVALID', 'All the parts are done', 'كل الأجزاء خلصت')
    if (part.safety && !v.safetyOk) return planFail('SAFETY', 'Check the safety list first', 'راجع قايمة الأمان الأول')
    await close()
    try {
      await prisma.livePartLog.create({ data: { liveId, partId: part.id, type: part.type, title: part.title, need: part.need, planned: part.minutes, status: 'RUNNING', safetyOk: !!v.safetyOk } })
    } catch { return planFail('BUSY', 'This part was just opened', 'الجزء ده لسه مفتوح حالًا') }
    // the projector goes to the first thing of this part
    if (part.blockIds.length) {
      const { liveSteps } = await import('@/lib/live/rules')
      const steps = liveSteps(await prisma.curriculumBlock.findMany({ where: { sessionId: x.live.sessionId }, select: { id: true, order: true, audience: true } }))
      const at = steps.findIndex((b) => part.blockIds.includes(b.id))
      if (at >= 0) await prisma.liveClass.update({ where: { id: liveId }, data: { step: at } })
    }
    if (isTeamPart(part.type)) await (await import('./teams')).ensureTeams(liveId)
  } else if (v.action === 'DONE') await close()
  else if (v.action === 'SKIP') {
    const part = plan.parts.find((p) => p.id === v.partId), running = run?.partId === v.partId
    if (!part || (!running && !w.left.some((p) => p.id === v.partId))) return planFail('INVALID', 'This part is finished', 'الجزء ده خلص')
    const may = skipAsk(part.need, v.reason, v.note)
    if (may === 'NO') return planFail('MUST', 'This part is a must: it cannot be skipped', 'الجزء ده «لازم»: مالوش تخطي')
    if (may === 'REASON') return planFail('REASON', 'Choose why', 'اختار السبب')
    const data = { status: 'SKIPPED', reason: v.reason?.slice(0, 20) ?? null, note: v.note?.trim().slice(0, 500) || null, endedAt: now }
    if (running) await prisma.livePartLog.update({ where: { id: run!.id }, data: { ...data, waits: json(closeWait()) } })
    else await prisma.livePartLog.create({ data: { ...data, liveId, partId: part.id, type: part.type, title: part.title, need: part.need, planned: part.minutes } }).catch(() => undefined)
  } else if (v.action === 'WAIT') {
    const { WAIT_REASONS } = await import('./rules')
    if (!run) return planFail('INVALID', 'Start a part first', 'ابدأ جزء الأول')
    if (openWait) return { ok: true }
    if (!v.reason || !Object.keys(WAIT_REASONS).includes(v.reason)) return planFail('REASON', 'Choose why', 'اختار السبب')
    await prisma.livePartLog.update({ where: { id: run.id }, data: { waits: json([...run.waits, { reason: v.reason, note: v.note?.trim().slice(0, 200) || null, from: now.toISOString(), to: null }].slice(-20)) } })
  } else if (v.action === 'RESUME') { if (run && openWait) await prisma.livePartLog.update({ where: { id: run.id }, data: { waits: json(closeWait()) } }) }
  else if (v.action === 'ADD') {
    const title = v.title?.trim().slice(0, 200)
    if (!title) return planFail('INVALID', 'Write what you added', 'اكتب ضفت إيه')
    if (logs.filter((l) => l.status === 'ADDED').length >= 10) return planFail('INVALID', 'Ten additions are enough for one session', 'كفاية 10 إضافات في الحصة')
    await prisma.livePartLog.create({ data: { liveId, partId: `x${Math.random().toString(36).slice(2, 10)}`, type: 'LEARN', title, need: 'OPTIONAL', planned: 0, status: 'ADDED', note: v.note?.trim().slice(0, 2000) || null, endedAt: now } })
  } else if (v.action === 'SEEN_LEFT') {
    const v2 = await planView(x); await prisma.liveTeam.updateMany({ where: { id: { in: (v2?.leftOver ?? []).map((t) => t.id) } }, data: { laterSeenAt: now } })
  }
  await prisma.liveClass.update({ where: { id: liveId }, data: { version: { increment: 1 } } })
  return { ok: true }
}

/** The live lesson ended → the running part is closed and the report is frozen; a «must» left out is told at once. Never throws. */
export async function freezePlan(liveId: string) {
  try {
    const x = await livePlanOf(liveId)
    if (!x?.plan || x.live.planPct !== null) return
    const end = x.live.endedAt ?? new Date()
    for (const l of await logsOf(liveId)) if (l.status === 'RUNNING') await prisma.livePartLog.update({ where: { id: l.id }, data: { status: 'DONE', endedAt: end, waits: json(l.waits.map((y) => (y.to ? y : { ...y, to: end.toISOString() }))) } })
    const r = liveReport(x.plan, await logsOf(liveId), minPracticeOf(await qualitySettings(), await programOfLive(x.live.sessionId)), end.getTime())
    const once = await prisma.liveClass.updateMany({ where: { id: liveId, planPct: null }, data: { planPct: r.pct, planColour: r.colour, planReport: json(r) } })
    if (once.count && r.missedMust.length) {
      const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
      const g = await prisma.classSection.findUnique({ where: { id: x.live.groupId }, select: { className: true, sectionName: true, campusId: true } })
      const name = `${g?.className ?? ''} ${g?.sectionName ?? ''}`.trim(), what = r.missedMust.join('، ')
      await notifyUsers((await usersWithPermission('lesson_quality', 'read', g?.campusId)).filter((u) => u !== x.live.startedById), 'LESSON_RED', {
        title: `A must part was not taught — ${name}`, titleAr: `جزء «لازم» ماتعملش — ${name}`,
        message: `Session ${x.session?.number}: ${what}`, messageAr: `الحصة ${x.session?.number}: ${what}`, relatedId: liveId,
      }, { campusId: g?.campusId })
    }
  } catch (e) { console.error('[PLAN_FREEZE]', e) }
}
