/**
 * Step 4 (owner 4/12, docs/design-step4.md) — profitability (server). Pure maths: ./rules.ts.
 * One UNIT per group that lived in the month (payments, attendance or a session log), + one «extra fees» unit per branch
 * (invoices with no group), + one «partner contract» unit per partner place when the partner pays TechNova.
 *  - income      = payments of the month − refunds approved in the month (the P&L rule), by the invoice's group;
 *  - instructor  = the pay statement of every instructor for the month (per group);
 *  - partner     = the place's deal for the month (lib/partners/deal-engine): TechNova pays → cost shared over the place's
 *                  groups by income; the partner pays → income;
 *  - branch      = approved expenses of the branch + salary slips of its non-instructor staff, shared by HOURS (setting);
 *  - company     = expenses of the head-office places / company categories (setting), shared by INCOME (setting).
 * Every shared line keeps its item name and how it was worked out (owner 4/12). Month = calendar month (like the pay statement).
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { teacherPayStatement } from '@/lib/teachers/pay-statement'
import { monthBounds } from '@/lib/teachers/pay-statement-calc'
import { dealFor, scopeOutcome } from '@/lib/partners/deal-engine'
import { dealAdjustment } from '@/lib/partners/deal'
import { salaryWhereFor } from '@/lib/finance/pnl-totals'
import { cairoToday } from '@/lib/dates/cairo'
import { DEFAULT_EXPENSE_CATEGORIES } from '@/lib/treasury/rules'
import { loadPlaces, type Who } from '@/lib/places/server'
import { profitability, rollup, DEFAULT_METHODS, BASES, forecastNext, type Basis, type CostItem, type Methods, type Result, type Unit } from './rules'

export const PROFIT_KEY = 'profit.settings'
/** lossAlerts / expensesReminderDay: S1720 / S1725 «the group will lose» (lib/loss) — on by default, reminder on the 3rd */
export interface ProfitSettings { methods: Methods; lowMarginPct: number; companyCampusIds: string[]; companyCategoryKeys: string[]; defaultSessionMinutes: number; lossAlerts: boolean; expensesReminderDay: number }
export const DEFAULT_PROFIT: ProfitSettings = { methods: DEFAULT_METHODS, lowMarginPct: 15, companyCampusIds: [], companyCategoryKeys: [], defaultSessionMinutes: 90, lossAlerts: true, expensesReminderDay: 3 }

export async function profitSettings(): Promise<ProfitSettings> {
  const s = await getSetting<Partial<ProfitSettings>>(PROFIT_KEY, {})
  const basis = (b: unknown, d: Basis) => ((BASES as readonly string[]).includes(String(b)) ? (b as Basis) : d)
  return {
    methods: { branch: basis(s.methods?.branch, DEFAULT_METHODS.branch), company: basis(s.methods?.company, DEFAULT_METHODS.company) },
    lowMarginPct: Number.isFinite(Number(s.lowMarginPct)) ? Math.min(90, Math.max(0, Number(s.lowMarginPct))) : 15,
    companyCampusIds: Array.isArray(s.companyCampusIds) ? s.companyCampusIds.map(String).slice(0, 50) : [],
    companyCategoryKeys: Array.isArray(s.companyCategoryKeys) ? s.companyCategoryKeys.map(String).slice(0, 50) : [],
    defaultSessionMinutes: Number(s.defaultSessionMinutes) >= 15 && Number(s.defaultSessionMinutes) <= 600 ? Number(s.defaultSessionMinutes) : 90,
    lossAlerts: s.lossAlerts !== false,
    expensesReminderDay: Number(s.expensesReminderDay) >= 1 && Number(s.expensesReminderDay) <= 28 ? Math.round(Number(s.expensesReminderDay)) : 3,
  }
}
export async function saveProfitSettings(v: ProfitSettings, userId: string) {
  await setSetting(PROFIT_KEY, v, userId)
  cache.clear()
  ;(await import('@/lib/loss/engine')).clearLossCache() // the loss warning reads the same settings
}

