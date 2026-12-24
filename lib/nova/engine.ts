/**
 * G1 (docs/design-G1.md) — «نوفا» engine: setting layers, awarding points (one door: `give`), badges, the child's card.
 * Nothing happens while the module `gamification` is OFF (lib/platform/settings.ts). Never throws into the caller's work.
 * Pure rules: ./rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { award, badgeWon, layer, layerActive, rankOf, settingsSchema, streakOf, type BadgeKind, type NovaSettings, type Source } from './rules'

export const SCOPES = ['COMPANY', 'CAMPUS', 'TRACK', 'GROUP', 'STUDENT'] as const
export type Scope = (typeof SCOPES)[number]

export async function novaOn(): Promise<boolean> {
  const { isModuleOn } = await import('@/lib/platform/settings')
  return isModuleOn('gamification' as never)
}

/** the layers that apply to one child (in one group), oldest scope first; dated layers only inside their dates */
export async function settingsFor(t: { studentId?: string | null; groupId?: string | null; day?: string; extra?: unknown }): Promise<NovaSettings> {
  const day = t.day ?? cairoToday()
  let campusId: string | null = null, trackId: string | null = null
  if (t.groupId) {
    const g = await prisma.classSection.findUnique({ where: { id: t.groupId }, select: { campusId: true, levelId: true } })
    campusId = g?.campusId ?? null
    if (g?.levelId) {
      const lv = await prisma.level.findUnique({ where: { id: g.levelId }, select: { subjectId: true } }) as { subjectId: string } | null
      if (lv) trackId = ((await prisma.academicSubject.findUnique({ where: { id: lv.subjectId }, select: { trackId: true } })) as { trackId: string | null } | null)?.trackId ?? null
    }
  } else if (t.studentId) {
    campusId = (await prisma.student.findUnique({ where: { id: t.studentId }, select: { campusId: true } }))?.campusId ?? null
  }
  const want: [Scope, string | null][] = [['COMPANY', 'ALL'], ['CAMPUS', campusId], ['TRACK', trackId], ['GROUP', t.groupId ?? null], ['STUDENT', t.studentId ?? null]]
  const rows = await prisma.novaSetting.findMany({ where: { OR: want.filter(([, id]) => id).map(([scope, scopeId]) => ({ scope, scopeId: scopeId! })) }, orderBy: { createdAt: 'asc' } })
  const order = (s: string) => SCOPES.indexOf(s as Scope)
  const live = rows.filter((r) => layerActive(r, day)).sort((a, b) => order(a.scope) - order(b.scope) || Number(!!a.fromDate) - Number(!!b.fromDate))
  return layer({}, ...live.map((r) => r.data), ...(t.extra ? [t.extra] : []))
}

/** ONE door for points. refKey makes it idempotent. Returns the row (or null when nothing was given). */
export async function give(i: { studentId: string; source: Source; refKey: string; groupId?: string | null; byId?: string | null; reason?: string; xp?: number; day?: string }) {
  try {
    if (!(await novaOn())) return null
    if (await prisma.novaPoint.findUnique({ where: { refKey: i.refKey } })) return null
    const day = i.day ?? cairoToday()
    const s = await settingsFor({ studentId: i.studentId, groupId: i.groupId, day })
    const weekStart = new Date(`${day}T00:00:00Z`); weekStart.setUTCDate(weekStart.getUTCDate() - 6)
    const ws = weekStart.toISOString().slice(0, 10)
    const [today, week, coins] = await Promise.all([
      prisma.novaPoint.aggregate({ where: { studentId: i.studentId, source: i.source, day, voidedAt: null }, _sum: { xp: true } }),
      prisma.novaPoint.aggregate({ where: { studentId: i.studentId, source: i.source, day: { gte: ws, lte: day }, voidedAt: null }, _sum: { xp: true } }),
      prisma.novaPoint.aggregate({ where: { studentId: i.studentId, day, voidedAt: null }, _sum: { coins: true } }),
    ])
    const a = award(s, i.source, { day, xpToday: today._sum.xp ?? 0, xpThisWeek: week._sum.xp ?? 0, coinsToday: coins._sum.coins ?? 0, xp: i.xp })
    if (!a.xp && !a.coins) return null
    const before = await totalXp(i.studentId)
    const row = await prisma.novaPoint.create({ data: { studentId: i.studentId, source: i.source, refKey: i.refKey, xp: a.xp, coins: a.coins, day, groupId: i.groupId ?? null, byId: i.byId ?? null, reason: i.reason?.slice(0, 200) ?? null } })
      .catch(() => null) // a second request at the same moment (refKey unique)
    if (!row) return null
    const after = before + a.xp
    await checkBadges(i.studentId, s)
    const r0 = rankOf(s, before), r1 = rankOf(s, after)
    if (r1.rank.key !== r0.rank.key || r1.stars > r0.stars) await rankUp(i.studentId, r1)
    return row
  } catch (e) {
    console.error('[NOVA_GIVE]', e)
    return null
  }
}

export const totalXp = async (studentId: string) =>
  (await prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { xp: true } }))._sum.xp ?? 0

