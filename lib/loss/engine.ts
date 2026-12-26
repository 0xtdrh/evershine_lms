/**
 * S1719–S1725 «the group will lose» (owner 21/12 + 24/12, docs/design-loss-alert.md) — server. Pure maths: ./rules.ts.
 * Rates (branch / company costs, partner part) come from the LAST FINISHED month of the profitability page (lib/profit/engine),
 * so the warning and the page always agree. Settings live with the profitability settings (`profit.settings`: lossAlerts,
 * expensesReminderDay). Never throws from the daily steps.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { monthProfit, profitSettings, thisMonth, prevMonth } from '@/lib/profit/engine'
import { cyclePrice } from '@/lib/pricing/group-price'
import { pickPayRule } from '@/lib/teachers/employment'
import { groupIsOnline } from '@/lib/teachers/online-pay'
import { waitingCount } from '@/lib/waiting/count'
import { loadPlaces, canSeeGroup, type Who } from '@/lib/places/server'
import type { Basis } from '@/lib/profit/rules'
import { alertNeeded, cycleOf, forecast, overrideHolds, suggestFixes, reminderDue, type Forecast, type LossFlag, type Share } from './rules'

const num = (v: unknown) => (v == null ? 0 : Number(v) || 0)

// ── rates of the last finished month (cached) ──
interface Rates { month: string; branch: Map<string, Share>; company: Share; partnerPct: Map<string, number>; withExpenses: Set<string> }
let ratesCache: { at: number; v: Rates } | null = null
export function clearLossCache() { ratesCache = null }

async function rates(): Promise<Rates> {
  if (ratesCache && Date.now() - ratesCache.at < 10 * 60_000) return ratesCache.v
  const month = prevMonth(thisMonth())
  const settings = await profitSettings()
  const mp = await monthProfit(month, 'ar')
  const weight = (u: { hours: number; income: number; students: number }, b: Basis) => Math.max(0, b === 'HOURS' ? u.hours : b === 'INCOME' ? u.income : u.students)
  const branch = new Map<string, Share>(), partnerPct = new Map<string, number>()
  let companyCost = 0, companyWeight = 0
  if (mp) {
    const res = new Map(mp.results.map((r) => [r.key, r]))
    const byBranch = new Map<string, typeof mp.units>()
    for (const u of mp.units) if (u.branchId) byBranch.set(u.branchId, [...(byBranch.get(u.branchId) ?? []), u])
    for (const [b, us] of byBranch) {
      const cost = us.reduce((a, u) => a + (res.get(u.key)?.lines.filter((l) => l.kind === 'BRANCH').reduce((x, l) => x + l.amount, 0) ?? 0), 0)
      const w = us.reduce((a, u) => a + weight(u, settings.methods.branch), 0)
      branch.set(b, { basis: settings.methods.branch, rate: w > 0 ? cost / w : 0 })
      const income = us.reduce((a, u) => a + Math.max(0, u.income), 0), share = us.reduce((a, u) => a + u.partnerShare, 0)
      if (income > 0 && share > 0) partnerPct.set(b, Math.min(100, (share / income) * 100))
    }
    for (const u of mp.units) {
      companyCost += res.get(u.key)?.lines.filter((l) => l.kind === 'COMPANY').reduce((x, l) => x + l.amount, 0) ?? 0
      companyWeight += weight(u, settings.methods.company)
    }
  }
  const b = (await import('@/lib/teachers/pay-statement-calc')).monthBounds(month)
  const withExpenses = new Set(b ? (await prisma.expense.findMany({ where: { isDeleted: false, date: { gte: b.from, lt: b.to } }, select: { campusId: true }, distinct: ['campusId'] })).map((e) => e.campusId) : [])
  const v: Rates = { month, branch, company: { basis: settings.methods.company, rate: companyWeight > 0 ? companyCost / companyWeight : 0 }, partnerPct, withExpenses }
  ratesCache = { at: Date.now(), v }
  return v
}

const GROUP_SELECT = {
  id: true, className: true, sectionName: true, campusId: true, kind: true, status: true, isActive: true, cancelledAt: true, startDate: true, sessionMinutes: true, scheduleSlots: true, priceOverride: true, unnamedHeadcount: true, maxStudents: true, deliveryMode: true, levelId: true,
  campus: { select: { name: true, kind: true } },
  level: { select: { id: true, name: true, subjectId: true, pricingType: true, monthlyPrice: true, fullLevelPrice: true, numberOfSessions: true, numberOfMonths: true } },
  subjectOfferings: { where: { teacherId: { not: null } }, orderBy: { createdAt: 'asc' as const }, take: 1, select: { teacherId: true, overrideFixedAmount: true, overridePercentOfStudentPayment: true, overridePerSessionAmount: true } },
  _count: { select: { enrollments: { where: { status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } } } } },
}
type G = {
  id: string; className: string; sectionName: string | null; campusId: string; kind: string; status: string; isActive: boolean; cancelledAt: Date | null; startDate: Date | null; sessionMinutes: number | null; scheduleSlots: unknown; priceOverride: unknown; unnamedHeadcount: number | null; maxStudents: number | null; deliveryMode: string; levelId: string | null
  campus: { name: string; kind: string }
  level: { id: string; name: string; subjectId: string; pricingType: string; monthlyPrice: unknown; fullLevelPrice: unknown; numberOfSessions: number; numberOfMonths: number } | null
  subjectOfferings: { teacherId: string; overrideFixedAmount: unknown; overridePercentOfStudentPayment: unknown; overridePerSessionAmount: unknown }[]
  _count: { enrollments: number }
}
const nameOf = (g: { className: string; sectionName: string | null }) => `${g.className} ${g.sectionName ?? ''}`.trim()

export interface GroupForecast extends Forecast {
  groupId: string; name: string; campusId: string; price: number; sessions: number; hours: number
  /** missing data that makes the number less sure */
  notes: { key: 'NO_EXPENSES' | 'NO_TEACHER' | 'NO_PAY_RULE' | 'NO_PRICE' | 'NO_HISTORY'; en: string; ar: string }[]
  basisMonth: string
}

