/**
 * Family packages — engine (S2735–S2746). Pure rules: ./rules. Server only.
 * Billing asks `packageBill` before it uses the group's price (lib/groups/generate-invoices.ts, advance.ts); the size limit of a
 * package is applied in lib/groups/capacity.ts through `packageCap`.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { cyclesInLevel, sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { campusWhere, groupWhere, loadPlaces, type Places } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import {
  cleanFeatures, cycleBill, DEFAULT_SETTINGS, dutiesFor, feature, featureText, freeSeats, levelLeft, levelPrice, offeredHere, upgradeDue,
  type FamilyPackageSettings, type Feature, type PackageInput, type ScopeOf,
} from './rules'

type Db = Prisma.TransactionClient | typeof prisma
export type Who = { id: string; role: string }
export class PackageError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const json = (v: unknown) => v as Prisma.InputJsonValue
/** a child who is really in the group (or holds a seat until he pays) */
const IN = { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never[] }

const KEY = 'familyPackages.settings'
export const packageSettings = async (): Promise<FamilyPackageSettings> => ({ ...DEFAULT_SETTINGS, ...(await getSetting<Partial<FamilyPackageSettings>>(KEY, {})) })
export async function savePackageSettings(v: Partial<FamilyPackageSettings>, userId: string) {
  const next = { ...(await packageSettings()), ...v }
  await setSetting(KEY, next, userId)
  return next
}

const LEVEL = { select: { id: true, name: true, subjectId: true, pricingType: true, numberOfSessions: true, numberOfMonths: true } } as const
const GROUP = { id: true, className: true, sectionName: true, campusId: true, levelId: true, currentCycleNumber: true, cycleSessions: true, familyPackageId: true, kind: true, familyBilled: true, unnamedHeadcount: true, campus: { select: { partnerId: true } }, level: LEVEL } as const
const loadGroup = (id: string, db: Db = prisma) => db.classSection.findUnique({ where: { id }, select: GROUP })
type Group = NonNullable<Awaited<ReturnType<typeof loadGroup>>>
const scopeOf = (g: Group): ScopeOf => ({ partnerId: g.campus.partnerId, campusId: g.campusId, subjectId: g.level?.subjectId ?? null, levelId: g.levelId })
/** months of the level from this one to its end (a whole-level price has one cycle) */
const monthsLeft = (g: Group) => (g.level ? Math.max(1, cyclesInLevel(g.level) - Math.max(0, (g.currentCycleNumber || 1) - 1)) : 1)

type Row = Awaited<ReturnType<typeof prisma.familyPackage.findMany>>[number]
export const shape = (p: Row) => ({ ...p, monthly: Number(p.monthly), levelPct: num(p.levelPct), features: cleanFeatures(p.features) })
export type PackageRow = ReturnType<typeof shape>
/** What a family may see: no cost, no internal fields. */
export const forFamily = (p: PackageRow) => ({ id: p.id, name: p.name, nameAr: p.nameAr, color: p.color, about: p.about, aboutAr: p.aboutAr, features: p.features.map((f) => ({ key: f.key === 'FREE' ? `FREE:${f.id}` : f.key, ...featureText(f) })) })

// ── managing ─────────────────────────────────────────────────────────────────

async function namesOf(rows: { scopeType: string; scopeId: string | null }[]) {
  const ids = (t: string) => rows.filter((r) => r.scopeType === t && r.scopeId).map((r) => r.scopeId!)
  const [p, c, s, l] = await Promise.all([
    prisma.partner.findMany({ where: { id: { in: ids('PARTNER') } }, select: { id: true, name: true } }), prisma.campus.findMany({ where: { id: { in: ids('CAMPUS') } }, select: { id: true, name: true } }),
    prisma.academicSubject.findMany({ where: { id: { in: ids('COURSE') } }, select: { id: true, name: true } }), prisma.level.findMany({ where: { id: { in: ids('LEVEL') } }, select: { id: true, name: true, subject: { select: { name: true } } } }),
  ])
  return new Map<string, string>([...p, ...c, ...s].map((x) => [x.id, x.name] as [string, string]).concat(l.map((x) => [x.id, `${x.subject.name} — ${x.name}`])))
}

/** `cost`: the costs (and so the profit) are for managers only. */
export async function listPackages(user: Who) {
  const cost = checkPermission(user.role as never, 'family_packages' as never, 'approve')
  const [rows, subs, settings] = await Promise.all([
    prisma.familyPackage.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    prisma.packageSubscription.findMany({ where: { status: 'ACTIVE' }, select: { packageId: true, freeSeat: true } }), packageSettings(),
  ])
  const names = await namesOf(rows)
  return {
    settings, canCost: cost,
    packages: rows.map(shape).map((p) => {
      const mine = subs.filter((s) => s.packageId === p.id), given = mine.filter((s) => s.freeSeat).length
      return { ...p, features: cost ? p.features : p.features.map(({ cost: _c, ...f }) => f as Feature), scopeName: p.scopeId ? names.get(p.scopeId) ?? '' : null, children: mine.length, freeLeft: freeSeats(p.freeEvery, mine.length - given, given) }
    }),
  }
}

