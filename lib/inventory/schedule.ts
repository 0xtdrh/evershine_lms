/**
 * KITS STAGE 1 — what the timetable needs: «tomorrow's bag» per instructor (S1435), groups short of kits (S1440, a
 * warning only — owner decision 5) and consumables taken off when attendance is saved (S1437). Server-only.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { levelSessionNo } from '@/lib/bring/rules'
import { campusWhere, type Places } from '@/lib/places/rules'
import { buildBag, consumePlan, isNumbered, kitShortage, needQty, needsFor, placeMode, type BagUnit, type NeedRow } from './rules'
import { campusNames, invSettings } from './engine'

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)

async function activeCounts(groupIds: string[]): Promise<Map<string, number>> {
  if (!groupIds.length) return new Map()
  const rows = await prisma.studentEnrollment.groupBy({ by: ['classSectionId'], where: { classSectionId: { in: groupIds }, status: 'ACTIVE' }, _count: { _all: true } })
  const out = new Map(rows.map((r) => [r.classSectionId, r._count._all]))
  // a class without names counts its headcount
  const unnamed = await prisma.classSection.findMany({ where: { id: { in: groupIds }, unnamedHeadcount: { gt: 0 } }, select: { id: true, unnamedHeadcount: true } })
  for (const u of unnamed) out.set(u.id, Math.max(out.get(u.id) ?? 0, u.unnamedHeadcount ?? 0))
  return out
}

interface SessionAt { groupId: string; label: string; campusId: string; teacherUserId: string | null; date: string; time: string; levelId: string; sessionNo: number }
/** Every session between two days with its number inside the level (for the needs). */
async function sessionsBetween(from: string, to: string, where: { groupIds?: string[]; campusId?: string | null } = {}): Promise<SessionAt[]> {
  const occ = await occurrencesFor(where, from, to)
  if (!occ.length) return []
  const groups = await prisma.classSection.findMany({
    where: { id: { in: occ.map((o) => o.id) } },
    select: { id: true, levelId: true, currentCycleNumber: true, cycleSessions: true, level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } } },
  })
  const out: SessionAt[] = []
  for (const g of occ) {
    const meta = groups.find((x) => x.id === g.id)
    if (!meta?.levelId || !meta.level) continue
    for (const o of g.occurrences) {
      if (o.date < from || o.date > to || !['SCHEDULED', 'NOT_STARTED', 'HELD', 'MISSING'].includes(o.status)) continue
      out.push({ groupId: g.id, label: g.label, campusId: g.campusId, teacherUserId: g.teacherUserId, date: o.date, time: o.time, levelId: meta.levelId, sessionNo: levelSessionNo(meta.currentCycleNumber, sessionsPerCycle(meta.level, meta.cycleSessions), o.sessionNumber || 1) })
    }
  }
  return out
}

/** Substitutes: a group covered that day goes to the substitute's bag (CONFIRMED assignments). */
async function coverOn(date: string): Promise<Map<string, string>> {
  const rows = await prisma.substituteAssignment.findMany({ where: { status: 'CONFIRMED', date: new Date(`${date}T00:00:00Z`) }, select: { classSectionId: true, substituteTeacher: { select: { userId: true } } } })
  return new Map(rows.map((r) => [r.classSectionId, r.substituteTeacher.userId]))
}

async function needRows(levelIds: string[]): Promise<NeedRow[]> {
  if (!levelIds.length) return []
  return prisma.invNeed.findMany({ where: { levelId: { in: [...new Set(levelIds)] } }, select: { levelId: true, sessionNo: true, itemId: true, qty: true, perStudents: true, consume: true } })
}