async function forecastOf(g: G, change: { students?: number; price?: number } = {}): Promise<GroupForecast> {
  const r = await rates()
  const settings = await profitSettings()
  const notes: GroupForecast['notes'] = []
  const price = change.price ?? (g.level ? await cyclePrice(g.level as never, g.campusId, g.priceOverride) : num(g.priceOverride))
  if (!(price > 0)) notes.push({ key: 'NO_PRICE', en: 'The group has no price', ar: 'الجروب ملوش سعر' })
  const slots = Array.isArray(g.scheduleSlots) ? g.scheduleSlots.length : 0
  const { sessions, hours } = cycleOf(g.level, slots, g.sessionMinutes ?? settings.defaultSessionMinutes)
  // instructor: group > place > his default (the pay statement's order); an online group takes the online % / fixed
  const o = g.subjectOfferings[0]
  let teacher = { fixed: 0, percent: 0, perSession: 0 }
  if (!o) notes.push({ key: 'NO_TEACHER', en: 'No instructor yet — his pay is not counted', ar: 'مفيش مدرب لسه — أجره مش محسوب' })
  else {
    const [place, t] = await Promise.all([
      prisma.teacherPlacePay.findUnique({ where: { teacherId_campusId: { teacherId: o.teacherId, campusId: g.campusId } }, select: { fixedAmount: true, percentOfStudentPayment: true, perSessionAmount: true, onlineFixedAmount: true, onlinePercent: true, onlinePerSessionAmount: true } }),
      prisma.teacher.findUnique({ where: { id: o.teacherId }, select: { defaultFixedAmount: true, defaultPercentOfStudentPayment: true, defaultPerSessionAmount: true, defaultOnlineFixedAmount: true, defaultOnlinePercent: true, defaultOnlinePerSessionAmount: true } }),
    ])
    const online = groupIsOnline(g.campus.kind, g.scheduleSlots)
    const picked = pickPayRule(
      { fixed: o.overrideFixedAmount, percent: o.overridePercentOfStudentPayment, perSession: o.overridePerSessionAmount },
      place ? { fixed: online && place.onlineFixedAmount != null ? place.onlineFixedAmount : place.fixedAmount, percent: online && place.onlinePercent != null ? place.onlinePercent : place.percentOfStudentPayment, perSession: online && place.onlinePerSessionAmount != null ? place.onlinePerSessionAmount : place.perSessionAmount } : null,
      t ? { fixed: online && t.defaultOnlineFixedAmount != null ? t.defaultOnlineFixedAmount : t.defaultFixedAmount, percent: online && t.defaultOnlinePercent != null ? t.defaultOnlinePercent : t.defaultPercentOfStudentPayment, perSession: online && t.defaultOnlinePerSessionAmount != null ? t.defaultOnlinePerSessionAmount : t.defaultPerSessionAmount } : null,
    )
    teacher = { fixed: num(picked.rule?.fixed), percent: num(picked.rule?.percent), perSession: num(picked.rule?.perSession) }
    if (!teacher.fixed && !teacher.percent && !teacher.perSession) notes.push({ key: 'NO_PAY_RULE', en: 'The instructor has no pay rule — his pay is not counted', ar: 'المدرب ملوش أجر متسجل — أجره مش محسوب' })
  }
  if (g.campus.kind === 'MAIN' && !r.withExpenses.has(g.campusId)) notes.push({ key: 'NO_EXPENSES', en: `No branch expenses recorded for ${r.month} — the result looks better than it is`, ar: `مصاريف الفرع مش متسجلة لشهر ${r.month} — الحساب باين أحسن من الحقيقة` })
  if (!r.branch.has(g.campusId) && g.campus.kind !== 'ONLINE') notes.push({ key: 'NO_HISTORY', en: `The place had no groups in ${r.month} — its costs are not shared yet`, ar: `المكان ماكانش فيه جروبات في ${r.month} — مصاريفه مش متقسّمة لسه` })
  const students = change.students ?? Math.max(g._count.enrollments, g.unnamedHeadcount ?? 0)
  const f = forecast({
    students, price, sessions, hours, teacher,
    partnerPct: r.partnerPct.get(g.campusId) ?? 0,
    branch: r.branch.get(g.campusId) ?? { basis: settings.methods.branch, rate: 0 },
    company: r.company, lowMarginPct: settings.lowMarginPct,
  })
  return { ...f, groupId: g.id, name: nameOf(g), campusId: g.campusId, price, sessions, hours, notes, basisMonth: r.month }
}