const data = (v: PackageInput) => ({ name: v.name, nameAr: v.nameAr || null, color: v.color, about: v.about || null, aboutAr: v.aboutAr || null, scopeType: v.scopeType, scopeId: v.scopeId || null, monthly: v.monthly, levelPct: v.levelPct ?? null, freeEvery: v.freeEvery ?? null, features: json(v.features), ...(v.sortOrder !== undefined && { sortOrder: v.sortOrder }) })
async function checkScope(v: PackageInput) {
  if (!v.scopeId) return
  const where = { where: { id: v.scopeId } }
  const n = v.scopeType === 'PARTNER' ? await prisma.partner.count(where) : v.scopeType === 'CAMPUS' ? await prisma.campus.count(where) : v.scopeType === 'COURSE' ? await prisma.academicSubject.count(where) : await prisma.level.count(where)
  if (!n) throw new PackageError('NO_SCOPE', 'Choose what the package is for · اختار الباقة لمين')
}
export async function createPackage(v: PackageInput, userId: string) {
  await checkScope(v)
  const last = await prisma.familyPackage.aggregate({ _max: { sortOrder: true } })
  return shape(await prisma.familyPackage.create({ data: { ...data(v), sortOrder: v.sortOrder ?? (last._max.sortOrder ?? 0) + 1, createdById: userId } }))
}
/** S2743: a change is for new children only — the ones already on it keep what they joined with. */
export async function updatePackage(id: string, v: PackageInput) {
  await checkScope(v)
  if (!(await prisma.familyPackage.count({ where: { id } }))) throw new PackageError('NOT_FOUND', 'Package not found · الباقة مش موجودة', 404)
  return shape(await prisma.familyPackage.update({ where: { id }, data: data(v) }))
}
export async function setPackageStatus(id: string, status: 'DRAFT' | 'PUBLISHED' | 'CLOSED') {
  const p = await prisma.familyPackage.findUnique({ where: { id } })
  if (!p) throw new PackageError('NOT_FOUND', 'Package not found · الباقة مش موجودة', 404)
  if (status === 'PUBLISHED' && !cleanFeatures(p.features).length) throw new PackageError('EMPTY', 'Add at least one feature first · ضيف ميزة واحدة على الأقل الأول')
  if (status === 'PUBLISHED' && !(Number(p.monthly) > 0)) throw new PackageError('NO_PRICE', 'Write the monthly price first · اكتب سعر الشهر الأول')
  if (status === 'DRAFT' && (await prisma.packageSubscription.count({ where: { packageId: id } }))) throw new PackageError('USED', 'Children are on it: close it instead · فيه أطفال عليها: اقفلها بدل ما ترجّعها مسودة', 409)
  return shape(await prisma.familyPackage.update({ where: { id }, data: { status, ...(status === 'PUBLISHED' && !p.publishedAt && { publishedAt: new Date() }) } }))
}
/** Only a package nobody ever took may go. */
export async function deletePackage(id: string) {
  if (await prisma.packageSubscription.count({ where: { packageId: id } })) throw new PackageError('USED', 'Children were on it: close it instead · كان فيه أطفال عليها: اقفلها بدل المسح', 409)
  await prisma.familyPackage.deleteMany({ where: { id, status: { not: 'PUBLISHED' } } })
}

// ── what a group offers ──────────────────────────────────────────────────────

const activeSubs = (groupId: string, db: Db = prisma) => db.packageSubscription.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { id: true, studentId: true, packageId: true, features: true } })
/** Subscriptions of the children really in the group now. */
async function subsInGroup(groupId: string, db: Db = prisma) {
  const subs = await activeSubs(groupId, db)
  if (!subs.length) return subs
  const here = new Set((await db.studentEnrollment.findMany({ where: { classSectionId: groupId, studentId: { in: subs.map((s) => s.studentId) }, status: IN }, select: { studentId: true } })).map((e) => e.studentId))
  return subs.filter((s) => here.has(s.studentId))
}

/** The packages this group may take a child on: its own one; else — without mixing — the one its children are on; else all of the closest scope. */
export async function packagesForGroup(groupId: string, db: Db = prisma): Promise<PackageRow[]> {
  const g = await loadGroup(groupId, db)
  if (!g?.level || g.kind !== 'GROUP' || !g.familyBilled || g.unnamedHeadcount !== null) return []
  if (g.familyPackageId) { const own = await db.familyPackage.findFirst({ where: { id: g.familyPackageId, status: { not: 'DRAFT' } } }); return own ? [shape(own)] : [] }
  const open = await db.familyPackage.findMany({ where: { status: 'PUBLISHED' } })
  if (!open.length) return []
  const all = offeredHere(open, scopeOf(g)).map(shape)
  if ((await packageSettings()).mix) return all
  const on = new Set((await subsInGroup(groupId, db)).map((s) => s.packageId))
  return on.size ? all.filter((p) => on.has(p.id)) : all
}

/** The offered packages with this group's prices (the family screens and the desk). */
export async function packageOffers(groupId: string) {
  const [g, list] = await Promise.all([loadGroup(groupId), packagesForGroup(groupId)])
  if (!g?.level || !list.length) return []
  const months = monthsLeft(g), whole = g.level.pricingType !== 'MONTHLY'
  const inGroup = await prisma.studentEnrollment.count({ where: { classSectionId: groupId, status: IN } })
  return list.map((p) => {
    const cap = feature(p.features, 'MAX_GROUP')?.n ?? null
    return { ...forFamily(p), base: p.monthly, monthly: whole ? null : p.monthly, months, level: whole ? levelPrice(p.monthly, Math.max(2, g.level!.numberOfMonths), p.levelPct ?? 0) : levelPrice(p.monthly, months, p.levelPct), levelPct: p.levelPct, full: cap !== null && inGroup >= cap }
  })
}
export type PackageOffer = Awaited<ReturnType<typeof packageOffers>>[number]