const num = (v: unknown) => Number(v ?? 0)
const r2 = (n: number) => Math.round(n * 100) / 100
const ymd = (d: Date) => d.toISOString().slice(0, 10)
export const thisMonth = () => cairoToday().slice(0, 7)
export function prevMonth(ym: string, back = 1) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - back, 1))
  return d.toISOString().slice(0, 7)
}

function ageBand(dob: Date | null, at: Date): string | null {
  if (!dob) return null
  const age = (at.getTime() - dob.getTime()) / (365.25 * 86_400_000)
  return age < 7 ? '4-6' : age < 10 ? '7-9' : age < 13 ? '10-12' : age < 16 ? '13-15' : '16+'
}
function dayTime(slots: unknown): string | null {
  const s = Array.isArray(slots) ? (slots as { dayOfWeek?: number; time?: string }[]).filter((x) => typeof x?.dayOfWeek === 'number' && typeof x?.time === 'string') : []
  if (!s.length) return null
  const first = [...s].sort((a, b) => a.dayOfWeek! - b.dayOfWeek! || a.time!.localeCompare(b.time!))[0]
  const h = Number(first.time!.slice(0, 2))
  return `${first.dayOfWeek}:${h < 12 ? 'AM' : h < 17 ? 'NOON' : 'PM'}`
}
const mostCommon = (xs: (string | null | undefined)[]) => {
  const c = new Map<string, number>()
  for (const x of xs) if (x && x.trim()) c.set(x.trim(), (c.get(x.trim()) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export interface UnitInfo { key: string; label: string; branchId: string | null; branch: string | null; kind: 'GROUP' | 'FEES' | 'PARTNER'; dims: Record<string, string | null>; students: number; sessions: number; hours: number; pricePerStudent: number | null }
export interface MonthProfit { month: string; settings: ProfitSettings; units: Unit[]; info: Map<string, UnitInfo>; results: Result[]; names: Record<string, string> }

const cache = new Map<string, { at: number; v: MonthProfit }>()
const TTL = 5 * 60_000

/** Every unit of the month, company-wide (shares need the whole picture; the screen filters by places afterwards). */
export async function monthProfit(month: string, lang: 'en' | 'ar' = 'ar'): Promise<MonthProfit | null> {
  const ck = `${month}|${lang}`
  const hit = cache.get(ck)
  if (hit && Date.now() - hit.at < TTL) return hit.v
  const b = monthBounds(month)
  if (!b) return null
  const { from, to } = b
  const settings = await profitSettings()
  const ar = lang === 'ar'

  // ── money in ──
  const [payments, refunds] = await Promise.all([
    prisma.feePayment.findMany({ where: { status: 'COMPLETED', paymentDate: { gte: from, lt: to } }, select: { amount: true, studentId: true, invoice: { select: { classSectionId: true } }, student: { select: { campusId: true } } } }),
    prisma.refund.findMany({ where: { status: 'APPROVED', approvedAt: { gte: from, lt: to } }, select: { amount: true, studentId: true, invoiceId: true } }),
  ])
  const refundInv = refunds.length ? await prisma.feeInvoice.findMany({ where: { id: { in: refunds.map((r) => r.invoiceId) } }, select: { id: true, classSectionId: true, student: { select: { campusId: true } } } }) : []
  const incomeByGroup = new Map<string, number>(), feesByCampus = new Map<string, number>()
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v)
  for (const p of payments) p.invoice?.classSectionId ? add(incomeByGroup, p.invoice.classSectionId, num(p.amount)) : add(feesByCampus, p.student.campusId, num(p.amount))
  for (const r of refunds) {
    const inv = refundInv.find((i) => i.id === r.invoiceId)
    if (inv?.classSectionId) add(incomeByGroup, inv.classSectionId, -num(r.amount))
    else if (inv) add(feesByCampus, inv.student.campusId, -num(r.amount))
  }

  // ── groups that lived in the month ──
  const [attRows, logRows] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: from, lt: to } }, select: { attendanceDate: true, studentEnrollment: { select: { classSectionId: true, studentId: true } } } }),
    prisma.groupSessionLog.findMany({ where: { sessionDate: { gte: from, lt: to }, status: 'HELD' }, select: { classSectionId: true, sessionDate: true, headcount: true } }),
  ])
  const sessionDays = new Map<string, Set<string>>(), studentsIn = new Map<string, Set<string>>()
  for (const a of attRows) {
    const g = a.studentEnrollment.classSectionId
    if (!sessionDays.has(g)) sessionDays.set(g, new Set())
    sessionDays.get(g)!.add(ymd(a.attendanceDate))
    if (!studentsIn.has(g)) studentsIn.set(g, new Set())
    studentsIn.get(g)!.add(a.studentEnrollment.studentId)
  }
  const headcount = new Map<string, number>()
  for (const l of logRows) {
    if (!sessionDays.has(l.classSectionId)) sessionDays.set(l.classSectionId, new Set())
    sessionDays.get(l.classSectionId)!.add(ymd(l.sessionDate))
    if (l.headcount) headcount.set(l.classSectionId, Math.max(headcount.get(l.classSectionId) ?? 0, l.headcount))
  }
  const groupIds = [...new Set([...incomeByGroup.keys(), ...sessionDays.keys()])]
  const groups = groupIds.length ? await prisma.classSection.findMany({
    where: { id: { in: groupIds } },
    select: {
      id: true, className: true, campusId: true, kind: true, deliveryMode: true, sessionMinutes: true, scheduleSlots: true, priceOverride: true, unnamedHeadcount: true,
      campus: { select: { name: true, kind: true, partnerId: true, partner: { select: { name: true } } } },
      level: { select: { id: true, name: true, monthlyPrice: true, subject: { select: { id: true, name: true, track: { select: { id: true, name: true } } } } } },
      subjectOfferings: { where: { teacherId: { not: null } }, select: { teacherId: true, teacher: { select: { firstName: true, lastName: true } } }, take: 1, orderBy: { createdAt: 'asc' } },
      enrollments: { where: { status: 'ACTIVE' }, select: { studentId: true } },
    },
  } as never) as unknown as {
    id: string; className: string; campusId: string; kind: string; deliveryMode: string; sessionMinutes: number | null; scheduleSlots: unknown; priceOverride: unknown; unnamedHeadcount: number | null
    campus: { name: string; kind: string; partnerId: string | null; partner: { name: string } | null }
    level: { id: string; name: string; monthlyPrice: unknown; subject: { id: string; name: string; track: { id: string; name: string } | null } | null } | null
    subjectOfferings: { teacherId: string; teacher: { firstName: string; lastName: string } | null }[]
    enrollments: { studentId: string }[]
  }[] : []
  const allStudentIds = [...new Set(groups.flatMap((g) => [...(studentsIn.get(g.id) ?? []), ...g.enrollments.map((e) => e.studentId)]))]
  const students = allStudentIds.length ? await prisma.student.findMany({ where: { id: { in: allStudentIds } }, select: { id: true, dateOfBirth: true, sourceOfInfo: true } }) : []
  const stu = new Map(students.map((s) => [s.id, s]))

  // ── instructor pay (statement per instructor) ──
  const teacherIds = [...new Set(groups.flatMap((g) => g.subjectOfferings.map((o) => o.teacherId)))]
  const logTeachers = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: from, lt: to }, taughtByTeacherId: { not: null } }, select: { taughtByTeacherId: true }, distinct: ['taughtByTeacherId'] } as never).catch(() => []) as { taughtByTeacherId: string | null }[]
  for (const t of logTeachers) if (t.taughtByTeacherId && !teacherIds.includes(t.taughtByTeacherId)) teacherIds.push(t.taughtByTeacherId)
  const payByGroup = new Map<string, number>()
  for (const tId of teacherIds) {
    try {
      const st = await teacherPayStatement(tId, month)
      for (const g of st?.groups ?? []) add(payByGroup, g.id, num(g.total))
    } catch (e) {
      console.error('[PROFIT_TEACHER_PAY]', tId, e)
    }
  }

  // ── units ──
  const units: Unit[] = []
  const info = new Map<string, UnitInfo>()
  for (const g of groups) {
    const sIds = [...(studentsIn.get(g.id) ?? new Set(g.enrollments.map((e) => e.studentId)))]
    const n = Math.max(sIds.length, headcount.get(g.id) ?? 0, g.unnamedHeadcount ?? 0)
    const sessions = sessionDays.get(g.id)?.size ?? 0
    const hours = r2((sessions * (g.sessionMinutes ?? settings.defaultSessionMinutes)) / 60)
    const income = r2(incomeByGroup.get(g.id) ?? 0)
    const price = g.priceOverride != null ? num(g.priceOverride) : g.level?.monthlyPrice != null ? num(g.level.monthlyPrice) : n > 0 && income > 0 ? r2(income / n) : null
    const t = g.subjectOfferings[0]?.teacher
    const ages = sIds.map((id) => ageBand(stu.get(id)?.dateOfBirth ?? null, from))
    const mode = g.kind === 'ONE_TO_ONE' ? 'ONE_TO_ONE' : g.kind === 'RECORDED' ? 'RECORDED' : g.deliveryMode === 'ONLINE' ? 'ONLINE' : g.deliveryMode === 'HYBRID' ? 'HYBRID' : 'BRANCH'
    const dims = {
      group: g.id, course: g.level?.subject?.name ?? null, level: g.level ? `${g.level.subject?.name ?? ''} · ${g.level.name}`.trim() : null,
      track: g.level?.subject?.track?.name ?? null, instructor: t ? `${t.firstName} ${t.lastName}`.trim() : null,
      partner: g.campus.partner?.name ?? 'TechNova', mode, month, age: mostCommon(ages), daytime: dayTime(g.scheduleSlots),
      source: mostCommon(sIds.map((id) => stu.get(id)?.sourceOfInfo)),
    }
    const u: Unit = { key: g.id, branchId: g.campusId, income, teacherPay: r2(payByGroup.get(g.id) ?? 0), partnerShare: 0, direct: [], hours, students: n, sessions, pricePerStudent: price, dims }
    units.push(u)
    info.set(g.id, { key: g.id, label: g.className, branchId: g.campusId, branch: g.campus.name, kind: 'GROUP', dims, students: n, sessions, hours, pricePerStudent: price })
  }
  const campuses = await prisma.campus.findMany({ select: { id: true, name: true, kind: true, partnerId: true, partner: { select: { name: true } } } })
  const campusName = new Map(campuses.map((c) => [c.id, c.name]))
  for (const [campusId, amount] of feesByCampus) {
    if (!amount) continue
    const key = `fees:${campusId}`
    const c = campuses.find((x) => x.id === campusId)
    const dims = { group: null, course: null, level: null, track: null, instructor: null, partner: c?.partner?.name ?? 'TechNova', mode: 'FEES', month, age: null, daytime: null, source: null }
    units.push({ key, branchId: campusId, income: r2(amount), teacherPay: 0, partnerShare: 0, direct: [], hours: 0, students: 0, sessions: 0, pricePerStudent: null, dims })
    info.set(key, { key, label: ar ? 'رسوم إضافية' : 'Extra fees', branchId: campusId, branch: c?.name ?? null, kind: 'FEES', dims, students: 0, sessions: 0, hours: 0, pricePerStudent: null })
  }

  // ── partner deals ──
  for (const c of campuses.filter((x) => x.kind === 'PARTNER' && x.partnerId)) {
    try {
      const d = await dealFor(c.partnerId!, c.id, from, new Date(to.getTime() - 1))
      // schools part هـ: + the programme deals of this partner on this place's groups
      const sc = await scopeOutcome(c.partnerId!, d as never, [c.id], from, new Date(to.getTime() - 1))
      if (!sc) continue
      // 16/12: with the partner collecting, the families' money is already in the groups' income — only what the deal changes
      // beyond it counts (the partner's share it keeps), never TechNova's share a second time
      const bal = r2(sc.parts.reduce((s, p) => s + dealAdjustment(p.deal.collector, num(p.result.balanceForTechNova), p.facts), 0))
      const mine = units.filter((u) => u.branchId === c.id && !u.key.startsWith('fees:'))
      if (bal < 0) {
        const total = mine.reduce((a, u) => a + Math.max(0, u.income), 0)
        for (const u of mine) u.partnerShare = r2(-bal * (total > 0 ? Math.max(0, u.income) / total : 1 / Math.max(1, mine.length)))
        if (!mine.length) {
          const key = `partner:${c.id}`
          const dims = { group: null, course: null, level: null, track: null, instructor: null, partner: c.partner?.name ?? null, mode: 'PARTNER', month, age: null, daytime: null, source: null }
          units.push({ key, branchId: c.id, income: 0, teacherPay: 0, partnerShare: r2(-bal), direct: [], hours: 0, students: 0, sessions: 0, pricePerStudent: null, dims })
          info.set(key, { key, label: ar ? 'عقد الشريك' : 'Partner contract', branchId: c.id, branch: c.name, kind: 'PARTNER', dims, students: 0, sessions: 0, hours: 0, pricePerStudent: null })
        }
      } else if (bal > 0) {
        const key = `partner:${c.id}`
        const dims = { group: null, course: null, level: null, track: null, instructor: null, partner: c.partner?.name ?? null, mode: 'PARTNER', month, age: null, daytime: null, source: null }
        units.push({ key, branchId: c.id, income: r2(bal), teacherPay: 0, partnerShare: 0, direct: [], hours: 0, students: 0, sessions: 0, pricePerStudent: null, dims })
        info.set(key, { key, label: ar ? 'عقد الشريك (بيدفع لنا)' : 'Partner contract (pays us)', branchId: c.id, branch: c.name, kind: 'PARTNER', dims, students: 0, sessions: 0, hours: 0, pricePerStudent: null })
      }
    } catch (e) {
      console.error('[PROFIT_PARTNER_DEAL]', c.id, e)
    }
  }

  // ── costs: expenses + staff salaries (instructors are already in their groups) ──
  const [expenses, cats, slips] = await Promise.all([
    prisma.expense.findMany({ where: { isDeleted: false, isApproved: true, date: { gte: from, lt: to } }, select: { amount: true, campusId: true, category: true, categoryId: true, workProjectId: true } }),
    prisma.expenseCategoryDef.findMany({ select: { id: true, key: true, nameEn: true, nameAr: true } }),
    prisma.salarySlip.findMany({ where: salaryWhereFor(from, new Date(to.getTime() - 1)), select: { employeeId: true, netSalary: true, advancePart: true } }),
  ])
  const catOf = (e: { category: string; categoryId: string | null }) => {
    const c = (e.categoryId ? cats.find((x) => x.id === e.categoryId) : cats.find((x) => x.key === e.category)) ?? DEFAULT_EXPENSE_CATEGORIES.find((x) => x.key === e.category)
    return { key: c?.key ?? e.category, name: c ? (ar ? c.nameAr : c.nameEn) : e.category }
  }
  const branchCosts: Record<string, CostItem[]> = {}
  const company: CostItem[] = []
  const put = (list: CostItem[], label: string, amount: number) => {
    const had = list.find((i) => i.label === label)
    if (had) had.amount = r2(had.amount + amount)
    else list.push({ label, amount: r2(amount) })
  }
  const companyPlace = new Set(settings.companyCampusIds), companyCat = new Set(settings.companyCategoryKeys)
  for (const e of expenses) {
    const c = catOf(e)
    if (companyPlace.has(e.campusId) || companyCat.has(c.key)) put(company, c.name, num(e.amount))
    else put((branchCosts[e.campusId] ??= []), c.name, num(e.amount))
  }
  if (slips.length) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(slips.map((s) => s.employeeId))] } },
      select: { id: true, teacher: { select: { id: true } }, admin: { select: { campusId: true } }, branchManager: { select: { campusId: true } }, secretary: { select: { campusId: true } }, marketingStaff: { select: { campusId: true } }, accountant: { select: { campusId: true } } },
    })
    const label = ar ? 'رواتب الموظفين' : 'Staff salaries'
    for (const s of slips) {
      const u = users.find((x) => x.id === s.employeeId)
      if (!u || u.teacher) continue // instructors: their pay is already on their groups
      const place = u.branchManager?.campusId ?? u.secretary?.campusId ?? u.marketingStaff?.campusId ?? u.accountant?.campusId ?? u.admin?.campusId ?? null
      if (!place || companyPlace.has(place) || u.admin || u.accountant || u.marketingStaff) put(company, label, num(s.netSalary) + num(s.advancePart))
      else put((branchCosts[place] ??= []), label, num(s.netSalary) + num(s.advancePart))
    }
  }
  // a branch with costs but no unit this month: its costs go to the company pool, so nothing is lost
  for (const [campusId, items] of Object.entries(branchCosts)) {
    if (units.some((u) => u.branchId === campusId)) continue
    for (const i of items) put(company, `${i.label} — ${campusName.get(campusId) ?? ''}`, i.amount)
    delete branchCosts[campusId]
  }

  const results = profitability({ units, branchCosts, companyCosts: company, methods: settings.methods, lowMarginPct: settings.lowMarginPct })
  const names: Record<string, string> = Object.fromEntries(campuses.map((c) => [c.id, c.name]))
  const v: MonthProfit = { month, settings, units, info, results, names }
  cache.set(ck, { at: Date.now(), v })
  return v
}