/** S1719 / S1721: the card in the group screen. Money lines only for people who see company money (owner rule). */
export async function groupLoss(user: Who, groupId: string, change: { students?: number; price?: number } = {}) {
  if (!(await canSeeGroup(user, groupId))) return null
  const g = (await prisma.classSection.findUnique({ where: { id: groupId }, select: GROUP_SELECT as never })) as unknown as G | null
  if (!g) return null
  const f = await forecastOf(g, change)
  const [check, merge, online, waiting] = await Promise.all([
    prisma.groupLossCheck.findUnique({ where: { classSectionId: groupId } }),
    g.levelId ? prisma.classSection.findMany({ where: { levelId: g.levelId, campusId: g.campusId, status: 'ACTIVE', isActive: true, cancelledAt: null, id: { not: g.id }, kind: 'GROUP' }, select: { id: true, className: true, sectionName: true, maxStudents: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } }, take: 10 }) : [],
    g.levelId ? prisma.classSection.findMany({ where: { levelId: g.levelId, status: 'ACTIVE', isActive: true, cancelledAt: null, id: { not: g.id }, OR: [{ deliveryMode: 'ONLINE' as never }, { campus: { kind: 'ONLINE' } }] }, select: { id: true, className: true, sectionName: true }, take: 3 }) : [],
    g.levelId ? waitingCount({ levelId: g.levelId, campusId: g.campusId }) : 0,
  ])
  const branchPart = f.costs > 0 ? (f.lines.find((l) => l.kind === 'BRANCH')?.amount ?? 0) / f.costs : 0
  const fixes = f.flag === 'LOSS' || f.flag === 'LOW' ? suggestFixes({
    students: f.students, breakEven: f.breakEven, priceToBreakEven: f.priceToBreakEven, price: f.price, waiting, branchPart,
    merge: merge.map((m) => ({ id: m.id, name: nameOf(m), students: m._count.enrollments, seats: m.maxStudents != null ? Math.max(0, m.maxStudents - m._count.enrollments) : null })).filter((m) => m.seats == null || m.seats > 0),
    online: online.map((o) => ({ id: o.id, name: nameOf(o) })),
  }) : []
  const places = await loadPlaces(user)
  const money = places.all && user.role !== 'BRANCH_MANAGER'
  const { checkPermission } = await import('@/lib/rbac')
  const override = check?.overrideAt && overrideHolds(check.overrideStudents, f.students) ? { at: check.overrideAt, reason: check.overrideReason, students: check.overrideStudents, by: check.overrideById ? (await (await import('@/lib/contacts/contact-log')).staffNames([check.overrideById])).get(check.overrideById) ?? null : null } : null
  return {
    groupId: g.id, name: f.name, flag: f.flag, students: f.students, breakEven: f.breakEven, healthyAt: f.healthyAt, lowMarginPct: (await profitSettings()).lowMarginPct,
    notes: f.notes, fixes, basisMonth: f.basisMonth, override, whatIf: change.students != null || change.price != null,
    money: money ? { income: f.income, costs: f.costs, profit: f.profit, margin: f.margin, lines: f.lines, price: f.price, priceToBreakEven: f.priceToBreakEven, sessions: f.sessions, hours: f.hours } : null,
    can: {
      openAnyway: checkPermission(user.role as never, 'group_start', 'update') && (f.flag === 'LOSS' || f.flag === 'LOW') && !override,
      setMinimum: checkPermission(user.role as never, 'platform_settings', 'update') && f.breakEven != null,
    },
  }
}