/** S2738: the smallest group size promised to a child of this group (null = none). */
export async function packageCap(groupId: string, db: Db = prisma): Promise<number | null> {
  const g = await db.classSection.findUnique({ where: { id: groupId }, select: { familyPackageId: true } })
  const own = g?.familyPackageId ? await db.familyPackage.findUnique({ where: { id: g.familyPackageId }, select: { features: true } }) : null
  const caps = [...(own ? [own] : []), ...(await subsInGroup(groupId, db))].flatMap((s) => feature(cleanFeatures(s.features), 'MAX_GROUP')?.n ?? [])
  return caps.length ? Math.min(...caps) : null
}

// ── a child on a package ─────────────────────────────────────────────────────

export const activeSub = (studentId: string, groupId: string, db: Db = prisma) => db.packageSubscription.findFirst({ where: { studentId, classSectionId: groupId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } })

function snapshot(p: PackageRow, g: Group, plan: 'MONTH' | 'LEVEL', monthly = p.monthly) {
  const whole = g.level!.pricingType !== 'MONTHLY'
  const months = whole ? Math.max(1, g.level!.numberOfMonths) : monthsLeft(g)
  // a level sold as a whole is always one payment
  const level = whole ? Math.round(monthly * months * (1 - (p.levelPct ?? 0) / 100) * 100) / 100 : plan === 'LEVEL' ? levelPrice(monthly, months, p.levelPct) : null
  if (plan === 'LEVEL' && level === null) throw new PackageError('NO_LEVEL_PRICE', 'The whole level at once is not offered here · الدفع للمستوى كله مش متاح هنا')
  return { packageId: p.id, levelId: g.levelId!, plan: level === null ? 'MONTH' : 'LEVEL', monthly, levelPrice: level, levelMonths: level === null ? null : months, levelInvoiceId: null, features: json(p.features) }
}

/** Puts a child on a package in a group (before he is billed). `monthly` = the price he was promised when he booked (S2501). */
export async function subscribe(v: { studentId: string; groupId: string; packageId: string; plan?: 'MONTH' | 'LEVEL'; monthly?: number; userId: string | null }, db: Db = prisma) {
  const g = await loadGroup(v.groupId, db)
  const p = (await packagesForGroup(v.groupId, db)).find((x) => x.id === v.packageId)
  if (!g?.level || !p) throw new PackageError('NOT_HERE', 'This package is not offered in this group · الباقة دي مش متاحة في الجروب ده', 409)
  const old = await activeSub(v.studentId, v.groupId, db)
  if (old?.packageId === p.id) return old
  if (old) throw new PackageError('HAS_ONE', 'Already on a package here: change it from the student page · عليه باقة هنا بالفعل: غيّرها من صفحة الطالب', 409)
  const cap = feature(p.features, 'MAX_GROUP')?.n
  if (cap && (await db.studentEnrollment.count({ where: { classSectionId: v.groupId, status: IN, studentId: { not: v.studentId } } })) >= cap) throw new PackageError('PACKAGE_FULL', `This package promises ${cap} children at most and the group has more · الباقة دي بتوعد بـ ${cap} بالكتير والجروب فيه أكتر`, 409)
  return db.packageSubscription.create({ data: { studentId: v.studentId, classSectionId: v.groupId, ...snapshot(p, g, v.plan ?? 'MONTH', v.monthly), createdById: v.userId } })
}

/** The level was paid at once and that invoice still stands (not cancelled, not given back). */
async function levelBilled(s: { levelInvoiceId: string | null }, db: Db = prisma) {
  if (!s.levelInvoiceId) return false
  const i = await db.feeInvoice.findUnique({ where: { id: s.levelInvoiceId }, select: { status: true, paidAmount: true, refundedAmount: true } })
  return !!i && i.status !== 'CANCELLED' && !(Number(i.refundedAmount) > 0 && Number(i.refundedAmount) >= Number(i.paidAmount))
}

/** What the whole level costs him from this month on (a level sold as one piece has one price). */
const levelNow = (s: { levelPrice: unknown; levelMonths: number | null }, g: Group) => (s.levelPrice === null ? null : g.level!.pricingType !== 'MONTHLY' ? { price: Number(s.levelPrice), months: s.levelMonths ?? 1 } : levelLeft(Number(s.levelPrice), s.levelMonths ?? 1, monthsLeft(g)))

export interface PackageBill { amount: number; subId: string; name: string; note: { en: string; ar: string } | null; /** the invoice covers the whole level: its sessions */ levelSessions: number | null; /** … and its months at the full monthly price (S2801); null = one group holds the whole level */ covers: { months: number; monthly: number; price: number } | null }
/**
 * What this child is billed for this month of the group, or null = he has no package (the group's own price). A group that is only
 * for one package puts a new child on it by itself.
 */
export async function packageBill(studentId: string, groupId: string, userId: string | null = null, db: Db = prisma, look = false): Promise<PackageBill | null> {
  let s = await activeSub(studentId, groupId, db)
  const g = await loadGroup(groupId, db)
  if (!g?.level || !g.familyBilled) return null
  if (!s && g.familyPackageId && !look) s = await subscribe({ studentId, groupId, packageId: g.familyPackageId, userId }, db).catch((e) => { console.warn('[PACKAGE] not put on the group package', e); return null })
  if (!s) return null
  const p = await db.familyPackage.findUnique({ where: { id: s.packageId }, select: { name: true } })
  const billed = await levelBilled(s, db)
  const now = levelNow(s, g), b = cycleBill({ plan: s.plan, monthly: Number(s.monthly), level: now?.price ?? null, freeSeat: s.freeSeat, levelBilled: billed })
  return { amount: b.amount, subId: s.id, name: p?.name ?? '', note: b.note, levelSessions: s.plan === 'LEVEL' && !billed && !s.freeSeat ? sessionsPerCycle(g.level, g.cycleSessions) * (g.level.pricingType === 'MONTHLY' ? now?.months ?? 1 : 1) : null, covers: g.level.pricingType === 'MONTHLY' && now ? { months: now.months, monthly: Number(s.monthly), price: now.price } : null }
}
/** The invoice of the whole level is made: remember it, so the next months cost nothing. */
export async function levelInvoiced(b: PackageBill | null, invoiceId: string | null) {
  if (!b?.levelSessions || !invoiceId) return
  await prisma.packageSubscription.update({ where: { id: b.subId }, data: { levelInvoiceId: invoiceId, ...(b.covers && { levelPrice: b.covers.price, levelMonths: b.covers.months }) } })
  if (!b.covers) return
  const { months, monthly } = b.covers
  await prisma.levelInvoiceCover.upsert({ where: { invoiceId }, create: { invoiceId, months, monthly }, update: { months, monthly } })
}
/** The price of a month to show / estimate for one child (nothing is written). */
export async function monthPriceFor(studentId: string, groupId: string, groupPrice: number): Promise<number> {
  return (await packageBill(studentId, groupId, null, prisma, true))?.amount ?? groupPrice
}