export const DIMS = ['group', 'branch', 'course', 'level', 'track', 'instructor', 'partner', 'mode', 'age', 'daytime', 'source'] as const
export type Dim = (typeof DIMS)[number]

/** The screen: one month, one angle, inside the person's places. Branch managers see income only (no costs / profit). */
export async function profitReport(user: Who, opts: { month?: string; dim?: Dim; lang?: 'en' | 'ar'; campusId?: string | null }) {
  const month = opts.month && /^\d{4}-\d{2}$/.test(opts.month) ? opts.month : thisMonth()
  const dim: Dim = opts.dim && (DIMS as readonly string[]).includes(opts.dim) ? opts.dim : 'group'
  const lang = opts.lang ?? 'ar'
  const places = await loadPlaces(user)
  const companyMoney = places.all && user.role !== 'BRANCH_MANAGER'
  const mp = await monthProfit(month, lang)
  if (!mp) return null
  const inPlace = (u: Unit) => (places.all || (u.branchId != null && places.campusIds.includes(u.branchId))) && (!opts.campusId || u.branchId === opts.campusId)
  const units = mp.units.filter(inPlace)
  const resultOf = new Map(mp.results.map((r) => [r.key, r]))
  const results = units.map((u) => resultOf.get(u.key)!).filter(Boolean)

  let rows: (Result & { count: number; label: string; branch: string | null; students: number; sessions: number; hours: number; pricePerStudent: number | null; kind?: string })[]
  if (dim === 'group') {
    rows = results.map((r) => {
      const i = mp.info.get(r.key)!
      return { ...r, count: 1, label: i.label, branch: i.branch, students: i.students, sessions: i.sessions, hours: i.hours, pricePerStudent: i.pricePerStudent, kind: i.kind }
    }).sort((a, b) => a.profit - b.profit)
  } else {
    rows = rollup(units, results, dim, mp.settings.lowMarginPct).map((r) => {
      const us = units.filter((u) => ((dim === 'branch' ? u.branchId : u.dims?.[dim]) ?? '—') === r.key)
      return { ...r, label: dim === 'branch' ? mp.names[r.key] ?? r.key : r.key, branch: null, students: us.reduce((a, u) => a + u.students, 0), sessions: us.reduce((a, u) => a + u.sessions, 0), hours: r2(us.reduce((a, u) => a + u.hours, 0)), pricePerStudent: null }
    })
  }

  // «needs a decision»: a group losing this month AND last month; a low margin (only for people who see costs)
  let decisions: { key: string; label: string; why: 'LOSS_TWICE' | 'LOSS' | 'LOW' }[] = []
  if (companyMoney) {
    const prev = await monthProfit(prevMonth(month), lang)
    const prevLoss = new Set((prev?.results ?? []).filter((r) => r.flag === 'LOSS').map((r) => r.key))
    decisions = results.filter((r) => r.flag !== 'OK').map((r) => ({ key: r.key, label: mp.info.get(r.key)?.label ?? r.key, why: (r.flag === 'LOSS' ? (prevLoss.has(r.key) ? 'LOSS_TWICE' : 'LOSS') : 'LOW') as 'LOSS_TWICE' | 'LOSS' | 'LOW' }))
      .sort((a, b) => (a.why === 'LOSS_TWICE' ? 0 : a.why === 'LOSS' ? 1 : 2) - (b.why === 'LOSS_TWICE' ? 0 : b.why === 'LOSS' ? 1 : 2)).slice(0, 30)
  }
  const totals = {
    income: r2(results.reduce((a, r) => a + r.income, 0)),
    costs: r2(results.reduce((a, r) => a + r.costs, 0)),
    teacherPay: r2(results.reduce((a, r) => a + r.lines.filter((l) => l.kind === 'TEACHER').reduce((x, l) => x + l.amount, 0), 0)),
    profit: r2(results.reduce((a, r) => a + r.profit, 0)),
    units: results.length,
    losing: results.filter((r) => r.flag === 'LOSS').length,
  }
  const strip = <T extends { lines: unknown; costs: number; profit: number; margin: number | null; perStudent: number | null; perSession: number | null; breakEven: number | null; flag: string }>(r: T) =>
    companyMoney ? r : { ...r, lines: [], costs: 0, profit: 0, margin: null, perStudent: null, perSession: null, breakEven: null, flag: 'OK' }
  return {
    month, dim, companyMoney, settings: companyMoney ? mp.settings : null,
    totals: companyMoney ? totals : { income: totals.income, units: totals.units },
    rows: rows.map(strip), decisions,
  }
}