/** S2464: «open it anyway» — a warning, never a block; recorded with who / why / at how many students. */
export async function openAnyway(user: Who, groupId: string, reason: string) {
  const g = (await prisma.classSection.findUnique({ where: { id: groupId }, select: GROUP_SELECT as never })) as unknown as G | null
  if (!g) return { ok: false as const, code: 'NOT_FOUND' }
  const f = await forecastOf(g)
  if (f.flag !== 'LOSS' && f.flag !== 'LOW') return { ok: false as const, code: 'NOT_LOSING' }
  const data = { campusId: g.campusId, flag: f.flag, students: f.students, breakEven: f.breakEven, healthyAt: f.healthyAt, profit: f.profit, margin: f.margin, checkedAt: new Date(), overrideById: user.id, overrideAt: new Date(), overrideReason: reason.trim().slice(0, 300), overrideStudents: f.students }
  await prisma.groupLossCheck.upsert({ where: { classSectionId: groupId }, create: { classSectionId: groupId, ...data }, update: data })
  return { ok: true as const }
}

/** S1722: make the break-even the group's «minimum to start» (a GROUP rule in Group policies; other fields kept). */
export async function setMinimum(user: Who, groupId: string) {
  const g = (await prisma.classSection.findUnique({ where: { id: groupId }, select: GROUP_SELECT as never })) as unknown as G | null
  if (!g) return { ok: false as const, code: 'NOT_FOUND' }
  const f = await forecastOf(g, { students: 1 })
  if (f.breakEven == null) return { ok: false as const, code: 'NO_BREAK_EVEN' }
  const n = Math.min(200, f.breakEven)
  const old = await prisma.groupPolicy.findFirst({ where: { scopeType: 'GROUP', scopeId: groupId } })
  if (old) await prisma.groupPolicy.update({ where: { id: old.id }, data: { minStudents: n } })
  else await prisma.groupPolicy.create({ data: { scopeType: 'GROUP', scopeId: groupId, minStudents: n } })
  return { ok: true as const, minStudents: n, by: user.id }
}