/** S2742: the invoice of a whole level → sessions taken in every month of it, at the full monthly price. null = a normal invoice. */
export async function levelInvoiceUse(invoiceId: string, db: Db = prisma) {
  const s = await db.packageSubscription.findFirst({ where: { levelInvoiceId: invoiceId } })
  if (!s) return null
  const level = await db.level.findUnique({ where: { id: s.levelId }, select: LEVEL.select })
  const g = await db.classSection.findUnique({ where: { id: s.classSectionId }, select: { cycleSessions: true } })
  if (!level) return null
  const months = s.levelMonths ?? 1, per = level.pricingType === 'MONTHLY' ? sessionsPerCycle(level, g?.cycleSessions) : Math.max(1, Math.round(level.numberOfSessions / Math.max(1, months)))
  // only the months this invoice pays (a month paid before it is not taken off again)
  const from = (await db.feeInvoice.findUnique({ where: { id: invoiceId }, select: { cycleNumber: true } }))?.cycleNumber
  const taken = await db.enrollmentAttendanceRecord.count({ where: { status: { in: ['PRESENT', 'LATE'] }, createdAt: { gte: s.createdAt }, studentEnrollment: { studentId: s.studentId, classSection: { levelId: s.levelId, ...(from && { currentCycleNumber: { gte: from } }) } } } })
  return { fullPrice: Number(s.monthly) * months, sessions: per * months, taken }
}

/**
 * The next month / level: continuing children keep their package; a change asked for the next month happens here (when the group can
 * take it); a new level starts again at today's price; who does not continue ends.
 */
export async function carryPackages(fromId: string, toId: string, continuing: string[]) {
  const subs = await activeSubs(fromId)
  if (!subs.length) return
  await prisma.packageSubscription.updateMany({ where: { classSectionId: fromId, status: 'ACTIVE', studentId: { notIn: continuing } }, data: { status: 'ENDED', endedAt: new Date() } })
  const g = await loadGroup(toId)
  if (!g?.level) return
  const [stay, { mix }] = await Promise.all([prisma.packageSubscription.findMany({ where: { classSectionId: fromId, status: 'ACTIVE' } }), packageSettings()])
  // without mixing a change happens in the same group only when everybody goes to that package
  const wish = stay.map((s) => s.nextPackageId ?? s.packageId)
  for (const s of stay) {
    const newLevel = s.levelId !== g.levelId
    const mayMove = !!s.nextPackageId && (g.familyPackageId ? g.familyPackageId === s.nextPackageId : mix || wish.every((w) => w === s.nextPackageId)) && (newLevel || !(await levelBilled(s)))
    const target = mayMove ? s.nextPackageId! : s.packageId
    const p = mayMove || newLevel ? await prisma.familyPackage.findUnique({ where: { id: target } }) : null
    let fresh: object = {}
    if (p) try { fresh = snapshot(shape(p), g, s.plan as 'MONTH' | 'LEVEL') } catch { fresh = snapshot(shape(p), g, 'MONTH') }
    await prisma.packageSubscription.update({ where: { id: s.id }, data: { classSectionId: toId, ...fresh, ...(mayMove && { nextPackageId: null, freeSeat: false }) } })
  }
}