async function rankUp(studentId: string, r: ReturnType<typeof rankOf>) {
  const { notifyFamilies } = await import('@/lib/notifications/events')
  await notifyFamilies([studentId], 'NOVA_RANK' as never, (st) => ({
    title: r.stars ? `${st.firstName} got a new Nova star ⭐` : `${st.firstName} is now «${r.rank.nameEn}»!`,
    titleAr: r.stars ? `${st.firstName} خد نجمة نوفا جديدة ⭐` : `${st.firstName} بقى «${r.rank.nameAr}»!`,
    message: r.rank.cheerEn || 'Well done — keep going!', messageAr: r.rank.cheerAr || 'برافو — كمّل كده!', relatedId: studentId,
  }), { includeStudent: true }).catch(() => 0)
}

/** the numbers badges look at */
export async function childNumbers(studentId: string): Promise<Partial<Record<BadgeKind, number>>> {
  const [att, recs, hw, xp, stars, projects] = await Promise.all([
    prisma.novaPoint.count({ where: { studentId, source: 'ATTENDANCE', voidedAt: null } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { studentId } }, orderBy: { attendanceDate: 'desc' }, select: { status: true }, take: 60 }),
    prisma.novaPoint.count({ where: { studentId, source: 'HOMEWORK_SUBMIT', voidedAt: null } }),
    totalXp(studentId),
    prisma.novaPoint.count({ where: { studentId, source: 'STAR', voidedAt: null } }),
    prisma.novaPoint.count({ where: { studentId, source: 'PROJECT', voidedAt: null } }),
  ])
  return { FIRST_ATTENDANCE: att, STREAK: streakOf(recs as { status: string }[]), HOMEWORKS: hw, XP: xp, STARS_FROM_TEACHER: stars, PROJECTS: projects }
}

export const READY_BADGES: { key: string; nameAr: string; nameEn: string; icon: string; kind: BadgeKind; target: number }[] = [
  { key: 'first-day', nameAr: 'أول يوم', nameEn: 'First day', icon: '🚀', kind: 'FIRST_ATTENDANCE', target: 1 },
  { key: 'ten-sessions', nameAr: '10 حصص', nameEn: '10 sessions', icon: '📚', kind: 'FIRST_ATTENDANCE', target: 10 },
  { key: 'streak-5', nameAr: 'سلسلة 5', nameEn: 'Streak of 5', icon: '🔥', kind: 'STREAK', target: 5 },
  { key: 'streak-10', nameAr: 'سلسلة 10', nameEn: 'Streak of 10', icon: '🔥', kind: 'STREAK', target: 10 },
  { key: 'homework-5', nameAr: 'خمس واجبات', nameEn: 'Five homeworks', icon: '📝', kind: 'HOMEWORKS', target: 5 },
  { key: 'homework-20', nameAr: 'بطل الواجبات', nameEn: 'Homework hero', icon: '🏆', kind: 'HOMEWORKS', target: 20 },
  { key: 'xp-100', nameAr: 'أول 100 نقطة', nameEn: 'First 100 points', icon: '💯', kind: 'XP', target: 100 },
  { key: 'xp-1000', nameAr: '1000 نقطة', nameEn: '1000 points', icon: '💎', kind: 'XP', target: 1000 },
  { key: 'star-1', nameAr: 'نجم الحصة', nameEn: 'Star of the session', icon: '⭐', kind: 'STARS_FROM_TEACHER', target: 1 },
  { key: 'star-5', nameAr: '5 نجوم', nameEn: '5 stars', icon: '🌟', kind: 'STARS_FROM_TEACHER', target: 5 },
  { key: 'project-1', nameAr: 'مشروع مميز', nameEn: 'Great project', icon: '🛠️', kind: 'PROJECTS', target: 1 },
  { key: 'project-5', nameAr: 'مخترع صغير', nameEn: 'Little inventor', icon: '💡', kind: 'PROJECTS', target: 5 },
]
export async function seedBadges() {
  for (const b of READY_BADGES) await prisma.novaBadge.upsert({ where: { key: b.key }, create: b, update: {} })
}

async function checkBadges(studentId: string, _s: NovaSettings) {
  const [badges, won] = await Promise.all([
    prisma.novaBadge.findMany({ where: { isActive: true } }),
    prisma.novaBadgeWin.findMany({ where: { studentId }, select: { badgeId: true } }),
  ])
  const have = new Set(won.map((w) => w.badgeId))
  const todo = badges.filter((b) => !have.has(b.id))
  if (!todo.length) return
  const n = await childNumbers(studentId)
  for (const b of todo) {
    if (!badgeWon({ kind: b.kind as BadgeKind, target: b.target }, n)) continue
    const won = await prisma.novaBadgeWin.create({ data: { studentId, badgeId: b.id } }).catch(() => null)
    // S2051: the family hears about a new badge (only while it may see badges)
    if (won && _s.parentSees.badges) await novaNotify(studentId, 'NOVA_BADGE', (who) => ({
      title: `${who} won the «${b.nameEn}» badge ${b.icon}`, titleAr: `${who} كسب شارة «${b.nameAr}» ${b.icon}`,
      message: 'A new Nova badge — well done!', messageAr: 'شارة نوفا جديدة — برافو!',
    }))
  }
}