/** Six months of totals (company or the person's places) + next month's guess. */
export async function profitTrend(user: Who, month: string, lang: 'en' | 'ar' = 'ar') {
  const places = await loadPlaces(user)
  const companyMoney = places.all && user.role !== 'BRANCH_MANAGER'
  const months = [5, 4, 3, 2, 1, 0].map((n) => prevMonth(month, n))
  const out: { month: string; income: number; costs: number | null; profit: number | null }[] = []
  for (const m of months) {
    const mp = await monthProfit(m, lang)
    const keep = (mp?.results ?? []).filter((r) => { const u = mp!.units.find((x) => x.key === r.key); return places.all || (u?.branchId != null && places.campusIds.includes(u.branchId)) })
    const income = r2(keep.reduce((a, r) => a + r.income, 0))
    out.push({ month: m, income, costs: companyMoney ? r2(keep.reduce((a, r) => a + r.costs, 0)) : null, profit: companyMoney ? r2(keep.reduce((a, r) => a + r.profit, 0)) : null })
  }
  const done = out.slice(0, -1) // the current month may be unfinished
  return {
    months: out,
    forecast: { income: forecastNext(done.map((x) => x.income)), profit: companyMoney ? forecastNext(done.map((x) => x.profit ?? 0)) : null },
  }
}