/** The child moved to another group: his package goes with him; a group of the package he asked for gives it to him now. */
export async function movePackage(studentId: string, fromId: string, toId: string, db: Db) {
  const s = await activeSub(studentId, fromId, db)
  if (!s) return
  const g = await loadGroup(toId, db)
  if (!g?.level) return
  const target = g.familyPackageId ?? s.packageId
  const p = target !== s.packageId || g.levelId !== s.levelId ? await db.familyPackage.findUnique({ where: { id: target } }) : null
  let fresh: object = {}
  if (p) try { fresh = snapshot(shape(p), g, s.plan as 'MONTH' | 'LEVEL') } catch { fresh = snapshot(shape(p), g, 'MONTH') }
  await db.packageSubscription.update({ where: { id: s.id }, data: { classSectionId: toId, ...fresh, ...(s.nextPackageId === target && { nextPackageId: null }) } })
}
/** The level is paid and he stays in it: moving group touches no money. */
export async function levelPaidMove(studentId: string, fromId: string, toLevelId: string | null, db: Db = prisma) {
  const s = await activeSub(studentId, fromId, db)
  return !!s && s.plan === 'LEVEL' && s.levelId === toLevelId && (await levelBilled(s, db))
}
/** What the new group would bill him for a month (the preview of a move). */
export async function moveMonthPrice(studentId: string, fromId: string, toId: string, groupPrice: number, db: Db = prisma): Promise<number> {
  const s = await activeSub(studentId, fromId, db), g = await loadGroup(toId, db)
  if (!g?.level) return groupPrice
  const target = g.familyPackageId ?? s?.packageId
  if (!target) return groupPrice
  if (s && s.packageId === target && s.levelId === g.levelId) return cycleBill({ plan: s.plan, monthly: Number(s.monthly), level: levelNow(s, g)?.price ?? null, freeSeat: s.freeSeat, levelBilled: await levelBilled(s, db) }).amount
  const p = await db.familyPackage.findUnique({ where: { id: target } })
  return p ? Number(p.monthly) : groupPrice
}
/** May this child sit in that group with the package he has? (a sentence, or null = yes) */
export async function movePackageProblem(studentId: string, fromId: string, toId: string, db: Db = prisma): Promise<string | null> {
  const s = await activeSub(studentId, fromId, db)
  const g = await loadGroup(toId, db)
  if (!s || !g) return null
  if (s.levelId !== g.levelId && (await levelBilled(s, db)) && s.plan === 'LEVEL') return 'He paid for this whole level: give back what is left of it first (Refunds), then move him to the other level · هو دافع المستوى كله: رجّع الباقي منه الأول (المرتجعات)، وبعدها انقله للمستوى التاني'
  const wanted = s.nextPackageId ?? s.packageId
  const others = (await subsInGroup(toId, db)).filter((x) => x.studentId !== studentId)
  if (g.familyPackageId ? ![wanted, s.packageId].includes(g.familyPackageId) : !(await packageSettings()).mix && others.length > 0 && !others.some((x) => x.packageId === s.packageId)) return 'That group is for another package. Change his package first (from the next month) · الجروب ده لباقة تانية. غيّر باقته الأول (من الشهر الجاي)'
  const cap = feature(cleanFeatures(s.features), 'MAX_GROUP')?.n
  if (cap && (await db.studentEnrollment.count({ where: { classSectionId: toId, status: IN } })) >= cap) return `His package promises ${cap} children at most and that group has more · باقته بتوعد بـ ${cap} بالكتير والجروب ده فيه أكتر`
  return null
}

// ── changing (S2740) + the free seat (S2741) ─────────────────────────────────

/** The student page: the package, what it promises, what is left of the makeup sessions, what may be changed. */
export async function studentPackages(studentId: string) {
  const subs = await prisma.packageSubscription.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 10 })
  const [rows, groups] = await Promise.all([
    prisma.familyPackage.findMany({ where: { id: { in: subs.flatMap((s) => [s.packageId, s.nextPackageId ?? '']) } } }),
    prisma.classSection.findMany({ where: { id: { in: subs.map((s) => s.classSectionId) } }, select: { id: true, className: true, sectionName: true } }),
  ])
  const by = new Map(rows.map((r) => [r.id, r])), label = new Map(groups.map((g) => [g.id, `${g.className} ${g.sectionName}`.trim()]))
  return Promise.all(subs.map(async (s) => {
    const p = by.get(s.packageId), features = cleanFeatures(s.features), next = s.nextPackageId ? by.get(s.nextPackageId) : null
    const g = s.status === 'ACTIVE' ? await loadGroup(s.classSectionId) : null
    const open = g ? offeredHere(await prisma.familyPackage.findMany({ where: { status: 'PUBLISHED' } }), scopeOf(g)).filter((x) => x.id !== s.packageId) : []
    return {
      id: s.id, status: s.status, groupId: s.classSectionId, group: label.get(s.classSectionId) ?? '', plan: s.plan, monthly: Number(s.monthly), level: num(s.levelPrice), freeSeat: s.freeSeat, startedAt: s.startedAt, endedAt: s.endedAt,
      name: p?.name ?? '', nameAr: p?.nameAr ?? null, color: p?.color ?? 'slate', next: next ? { name: next.name, nameAr: next.nameAr } : null, features: features.map(featureText),
      choices: open.map((x) => ({ id: x.id, name: x.name, nameAr: x.nameAr, monthly: Number(x.monthly), up: Number(x.monthly) > Number(s.monthly) })),
    }
  }))
}