/** The groups the daily check looks at: running or about to start, real groups with a level (not recorded / One-to-One). */
const checkWhere = { status: 'ACTIVE', isActive: true, cancelledAt: null, kind: 'GROUP', levelId: { not: null } }

/** Owner + branch manager of the place = the default people (S2433 rules may change them). */
async function defaultPeople(campusId: string) {
  const users = await prisma.user.findMany({ where: { isActive: true, OR: [{ role: 'SUPER_ADMIN' as never }, { role: 'BRANCH_MANAGER' as never, branchManager: { campusId } }] }, select: { id: true } })
  return users.map((u) => u.id)
}

/** S1720: the daily check — store each group's colour, tell people when it gets worse. */
export async function lossSweep() {
  const out = { checked: 0, alerted: 0 }
  const settings = await profitSettings()
  if (!settings.lossAlerts) return out
  clearLossCache()
  const groups = (await prisma.classSection.findMany({ where: checkWhere as never, select: GROUP_SELECT as never, take: 2000 })) as unknown as G[]
  const { notifyUsers } = await import('@/lib/notifications/events')
  for (const g of groups) {
    try {
      const f = await forecastOf(g)
      const prev = await prisma.groupLossCheck.findUnique({ where: { classSectionId: g.id } })
      const bad = f.flag === 'LOSS' || f.flag === 'LOW'
      const alert = alertNeeded(prev, { flag: f.flag, students: f.students })
      const base = { campusId: g.campusId, flag: f.flag, students: f.students, breakEven: f.breakEven, healthyAt: f.healthyAt, profit: f.profit, margin: f.margin, checkedAt: new Date() }
      // back to green (or «open anyway» no longer holds) → forget the last alert / approval, so the next drop is told again
      const reset = !bad ? { alertedFlag: null, alertedStudents: null, alertedAt: null } : {}
      const dropOverride = prev?.overrideAt && !overrideHolds(prev.overrideStudents, f.students) ? { overrideById: null, overrideAt: null, overrideReason: null, overrideStudents: null } : {}
      const alerted = alert ? { alertedFlag: f.flag, alertedStudents: f.students, alertedAt: new Date() } : {}
      await prisma.groupLossCheck.upsert({ where: { classSectionId: g.id }, create: { classSectionId: g.id, ...base, ...alerted }, update: { ...base, ...reset, ...dropOverride, ...alerted } })
      out.checked++
      if (!alert) continue
      const need = f.breakEven != null ? Math.max(0, f.breakEven - f.students) : null
      const red = f.flag === 'LOSS'
      const sent = await notifyUsers(await defaultPeople(g.campusId), 'GROUP_LOSS', {
        title: `${red ? '🔴 May lose' : '🟡 Small profit'}: ${f.name} — ${g.campus.name}`,
        titleAr: `${red ? '🔴 جروب هيخسر' : '🟡 جروب ربحه قليل'}: ${f.name} — ${g.campus.name}`,
        message: `${f.students} students now; ${f.breakEven != null ? `${f.breakEven} cover the costs${need ? ` (${need} more)` : ''}` : 'no number of students covers the costs'}. Open the group for what to do.`,
        messageAr: `فيه ${f.students} طالب دلوقتي؛ ${f.breakEven != null ? `محتاج ${f.breakEven} عشان يغطي تكلفته${need ? ` (${need} كمان)` : ''}` : 'مفيش عدد يغطي التكلفة بالسعر ده'}. افتح الجروب تشوف الحلول.`,
        relatedId: g.id,
      }, { campusId: g.campusId })
      if (sent) out.alerted++
    } catch (e) {
      console.error('[LOSS_SWEEP]', g.id, e)
    }
  }
  return out
}