/** One instructor's bag for a day (default tomorrow): sessions, what each needs, the units to take. */
export async function bagFor(teacherUserId: string, date = addDays(cairoToday(), 1)) {
  const s = await invSettings()
  const [all, cover, campuses] = await Promise.all([sessionsBetween(date, date), coverOn(date), campusNames()])
  const mineSessions = all.filter((x) => (cover.get(x.groupId) ?? x.teacherUserId) === teacherUserId)
  const counts = await activeCounts(mineSessions.map((x) => x.groupId))
  const needs = await needRows(mineSessions.map((x) => x.levelId))
  const items = await prisma.invItem.findMany({ where: { id: { in: [...new Set(needs.map((n) => n.itemId))] } }, select: { id: true, nameAr: true, nameEn: true, form: true } })
  const numbered = new Set(items.filter((i) => isNumbered(i.form)).map((i) => i.id))
  const sessions = mineSessions.map((x) => {
    const students = counts.get(x.groupId) ?? 0
    const c = campuses.get(x.campusId)
    const n = needsFor(needs, x.levelId, x.sessionNo)
    return {
      groupId: x.groupId, groupName: x.label, campusId: x.campusId, campusName: c?.name ?? '', time: x.time, students, sessionNo: x.sessionNo,
      mode: placeMode(s, { id: x.campusId, kind: c?.kind }),
      needs: n.filter((r) => numbered.has(r.itemId)).map((r) => ({ itemId: r.itemId, qty: needQty(r, students) })),
      pieces: n.filter((r) => !numbered.has(r.itemId)).map((r) => ({ itemId: r.itemId, qty: needQty(r, students), consume: r.consume })),
    }
  })
  const teacher = await prisma.teacher.findUnique({ where: { userId: teacherUserId }, select: { campusId: true } })
  const home = [teacher?.campusId].filter((x): x is string => !!x)
  const placeIds = [...new Set([...sessions.map((x) => x.campusId), ...home])]
  const units: BagUnit[] = (await prisma.invUnit.findMany({
    where: { itemId: { in: [...numbered] }, OR: [{ locType: 'PLACE', campusId: { in: placeIds } }, { locType: 'TEACHER', holderId: teacherUserId }] },
    select: { id: true, code: true, itemId: true, label: true, campusId: true, locType: true, holderId: true, condition: true },
  }))
  const lines = buildBag(sessions, units, teacherUserId, home)
  // S2748: the lesson plan's own materials (what the shelf is short of), beside the level's fixed needs
  const { materialsAt, planAt } = await import('@/lib/lesson-plan/links')
  const plans = new Map(await Promise.all(sessions.map(async (x) => { const p = await planAt(x.groupId, x.sessionNo); return [`${x.groupId}|${x.time}`, p ? await materialsAt(p, Math.max(1, x.students), x.campusId) : []] as const })))
  const name = (id: string) => items.find((i) => i.id === id)
  return {
    date,
    sessions: sessions.sort((a, b) => a.time.localeCompare(b.time)).map((x) => ({
      ...x, materials: plans.get(`${x.groupId}|${x.time}`) ?? [],
      lines: lines.filter((l) => l.groupId === x.groupId).map((l) => ({ itemId: l.itemId, itemAr: name(l.itemId)?.nameAr ?? '', itemEn: name(l.itemId)?.nameEn ?? '', need: l.need, short: l.short, units: l.units.map((u) => ({ id: u.id, code: u.code, label: u.label, withMe: u.locType === 'TEACHER', condition: u.condition, campusName: campuses.get(u.campusId)?.name ?? '' })) })),
      pieces: x.pieces.map((p) => ({ ...p, itemAr: name(p.itemId)?.nameAr ?? '', itemEn: name(p.itemId)?.nameEn ?? '' })),
    })),
    toTake: [...new Map(lines.filter((l) => sessions.find((x) => x.groupId === l.groupId)?.mode === 'CARRY').flatMap((l) => l.units.filter((u) => u.locType !== 'TEACHER')).map((u) => [u.id, u])).values()].length,
  }
}

/** Units the instructor must still take for tomorrow (today task «tomorrow's bag»). */
export async function bagCount(teacherUserId: string): Promise<number> {
  if (!(await (await import('@/lib/platform/settings')).isModuleOn('inventory'))) return 0
  return (await bagFor(teacherUserId)).toTake
}

/**
 * Groups (running, or starting within N days) whose place has fewer usable units than the students need — a WARNING only.
 * Counted on the level's general needs (per item: units at the place that are not damaged / lost / gone).
 */
export async function groupShortages(places: Places) {
  const s = await invSettings()
  if (!s.shortageWarning) return []
  const today = cairoToday()
  const sessions = await sessionsBetween(today, addDays(today, Math.max(1, s.shortageDaysBefore)))
  const firstBy = new Map<string, SessionAt>()
  for (const x of sessions) if (!firstBy.has(x.groupId)) firstBy.set(x.groupId, x)
  const groups = [...firstBy.values()].filter((g) => places.all || places.campusIds.includes(g.campusId))
  if (!groups.length) return []
  const counts = await activeCounts(groups.map((g) => g.groupId))
  const needs = await needRows(groups.map((g) => g.levelId))
  const items = await prisma.invItem.findMany({ where: { id: { in: [...new Set(needs.map((n) => n.itemId))] } }, select: { id: true, nameAr: true, nameEn: true, form: true } })
  const numbered = items.filter((i) => isNumbered(i.form))
  if (!numbered.length) return []
  const avail = await prisma.invUnit.groupBy({ by: ['itemId', 'campusId'], where: { itemId: { in: numbered.map((i) => i.id) }, locType: { in: ['PLACE', 'TEACHER'] }, condition: { not: 'DAMAGED' } }, _count: { _all: true } })
  const campuses = await campusNames()
  const out: { groupId: string; groupName: string; campusName: string; date: string; itemAr: string; itemEn: string; need: number; available: number; short: number }[] = []
  // several groups at one place on the same day share the units: compare against the busiest day there
  for (const g of groups) {
    const students = counts.get(g.groupId) ?? 0
    if (!students) continue
    for (const n of needsFor(needs, g.levelId, null)) {
      const it = numbered.find((i) => i.id === n.itemId)
      if (!it) continue
      const need = needQty(n, students)
      const available = avail.find((a) => a.itemId === it.id && a.campusId === g.campusId)?._count._all ?? 0
      const short = kitShortage(need, available)
      if (short > 0) out.push({ groupId: g.groupId, groupName: g.label, campusName: campuses.get(g.campusId)?.name ?? '', date: g.date, itemAr: it.nameAr, itemEn: it.nameEn, need, available, short })
    }
  }
  return out
}