/** NEXT = from the next month. NOW = only up, only where the group allows it; the family pays the difference for the sessions left. */
export async function changePackage(subId: string, packageId: string | null, when: 'NOW' | 'NEXT', userId: string) {
  const s = await prisma.packageSubscription.findUnique({ where: { id: subId } })
  const g = s && (await loadGroup(s.classSectionId))
  if (!s || s.status !== 'ACTIVE' || !g?.level) throw new PackageError('NOT_FOUND', 'No package to change · مفيش باقة تتغير', 404)
  if (packageId === null || packageId === s.packageId) { await prisma.packageSubscription.update({ where: { id: s.id }, data: { nextPackageId: null } }); return { invoiceId: null, amount: 0 } }
  const row = offeredHere(await prisma.familyPackage.findMany({ where: { status: 'PUBLISHED' } }), scopeOf(g)).find((x) => x.id === packageId)
  if (!row) throw new PackageError('NOT_HERE', 'This package is not offered here · الباقة دي مش متاحة هنا', 409)
  if (when === 'NEXT') { await prisma.packageSubscription.update({ where: { id: s.id }, data: { nextPackageId: packageId } }); return { invoiceId: null, amount: 0 } }

  const p = shape(row)
  // the free seat was earned on THIS package: a dearer one today would be given away without the owner's word
  if (s.freeSeat) throw new PackageError('FREE_SEAT', 'He sits on a free seat: change from the next month, or take the free seat back first · هو على مقعد مجاني: غيّرها من الشهر الجاي، أو ارجع في المقعد المجاني الأول', 409)
  if (p.monthly <= Number(s.monthly)) throw new PackageError('DOWN_LATER', 'A cheaper package starts from the next month · الباقة الأرخص بتبدأ من الشهر الجاي', 409)
  const others = (await subsInGroup(g.id)).filter((x) => x.studentId !== s.studentId && x.packageId !== p.id)
  if (g.familyPackageId && g.familyPackageId !== p.id || (!(await packageSettings()).mix && others.length)) throw new PackageError('NEEDS_MOVE', 'This group is for one package: move him to a group of the new one, or change from the next month · الجروب ده لباقة واحدة: انقله لجروب الباقة الجديدة، أو غيّرها من الشهر الجاي', 409)
  const cap = feature(p.features, 'MAX_GROUP')?.n
  if (cap && (await prisma.studentEnrollment.count({ where: { classSectionId: g.id, status: IN } })) > cap) throw new PackageError('PACKAGE_FULL', `The new package promises ${cap} children at most and the group has more · الباقة الجديدة بتوعد بـ ${cap} بالكتير والجروب فيه أكتر`, 409)

  const { heldSessions } = await import('@/lib/groups/generate-invoices')
  const per = sessionsPerCycle(g.level, g.cycleSessions), done = await heldSessions(g.id)
  const paidLevel = s.plan === 'LEVEL' && (await levelBilled(s))
  const months = s.levelMonths ?? 1, total = paidLevel ? per * months : per
  const passed = paidLevel ? (months - monthsLeft(g)) * per + done : done
  const newLevel = paidLevel ? Math.round(p.monthly * months * (1 - (p.levelPct ?? 0) / 100) * 100) / 100 : null
  const amount = upgradeDue({ from: paidLevel ? Number(s.levelPrice) : Number(s.monthly), to: paidLevel ? newLevel! : p.monthly, left: Math.max(0, total - passed), total })
  // the package first (guarded: a double press changes once), then the difference
  const moved = await prisma.packageSubscription.updateMany({ where: { id: s.id, packageId: s.packageId, status: 'ACTIVE' }, data: { packageId: p.id, monthly: p.monthly, ...(newLevel !== null && { levelPrice: newLevel }), features: json(p.features), nextPackageId: null } })
  if (!moved.count) throw new PackageError('CHANGED', 'It was just changed: refresh the page · اتغيرت حالاً: حدّث الصفحة', 409)
  const invoiceId = amount > 0 ? await differenceInvoice(s.studentId, g, amount, `${p.name} — ${g.level.name}`, userId) : null
  return { invoiceId, amount }
}

async function differenceInvoice(studentId: string, g: Group, amount: number, label: string, userId: string) {
  const { createWithInvoiceNumber } = await import('@/lib/fees/challan-number')
  const { invoiceDueDate, paymentAccountsSnapshot } = await import('@/lib/fees/payment-settings')
  const [dueDate, bankAccounts, year] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot(), (await import('@/lib/academic/engine')).getActiveAcademicYear()])
  const text = `Package upgrade · ترقية الباقة: ${label}`.slice(0, 190)
  // no group on it: the month's own invoice stays the one that says «paid / not paid» in the group
  const inv = await prisma.$transaction((tx) => createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
    data: { challanNumber, studentId, month: text, academicYear: year?.name ?? cairoToday().slice(0, 4), dueDate, subtotal: amount, discount: 0, totalAmount: amount, status: 'ISSUED', bankAccounts, issuedBy: userId, levelId: g.levelId, items: { create: [{ description: text, amount }] } },
  }), tx))
  const { notifyFamilies } = await import('@/lib/notifications/events')
  await notifyFamilies([studentId], 'INVOICE_NEW', () => ({ title: 'Package upgrade', titleAr: 'ترقية الباقة', message: `Invoice ${inv.challanNumber}: the difference for the sessions left — ${amount} EGP.`, messageAr: `فاتورة ${inv.challanNumber}: فرق الباقة عن الحصص الباقية — ${amount} ج.م.`, relatedId: inv.id }))
  await (await import('@/lib/wallet/engine')).autoPay(studentId, { userId, preferInvoiceId: inv.id })
  return inv.id
}

/** S2741: gives the free seat a package earned (N paying children) to one child, from his next invoice; or takes it back. */
export async function setFreeSeat(subId: string, on: boolean) {
  const s = await prisma.packageSubscription.findUnique({ where: { id: subId } })
  if (!s || s.status !== 'ACTIVE') throw new PackageError('NOT_FOUND', 'No package · مفيش باقة', 404)
  if (on && !s.freeSeat) {
    const [p, all] = await Promise.all([prisma.familyPackage.findUnique({ where: { id: s.packageId }, select: { freeEvery: true } }), prisma.packageSubscription.findMany({ where: { packageId: s.packageId, status: 'ACTIVE' }, select: { freeSeat: true } })])
    const given = all.filter((x) => x.freeSeat).length
    if (!freeSeats(p?.freeEvery ?? null, all.length - given, given)) throw new PackageError('NO_FREE_SEAT', 'No free seat left on this package · مفيش مقعد مجاني فاضي في الباقة دي', 409)
  }
  await prisma.packageSubscription.update({ where: { id: s.id }, data: { freeSeat: on } })
}

// ── what the package makes people do (S2738, S2745) ──────────────────────────