/** For the automatic tasks: groups red / yellow now, and not quiet because of «open it anyway». */
export async function lossForTasks() {
  const rows = await prisma.groupLossCheck.findMany({ where: { flag: { in: ['LOSS', 'LOW'] }, students: { gt: 0 } }, select: { classSectionId: true, campusId: true, flag: true, students: true, breakEven: true, overrideStudents: true, overrideAt: true } })
  const live = rows.filter((r) => !(r.overrideAt && overrideHolds(r.overrideStudents, r.students)))
  if (!live.length) return []
  const groups = await prisma.classSection.findMany({ where: { id: { in: live.map((r) => r.classSectionId) }, ...(checkWhere as object) }, select: { id: true, className: true, sectionName: true } })
  const name = new Map(groups.map((g) => [g.id, nameOf(g)]))
  return live.filter((r) => name.has(r.classSectionId)).map((r) => ({ id: r.classSectionId, campusId: r.campusId, name: name.get(r.classSectionId)!, flag: r.flag as LossFlag, students: r.students, breakEven: r.breakEven }))
}

/** Owner board + today tasks: the red / yellow groups inside these places. */
export async function riskGroups(places: { all: boolean; campusIds: string[] }) {
  const list = await lossForTasks()
  return list.filter((g) => places.all || (g.campusId != null && places.campusIds.includes(g.campusId))).sort((a, b) => (a.flag === b.flag ? 0 : a.flag === 'LOSS' ? -1 : 1))
}

/** S1725: main branches with no expense recorded for last month (from the reminder day of the month). */
export async function branchesMissingExpenses(places?: { all: boolean; campusIds: string[] }) {
  const settings = await profitSettings()
  const today = cairoToday()
  if (!reminderDue(today, settings.expensesReminderDay)) return []
  const month = prevMonth(today.slice(0, 7))
  const b = (await import('@/lib/teachers/pay-statement-calc')).monthBounds(month)
  if (!b) return []
  const branches = await prisma.campus.findMany({ where: { kind: 'MAIN', isActive: true, ...(places && !places.all ? { id: { in: places.campusIds } } : {}) }, select: { id: true, name: true } })
  if (!branches.length) return []
  const has = new Set((await prisma.expense.findMany({ where: { isDeleted: false, campusId: { in: branches.map((c) => c.id) }, date: { gte: b.from, lt: b.to } }, select: { campusId: true }, distinct: ['campusId'] })).map((e) => e.campusId))
  return branches.filter((c) => !has.has(c.id)).map((c) => ({ ...c, month }))
}

/** S1725: the monthly reminder (once per branch per month: the work task keeps it from repeating). */
export async function expensesReminderJob() {
  const missing = await branchesMissingExpenses()
  if (!missing.length) return { branches: 0 }
  const { notifyUsers } = await import('@/lib/notifications/events')
  const { getSetting, setSetting } = await import('@/lib/settings/app-settings')
  const sent = await getSetting<Record<string, string>>('loss.expensesReminded', {})
  let n = 0
  for (const c of missing) {
    const key = `${c.id}:${c.month}`
    if (sent[key]) continue
    const people = await prisma.user.findMany({ where: { isActive: true, OR: [{ role: 'SUPER_ADMIN' as never }, { role: 'ACCOUNTANT' as never }, { role: 'BRANCH_MANAGER' as never, branchManager: { campusId: c.id } }] }, select: { id: true } })
    await notifyUsers(people.map((p) => p.id), 'BRANCH_EXPENSES', {
      title: `Record the expenses of ${c.name} for ${c.month}`, titleAr: `سجّل مصاريف ${c.name} لشهر ${c.month}`,
      message: 'Rent, power, cleaning… — without them the profit of each group looks better than it is.', messageAr: 'إيجار، كهربا، نضافة… — من غيرها ربح كل جروب بيبان أحسن من الحقيقة.',
      relatedId: c.id,
    }, { campusId: c.id })
    sent[key] = cairoToday()
    n++
  }
  if (n) await setSetting('loss.expensesReminded', Object.fromEntries(Object.entries(sent).slice(-200)))
  return { branches: n }
}