/** S2051: one way for Nova to tell the family + the child (never throws) */
export async function novaNotify(studentId: string, key: 'NOVA_CHALLENGE' | 'NOVA_BADGE' | 'NOVA_STORE', text: (firstName: string) => { title: string; titleAr: string; message: string; messageAr: string }) {
  try {
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies([studentId], key, (st) => ({ ...text(st.firstName), relatedId: studentId }), { includeStudent: true })
  } catch (e) { console.error('[NOVA_NOTIFY]', e) }
}

/** after attendance is saved: PRESENT / LATE → ATTENDANCE points (one per record) */
export async function afterAttendance(groupId: string, day: string) {
  try {
    if (!(await novaOn())) return
    const recs = await prisma.enrollmentAttendanceRecord.findMany({
      where: { attendanceDate: new Date(`${day}T00:00:00Z`), status: { in: ['PRESENT', 'LATE'] as never[] }, studentEnrollment: { classSectionId: groupId } },
      select: { id: true, studentEnrollment: { select: { studentId: true } } },
    })
    for (const r of recs) await give({ studentId: r.studentEnrollment.studentId, source: 'ATTENDANCE', refKey: `ATT:${r.id}`, groupId, day })
  } catch (e) { console.error('[NOVA_ATTENDANCE]', e) }
}

/** the child's card (S1576 young = no numbers; S2046 what the parent sees) */
export async function childCard(studentId: string, viewer: 'STUDENT' | 'PARENT' | 'STAFF') {
  if (!(await novaOn())) return null
  const s = await settingsFor({ studentId })
  if (s.off) return null
  await (await import('./learning')).eventPointsSweep({ studentId, days: 60 }).catch(() => 0) // S2050: events count on the card at once
  const [xp, coins, wins, st, spent] = await Promise.all([
    totalXp(studentId),
    prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { coins: true } }),
    prisma.novaBadgeWin.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 6 }),
    prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true } }),
    prisma.novaRedeem.aggregate({ where: { studentId, status: { not: 'CANCELLED' } }, _sum: { price: true } }), // G3: coins spent in the store
  ])
  const badges = wins.length ? await prisma.novaBadge.findMany({ where: { id: { in: wins.map((w) => w.badgeId) } } }) : []
  const age = st?.dateOfBirth ? Math.floor((Date.now() - st.dateOfBirth.getTime()) / (365.25 * 86_400_000)) : 99
  const r = rankOf(s, xp)
  const seePts = viewer !== 'PARENT' || s.parentSees.points
  return {
    young: age <= s.youngUpTo,
    rank: viewer !== 'PARENT' || s.parentSees.rank ? { key: r.rank.key, nameAr: r.rank.nameAr, nameEn: r.rank.nameEn, color: r.rank.color } : null,
    next: r.next ? { nameAr: r.next.nameAr, nameEn: r.next.nameEn } : null,
    progress: r.progress, left: seePts ? r.left : null, stars: r.stars, legend: r.legend,
    xp: seePts ? xp : null, coins: seePts ? Math.max(0, (coins._sum.coins ?? 0) - (spent._sum.price ?? 0)) : null,
    badges: viewer !== 'PARENT' || s.parentSees.badges ? badges.map((b) => ({ key: b.key, nameAr: b.nameAr, nameEn: b.nameEn, icon: b.icon })) : [],
  }
}

/** save one layer (and log old → new) */
export async function saveLayer(i: { scope: Scope; scopeId: string; data: unknown; fromDate?: string | null; toDate?: string | null; byId: string; id?: string }) {
  const data = settingsSchema.partial().parse(i.data ?? {})
  const old = i.id ? await prisma.novaSetting.findUnique({ where: { id: i.id } }) : await prisma.novaSetting.findFirst({ where: { scope: i.scope, scopeId: i.scopeId, fromDate: i.fromDate ?? null } })
  const row = old
    ? await prisma.novaSetting.update({ where: { id: old.id }, data: { data: data as object, fromDate: i.fromDate ?? null, toDate: i.toDate ?? null, updatedBy: i.byId } })
    : await prisma.novaSetting.create({ data: { scope: i.scope, scopeId: i.scopeId, data: data as object, fromDate: i.fromDate ?? null, toDate: i.toDate ?? null, updatedBy: i.byId } })
  await prisma.novaSettingLog.create({ data: { settingId: row.id, scope: i.scope, scopeId: i.scopeId, before: (old?.data ?? undefined) as object | undefined, after: data as object, byId: i.byId } })
  return row
}
/** S2029: put a logged version back */
export async function restoreLog(logId: string, byId: string) {
  const l = await prisma.novaSettingLog.findUnique({ where: { id: logId } })
  if (!l) return null
  return saveLayer({ scope: l.scope as Scope, scopeId: l.scopeId, data: l.before ?? {}, byId, id: l.settingId ?? undefined })
}
/** S1577: a wrong row is voided, never deleted or negated */
export async function voidPoint(id: string, byId: string) {
  return (await prisma.novaPoint.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidedBy: byId } })).count
}