const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
/** Daily: the tasks of this month for every child on a package; a package of a child who left ends. */
export async function packagesDailyJob() {
  const subs = await prisma.packageSubscription.findMany({ where: { status: 'ACTIVE' } })
  if (!subs.length) return { made: 0, ended: 0 }
  const ids = [...new Set(subs.map((s) => s.classSectionId))]
  const [groups, enr] = await Promise.all([
    prisma.classSection.findMany({ where: { id: { in: ids } }, select: { id: true, levelId: true, startDate: true, status: true, currentCycleNumber: true, level: LEVEL } }),
    prisma.studentEnrollment.findMany({ where: { classSectionId: { in: ids }, studentId: { in: subs.map((s) => s.studentId) } }, select: { classSectionId: true, studentId: true, status: true } }),
  ])
  const today = cairoToday(), rows: Prisma.PackageTaskCreateManyInput[] = [], gone: string[] = []
  for (const s of subs) {
    const g = groups.find((x) => x.id === s.classSectionId), e = enr.filter((x) => x.classSectionId === s.classSectionId && x.studentId === s.studentId)
    if (!g || !e.some((x) => x.status === 'ACTIVE' || (x.status as string) === 'AWAITING_PAYMENT')) { if (Date.now() - s.updatedAt.getTime() > 3 * 86_400_000) gone.push(s.id); continue }
    if (!g.startDate || g.status !== 'ACTIVE' || !g.level || !e.some((x) => x.status === 'ACTIVE')) continue
    for (const d of dutiesFor(cleanFeatures(s.features), { groupId: g.id, levelId: g.levelId, lastMonth: (g.currentCycleNumber || 1) >= cyclesInLevel(g.level) })) {
      rows.push({ subscriptionId: s.id, studentId: s.studentId, classSectionId: g.id, featureKey: d.featureKey, period: d.period, role: d.role, label: d.en, labelAr: d.ar, dueDate: addDays(today, d.dueInDays) })
    }
  }
  const made = rows.length ? (await prisma.packageTask.createMany({ data: rows, skipDuplicates: true })).count : 0
  if (gone.length) await prisma.packageSubscription.updateMany({ where: { id: { in: gone }, status: 'ACTIVE' }, data: { status: 'ENDED', endedAt: new Date() } })
  return { made, ended: gone.length }
}

/** An instructor: his own groups. The front desk / managers: their places (each role sees its own tasks, managers all). */
async function taskWhere(user: Who, places?: Places): Promise<Prisma.PackageTaskWhereInput> {
  if (user.role === 'TEACHER') {
    const { getTeacherByUserId, getTeacherClassSectionIds } = await import('@/lib/academic/teacher-scope')
    const t = await getTeacherByUserId(user.id)
    return { role: 'TEACHER', classSectionId: { in: t ? await getTeacherClassSectionIds(t.id) : [] } }
  }
  const pl = places ?? (await loadPlaces(user))
  const mine: Prisma.PackageTaskWhereInput = user.role === 'SECRETARY' ? { role: 'SECRETARY' } : {}
  if (pl.all) return mine
  return { ...mine, classSectionId: { in: (await prisma.classSection.findMany({ where: groupWhere(pl), select: { id: true } })).map((g) => g.id) } }
}
export async function packageTasks(user: Who, open: boolean) {
  const rows = await prisma.packageTask.findMany({ where: { ...(await taskWhere(user)), doneAt: open ? null : { not: null } }, orderBy: open ? { dueDate: 'asc' } : { doneAt: 'desc' }, take: 300 })
  const [st, gr] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId) } }, select: { id: true, className: true, sectionName: true } }),
  ])
  const today = cairoToday()
  return rows.map((r) => {
    const s = st.find((x) => x.id === r.studentId), g = gr.find((x) => x.id === r.classSectionId)
    return { id: r.id, studentId: r.studentId, student: s ? `${s.firstName} ${s.lastName}`.trim() : '', groupId: r.classSectionId, group: g ? `${g.className} ${g.sectionName}`.trim() : '', label: r.label, labelAr: r.labelAr, role: r.role, dueDate: r.dueDate, late: !r.doneAt && r.dueDate < today, doneAt: r.doneAt }
  })
}
/** Tasks due within a week (the number in «your work today»). */
export async function packageTasksDue(user: Who, places?: Places) {
  return prisma.packageTask.count({ where: { ...(await taskWhere(user, places)), doneAt: null, dueDate: { lte: addDays(cairoToday(), 7) } } })
}
export async function markPackageTask(user: Who, id: string, done: boolean) {
  const r = await prisma.packageTask.updateMany({ where: { AND: [{ id }, await taskWhere(user)] }, data: done ? { doneAt: new Date(), doneById: user.id } : { doneAt: null, doneById: null } })
  if (!r.count) throw new PackageError('NOT_FOUND', 'Task not found · المهمة مش موجودة', 404)
}
/** Children who asked for another package that their group cannot give: they need to move. */
export async function packageMovesWaiting(places: Places) {
  if ((await packageSettings()).mix) return 0
  const subs = await prisma.packageSubscription.findMany({ where: { status: 'ACTIVE', nextPackageId: { not: null } }, select: { classSectionId: true } })
  if (!subs.length) return 0
  const ok = new Set((await prisma.classSection.findMany({ where: { AND: [groupWhere(places), { id: { in: subs.map((s) => s.classSectionId) } }] }, select: { id: true } })).map((g) => g.id))
  return subs.filter((s) => ok.has(s.classSectionId)).length
}

// ── report (S2744): which package brings more after its cost ─────────────────