/**
 * Attendance was saved for a group on a day: take the session's consumables off the place's stock ONCE (sourceKey) and
 * count the session on the units the instructor holds. Never throws (attendance must never fail because of stock).
 */
export async function consumeForSession(groupId: string, date: string, actorId: string | null) {
  try {
    const { isModuleOn } = await import('@/lib/platform/settings')
    if (!(await isModuleOn('inventory'))) return { taken: 0, short: 0 }
    const s = await invSettings()
    if (!s.consumeOnAttendance) return { taken: 0, short: 0 }
    const [x] = (await sessionsBetween(date, date, { groupIds: [groupId] })).filter((v) => v.date === date)
    if (!x) return { taken: 0, short: 0 }
    const students = (await prisma.enrollmentAttendanceRecord.count({ where: { attendanceDate: new Date(`${date}T00:00:00Z`), status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { classSectionId: groupId } } }).catch(() => 0)) || ((await activeCounts([groupId])).get(groupId) ?? 0)
    const rows = needsFor(await needRows([x.levelId]), x.levelId, x.sessionNo).filter((r) => r.consume)
    let taken = 0, short = 0
    for (const r of rows) {
      const need = needQty(r, students)
      if (need <= 0) continue
      const sourceKey = `CONSUME:${groupId}:${date}:${r.itemId}`
      if (await prisma.invMove.findUnique({ where: { sourceKey }, select: { id: true } })) continue
      await prisma.$transaction(async (tx) => {
        const st = await tx.invStock.findUnique({ where: { itemId_campusId: { itemId: r.itemId, campusId: x.campusId } } })
        const plan = consumePlan(need, st?.qty ?? 0)
        if (st && plan.take > 0) await tx.invStock.update({ where: { id: st.id }, data: { qty: plan.left } })
        await tx.invMove.create({ data: { kind: 'CONSUME', itemId: r.itemId, qty: plan.take, campusId: x.campusId, fromType: 'PLACE', fromId: x.campusId, groupId, sourceKey, byUserId: actorId, note: plan.short ? `short ${plan.short} · ناقص ${plan.short}` : `${date}` } })
        taken += plan.take; short += plan.short
      }).catch((e) => { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e })
    }
    // sessions used: the units the instructor holds now (once per group + day)
    const used = `USED:${groupId}:${date}`
    if (x.teacherUserId && !(await prisma.invMove.findUnique({ where: { sourceKey: used }, select: { id: true } }))) {
      const held = await prisma.invUnit.findMany({ where: { locType: 'TEACHER', holderId: (await coverOn(date)).get(groupId) ?? x.teacherUserId }, select: { id: true } })
      if (held.length) await prisma.invUnit.updateMany({ where: { id: { in: held.map((h) => h.id) } }, data: { sessionsUsed: { increment: 1 } } })
      await prisma.invMove.create({ data: { kind: 'EDIT', itemId: '-', qty: held.length, campusId: x.campusId, groupId, sourceKey: used, byUserId: actorId, note: 'session counted on held units · حصة اتحسبت على الوحدات' } }).catch(() => {})
    }
    return { taken, short }
  } catch (e) {
    console.error('[INVENTORY_CONSUME]', e)
    return { taken: 0, short: 0 }
  }
}

/** For screens: the places this person may pick, with their kits mode. */
export async function placesWithMode(places: Places) {
  const s = await invSettings()
  const rows = await prisma.campus.findMany({ where: { AND: [{ isActive: true }, campusWhere(places, 'id')] }, select: { id: true, name: true, kind: true }, orderBy: { name: 'asc' } })
  return rows.map((c) => ({ ...c, mode: placeMode(s, c) }))
}

/** Instructors a unit can be given to (active, of these places, or working in every place). */
export async function instructorOptions(places: Places) {
  const rows = await prisma.teacher.findMany({
    where: { user: { isActive: true }, ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) },
    select: { userId: true, firstName: true, lastName: true }, orderBy: { firstName: 'asc' }, take: 300,
  })
  return rows.map((t) => ({ id: t.userId, name: `${t.firstName} ${t.lastName}`.trim() }))
}