export async function packageReport(user: Who, from: string, to: string) {
  const pl = await loadPlaces(user), money = checkPermission(user.role as never, 'family_packages' as never, 'approve')
  const groups = pl.all ? null : (await prisma.classSection.findMany({ where: groupWhere(pl), select: { id: true } })).map((g) => g.id)
  const [rows, subs] = await Promise.all([prisma.familyPackage.findMany({ orderBy: { sortOrder: 'asc' } }), prisma.packageSubscription.findMany({ where: groups ? { classSectionId: { in: groups } } : {} })])
  const start = new Date(`${from}T00:00:00Z`), end = new Date(`${addDays(to, 1)}T00:00:00Z`)
  const tasks = await prisma.packageTask.findMany({ where: { subscriptionId: { in: subs.map((s) => s.id) }, createdAt: { gte: start, lt: end } }, select: { subscriptionId: true, doneAt: true } })
  const invoices = await prisma.feeInvoice.findMany({ where: { studentId: { in: subs.map((s) => s.studentId) }, status: { not: 'CANCELLED' }, createdAt: { gte: start, lt: end }, classSectionId: { not: null } }, select: { studentId: true, levelId: true, paidAmount: true, refundedAmount: true } })
  return rows.filter((p) => p.status !== 'DRAFT').map(shape).map((p) => {
    const mine = subs.filter((s) => s.packageId === p.id), live = mine.filter((s) => s.status === 'ACTIVE'), ids = new Set(mine.map((s) => s.id))
    const paid = invoices.filter((i) => mine.some((s) => s.studentId === i.studentId && s.levelId === i.levelId)).reduce((n, i) => n + Number(i.paidAmount) - Number(i.refundedAmount), 0)
    const cost = p.features.reduce((n, f) => n + (f.cost ?? 0), 0) * live.length, t = tasks.filter((x) => ids.has(x.subscriptionId))
    return { id: p.id, name: p.name, nameAr: p.nameAr, color: p.color, active: live.length, joined: mine.filter((s) => s.startedAt >= start && s.startedAt < end).length, left: mine.filter((s) => s.endedAt && s.endedAt >= start && s.endedAt < end).length, free: live.filter((s) => s.freeSeat).length, tasks: t.length, tasksDone: t.filter((x) => x.doneAt).length, ...(money ? { paid, cost, after: paid - cost } : {}) }
  })
}

/** A group's own package (S2739): only while nobody in it is on another one. */
export async function setGroupPackage(groupId: string, packageId: string | null) {
  if (packageId) {
    const g = await loadGroup(groupId)
    const p = g && offeredHere(await prisma.familyPackage.findMany({ where: { status: 'PUBLISHED' } }), scopeOf(g)).find((x) => x.id === packageId)
    if (!p) throw new PackageError('NOT_HERE', 'This package is not offered here · الباقة دي مش متاحة هنا', 409)
    if ((await subsInGroup(groupId)).some((s) => s.packageId !== packageId)) throw new PackageError('OTHERS', 'Children of another package are in this group · فيه أطفال على باقة تانية في الجروب ده', 409)
  }
  await prisma.classSection.update({ where: { id: groupId }, data: { familyPackageId: packageId } })
}

/** The choices of the «for whom» list (only what the person may see). */
export async function scopeChoices(user: Who) {
  const pl = await loadPlaces(user)
  const [partners, campuses, courses, levels] = await Promise.all([
    prisma.partner.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }), prisma.campus.findMany({ where: { isActive: true, ...campusWhere(pl, 'id') }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.academicSubject.findMany({ where: { trackId: { not: null } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }), prisma.level.findMany({ select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: { name: 'asc' } }),
  ])
  return { PARTNER: partners, CAMPUS: campuses, COURSE: courses, LEVEL: levels.map((l) => ({ id: l.id, name: `${l.subject.name} — ${l.name}` })) }
}

/** S2744 (partner portal): the packages families see in this partner's places, with the monthly price. Never a cost. */
export async function partnerPackages(partnerId: string, placeIds: string[] | null) {
  const [all, groups] = await Promise.all([
    prisma.familyPackage.findMany({ where: { status: 'PUBLISHED' } }),
    prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, campus: { partnerId, ...(placeIds?.length && { id: { in: placeIds } }) } }, select: { campusId: true, levelId: true, level: { select: { subjectId: true } } }, take: 200 }),
  ])
  const on = new Map<string, (typeof all)[number]>()
  // a partner whose groups are not open yet still sees what is written for partners
  const places = groups.length ? groups.map((g) => ({ partnerId, campusId: g.campusId, subjectId: g.level?.subjectId ?? null, levelId: g.levelId })) : [{ partnerId, campusId: placeIds?.[0] ?? '', subjectId: null, levelId: null }]
  for (const w of places) for (const p of offeredHere(all, w)) on.set(p.id, p)
  return [...on.values()].sort((a, b) => a.sortOrder - b.sortOrder).map(shape).map((p) => ({ ...forFamily(p), base: p.monthly, monthly: p.monthly as number | null, months: 1, level: null as number | null, levelPct: p.levelPct, full: false }))
}

/** What the instructor should know beside the name: the package, the kit goes home, first choice for the team. */
export async function packageMarks(groupId: string) {
  const subs = await prisma.packageSubscription.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { studentId: true, packageId: true, features: true } })
  if (!subs.length) return new Map<string, { name: string; nameAr: string | null; kitHome: boolean; team: boolean }>()
  const by = new Map((await prisma.familyPackage.findMany({ where: { id: { in: subs.map((s) => s.packageId) } }, select: { id: true, name: true, nameAr: true } })).map((p) => [p.id, p]))
  return new Map(subs.map((s) => { const f = cleanFeatures(s.features), p = by.get(s.packageId); return [s.studentId, { name: p?.name ?? '', nameAr: p?.nameAr ?? null, kitHome: !!feature(f, 'KIT_HOME')?.on, team: !!feature(f, 'TEAM_FIRST') }] }))
}
