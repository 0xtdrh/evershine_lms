/**
 * Partners «packages» batch (S580): catalog pieces, ready templates, a package for a partner body, the offer link the
 * body answers (/pk/<token>, 1–3 packages side by side), and what the system does by itself when it accepts.
 * Maths = lib/packages/rules.ts (recomputed here on every save: the browser's numbers are never trusted).
 * Callers check the permission; cost / floor / profit leave this file only through `staffView` (never the public one).
 */
import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { takeNumber } from '@/lib/ids/counter'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers } from '@/lib/notifications/events'
import { cleanCoops, coopOfShape, isShape, shapeIsIntensive, type Shape } from '@/lib/partner-portal/rules'
import {
  buildSchedule, cleanDiscountRules, cleanLine, cleanStages, computePackage, isItemKind, isUnit, money, packageEditable, packageSendable, renewLines, SEED_ITEMS, TEMPLATES,
  type DiscountRules, type Instalment, type PackageChoices, type PackageLine,
} from './rules'

type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'FORBIDDEN'; message: string }
export type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const num = (v: unknown) => Number(v ?? 0)
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime())
const day = (v: string) => new Date(`${v}T00:00:00.000Z`)
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

const RULES_KEY = 'packages.rules'
const SEEDED_KEY = 'packages.seeded'

// ── rules (settings) ─────────────────────────────────────────────────────────
export async function getRules(): Promise<DiscountRules> {
  return cleanDiscountRules(await getSetting<unknown>(RULES_KEY, null))
}
export async function saveRules(userId: string, raw: unknown): Promise<DiscountRules> {
  const next = cleanDiscountRules(raw)
  await setSetting(RULES_KEY, next, userId)
  return next
}

// ── catalog ──────────────────────────────────────────────────────────────────
/** The ready pieces and templates, made once (prices start at 0: the owner fills them). */
export async function seedCatalog() {
  if (await getSetting<boolean>(SEEDED_KEY, false)) return
  for (const s of SEED_ITEMS) {
    if (await prisma.catalogItem.findUnique({ where: { key: s.key }, select: { id: true } })) continue
    await prisma.catalogItem.create({ data: { key: s.key, kind: s.kind, name: s.name, nameAr: s.nameAr, unit: s.unit, sessions: s.sessions, shape: s.shape, stages: s.stages } })
  }
  const items = await prisma.catalogItem.findMany({ where: { key: { not: null } }, select: { id: true, key: true } })
  const idOf = new Map(items.map((i) => [i.key as string, i.id]))
  for (const t of TEMPLATES) {
    if (await prisma.packageTemplate.findUnique({ where: { key: t.key }, select: { id: true } })) continue
    await prisma.packageTemplate.create({
      data: { key: t.key, name: t.en, nameAr: t.ar, hintAr: t.hintAr, forCategory: t.forCategory, lines: t.lines.filter((l) => idOf.has(l.key)).map((l) => ({ itemId: idOf.get(l.key), qty: l.qty ?? 1, periods: l.periods ?? 1 })) },
    })
  }
  await setSetting(SEEDED_KEY, true, null)
}

const itemOut = (i: { id: string; key: string | null; kind: string; name: string; nameAr: string | null; unit: string; price: unknown; minPrice: unknown; cost: unknown; stages: unknown; sessions: number | null; shape: string | null; levelId: string | null; note: string | null; isActive: boolean }) => ({
  id: i.id, key: i.key, kind: i.kind, name: i.name, nameAr: i.nameAr, unit: i.unit, price: num(i.price), minPrice: num(i.minPrice), cost: num(i.cost),
  stages: cleanStages(i.stages), sessions: i.sessions, shape: i.shape, levelId: i.levelId, note: i.note, isActive: i.isActive,
})
export async function listCatalog(includeOff = false) {
  await seedCatalog()
  const rows = await prisma.catalogItem.findMany({ where: includeOff ? {} : { isActive: true }, orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }] })
  return rows.map(itemOut)
}

export interface ItemInput { kind?: unknown; name?: unknown; nameAr?: unknown; unit?: unknown; price?: unknown; minPrice?: unknown; cost?: unknown; stages?: unknown; sessions?: unknown; shape?: unknown; levelId?: unknown; note?: unknown; isActive?: unknown }
const amount = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? money(n) : null }
export async function saveItem(id: string | null, input: ItemInput): Promise<Outcome<{ id: string }>> {
  const name = clip(input.name, 120)
  if (name.length < 2) return bad('Write the name · اكتب الاسم')
  if (!isItemKind(input.kind)) return bad('Choose the kind · اختار النوع')
  if (!isUnit(input.unit)) return bad('Choose how it is priced · اختار بتتسعّر بإيه')
  const price = amount(input.price ?? 0), minPrice = amount(input.minPrice ?? 0), cost = amount(input.cost ?? 0)
  if (price == null || minPrice == null || cost == null) return bad('Check the amounts · راجع المبالغ')
  if (minPrice > price) return bad('The lowest price is above the price · أقل سعر أعلى من السعر')
  const sessions = input.sessions == null || input.sessions === '' ? null : Math.round(Number(input.sessions))
  if (sessions != null && !(sessions >= 0 && sessions <= 1000)) return bad('Check the number of sessions · راجع عدد الحصص')
  const shape = input.kind === 'ADDON' ? null : isShape(input.shape) ? input.shape : null
  let levelId: string | null = null
  if (typeof input.levelId === 'string' && input.levelId) {
    if (!(await prisma.level.findUnique({ where: { id: input.levelId }, select: { id: true } }))) return bad('Level not found · المستوى مش موجود', 'NOT_FOUND')
    levelId = input.levelId
  }
  const data = { kind: input.kind, name, nameAr: clip(input.nameAr, 120) || null, unit: input.unit, price, minPrice, cost, stages: cleanStages(input.stages), sessions, shape, levelId, note: clip(input.note, 300) || null, isActive: input.isActive !== false }
  if (id) {
    if (!(await prisma.catalogItem.findUnique({ where: { id }, select: { id: true } }))) return bad('Piece not found · القطعة مش موجودة', 'NOT_FOUND')
    await prisma.catalogItem.update({ where: { id }, data })
    return { ok: true, value: { id } }
  }
  const made = await prisma.catalogItem.create({ data, select: { id: true } })
  return { ok: true, value: made }
}

// ── templates ────────────────────────────────────────────────────────────────
export async function listTemplates() {
  await seedCatalog()
  const rows = await prisma.packageTemplate.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } })
  return rows.map((t) => ({ id: t.id, key: t.key, name: t.name, nameAr: t.nameAr, hintAr: t.hintAr, forCategory: t.forCategory, lines: (Array.isArray(t.lines) ? t.lines : []) as { itemId: string; qty: number; periods: number }[] }))
}
export async function saveTemplate(id: string | null, input: { name?: unknown; nameAr?: unknown; hintAr?: unknown; forCategory?: unknown; lines?: unknown; isActive?: unknown }): Promise<Outcome<{ id: string }>> {
  const name = clip(input.name, 120)
  if (name.length < 2) return bad('Write the name · اكتب الاسم')
  const raw = (Array.isArray(input.lines) ? input.lines : []).slice(0, 30) as { itemId?: unknown; qty?: unknown; periods?: unknown }[]
  const ids = raw.map((l) => String(l?.itemId ?? '')).filter(Boolean)
  const known = new Set((await prisma.catalogItem.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((i) => i.id))
  const lines = raw.filter((l) => known.has(String(l.itemId))).map((l) => ({ itemId: String(l.itemId), qty: Math.max(1, Math.min(100_000, Math.round(Number(l.qty) || 1))), periods: Math.max(1, Math.min(60, Math.round(Number(l.periods) || 1))) }))
  if (!lines.length) return bad('Add at least one piece · ضيف قطعة واحدة على الأقل')
  const data = { name, nameAr: clip(input.nameAr, 120) || null, hintAr: clip(input.hintAr, 200) || null, forCategory: clip(input.forCategory, 14) || 'ANY', lines, isActive: input.isActive !== false }
  if (id) {
    if (!(await prisma.packageTemplate.findUnique({ where: { id }, select: { id: true } }))) return bad('Template not found · القالب مش موجود', 'NOT_FOUND')
    await prisma.packageTemplate.update({ where: { id }, data })
    return { ok: true, value: { id } }
  }
  return { ok: true, value: await prisma.packageTemplate.create({ data, select: { id: true } }) }
}

/** Lines for the builder from catalog pieces (the catalog's prices of this moment). */
export async function linesFor(picks: { itemId: string; qty?: number; periods?: number }[]): Promise<PackageLine[]> {
  const items = await prisma.catalogItem.findMany({ where: { id: { in: picks.map((p) => p.itemId) }, isActive: true } })
  const out: PackageLine[] = []
  for (const p of picks) {
    const i = items.find((x) => x.id === p.itemId)
    if (!i) continue
    const l = cleanLine({ itemId: i.id, name: i.name, nameAr: i.nameAr, kind: i.kind, unit: i.unit, qty: p.qty ?? 1, periods: p.periods ?? 1, unitPrice: num(i.price), minPrice: num(i.minPrice), unitCost: num(i.cost), sessions: i.sessions, shape: i.shape })
    if (l) out.push(l)
  }
  return out
}

// ── packages ─────────────────────────────────────────────────────────────────
export interface PackageInput { title?: unknown; lines?: unknown; choices?: unknown; schedule?: unknown; startDate?: unknown; endDate?: unknown; note?: unknown; templateKey?: unknown }

/**
 * Lines as the staff edited them, with the floor and the cost taken AGAIN from the catalog for catalog pieces
 * (so nobody lowers a floor from the browser); a line typed by hand has no floor and the cost the staff wrote.
 */
async function trustedLines(raw: unknown): Promise<PackageLine[]> {
  const lines = (Array.isArray(raw) ? raw : []).slice(0, 40).map(cleanLine).filter((l): l is PackageLine => !!l)
  const ids = lines.map((l) => l.itemId).filter((x): x is string => !!x)
  const items = ids.length ? await prisma.catalogItem.findMany({ where: { id: { in: ids } }, select: { id: true, minPrice: true, cost: true, kind: true, unit: true, sessions: true, shape: true } }) : []
  return lines.map((l) => {
    const i = l.itemId ? items.find((x) => x.id === l.itemId) : null
    if (!i) return { ...l, itemId: null, minPrice: 0 }
    return { ...l, kind: i.kind as PackageLine['kind'], unit: i.unit as PackageLine['unit'], periods: l.periods, minPrice: num(i.minPrice), unitCost: num(i.cost), sessions: i.sessions, shape: i.shape }
  })
}
const cleanChoices = (raw: unknown): PackageChoices => {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const extra = Number(o.extra)
  return { fullYear: o.fullYear === true, early: o.early === true, extra: Number.isFinite(extra) && extra > 0 ? money(Math.min(extra, 10_000_000)) : 0 }
}

export async function savePackage(userId: string, partnerId: string, id: string | null, input: PackageInput): Promise<Outcome<{ id: string; number: string; status: string }>> {
  const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true } })
  if (!partner) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const title = clip(input.title, 200)
  if (title.length < 2) return bad('Write the package name · اكتب اسم الباقة')
  const lines = await trustedLines(input.lines)
  if (!lines.length) return bad('Add at least one piece · ضيف قطعة واحدة على الأقل')
  const choices = cleanChoices(input.choices)
  const m = computePackage(lines, await getRules(), choices)
  const start = isDay(input.startDate) ? input.startDate : null
  const end = isDay(input.endDate) ? input.endDate : null
  if (start && end && end < start) return bad('The end is before the start · النهاية قبل البداية')
  let schedule: Instalment[] | null = null
  const parts = Array.isArray(input.schedule) ? (input.schedule as { pct: unknown; dueDate: unknown }[]) : []
  if (parts.length) {
    const s = buildSchedule(m.total, parts)
    if (!s.ok) {
      const why = (s as { why: string }).why
      return bad(why === 'NOT_100' ? 'The instalments must add up to 100% · الدفعات لازم تبقى 100%' : why === 'ORDER' ? 'The instalment dates go back · تواريخ الدفعات راجعة لورا' : 'Check the instalment dates · راجع تواريخ الدفعات')
    }
    schedule = s.rows
  }
  const data = {
    title, lines: lines as object[], choices: choices as object, discounts: m.discounts as object[], subtotal: m.subtotal, discount: m.discount, total: m.total, floor: m.floor, cost: m.cost,
    startDate: start ? day(start) : null, endDate: end ? day(end) : null, note: clip(input.note, 2000) || null,
  }
  if (id) {
    const old = await prisma.partnerPackage.findFirst({ where: { id, partnerId }, select: { id: true, number: true, status: true, floorOkById: true, total: true } })
    if (!old) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
    if (!packageEditable(old.status)) return bad('This package is locked. Make a new version · الباقة دي مقفولة. اعمل إصدار جديد', 'CONFLICT')
    // a manager's «OK below the floor» holds only for the total he saw
    const keepOk = !!old.floorOkById && num(old.total) === m.total
    const status = m.belowFloor && !keepOk ? 'NEEDS_OK' : 'DRAFT'
    await prisma.partnerPackage.update({ where: { id }, data: { ...data, schedule: schedule ? (schedule as object[]) : [], status, ...(keepOk ? {} : { floorOkById: null, floorOkAt: null }) } })
    return { ok: true, value: { id, number: old.number, status } }
  }
  const number = await takeNumber(prisma, { prefix: `TN-PKG-${cairoToday().slice(0, 4)}-`, pad: 5, table: 'PartnerPackage', column: 'number' })
  const status = m.belowFloor ? 'NEEDS_OK' : 'DRAFT'
  const made = await prisma.partnerPackage.create({ data: { ...data, schedule: schedule ? (schedule as object[]) : [], number, partnerId, status, createdById: userId, templateKey: clip(input.templateKey, 30) || null }, select: { id: true } })
  if (m.belowFloor) await tellManagers(partnerId, `${number}: below the lowest price — needs your OK`, `${number}: تحت أقل سعر — محتاجة موافقتك`, made.id)
  return { ok: true, value: { id: made.id, number, status } }
}

async function tellManagers(partnerId: string, title: string, titleAr: string, relatedId: string, onlySuper = true) {
  try {
    const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, accountManagerId: true } })
    let to = (await prisma.user.findMany({ where: { role: onlySuper ? 'SUPER_ADMIN' : { in: ['SUPER_ADMIN', 'ADMIN'] }, isActive: true }, select: { id: true } })).map((u) => u.id)
    if (!onlySuper && p?.accountManagerId) to = [p.accountManagerId]
    await notifyUsers(to, 'PARTNER_PACKAGE', { title, message: p?.name ?? '', titleAr, messageAr: p?.name ?? '', relatedId })
  } catch (err) { console.error('[packages] notify failed', err) }
}

/** A manager (Super Admin) allows a total below the catalog floor. */
export async function approveFloor(userId: string, id: string): Promise<Outcome> {
  const p = await prisma.partnerPackage.findUnique({ where: { id }, select: { id: true, status: true } })
  if (!p) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
  if (p.status !== 'NEEDS_OK') return bad('This package is not waiting for an OK · الباقة دي مش مستنية موافقة', 'CONFLICT')
  await prisma.partnerPackage.update({ where: { id }, data: { status: 'DRAFT', floorOkById: userId, floorOkAt: new Date() } })
  return { ok: true, value: null }
}

type Row = Awaited<ReturnType<typeof prisma.partnerPackage.findFirst>>
/** OUR view: with the floor, the cost, the profit and the instructors' sessions. */
function staffView(p: NonNullable<Row>, rules: DiscountRules) {
  const lines = ((Array.isArray(p.lines) ? p.lines : []) as unknown[]).map(cleanLine).filter((l): l is PackageLine => !!l)
  const choices = cleanChoices(p.choices)
  const m = computePackage(lines, rules, choices)
  const locked = !packageEditable(p.status)
  const total = locked ? num(p.total) : m.total
  const cost = locked ? num(p.cost) : m.cost
  return {
    id: p.id, number: p.number, partnerId: p.partnerId, title: p.title, version: p.version, previousId: p.previousId, status: p.status, lines, choices,
    // a locked package shows the numbers it was accepted with (rules may have changed since)
    subtotal: locked ? num(p.subtotal) : m.subtotal, discounts: locked ? ((p.discounts ?? []) as unknown[]) : m.discounts, discount: locked ? num(p.discount) : m.discount, total,
    floor: locked ? num(p.floor) : m.floor, belowFloor: (locked ? num(p.total) < num(p.floor) : m.belowFloor), floorOk: !!p.floorOkById,
    cost, profit: money(total - cost), marginPct: total > 0 ? Math.round(((total - cost) / total) * 1000) / 10 : null, sessions: m.sessions,
    schedule: ((p.schedule ?? []) as unknown as Instalment[]), startDate: dayOf(p.startDate), endDate: dayOf(p.endDate), note: p.note, acceptedAt: p.acceptedAt, templateKey: p.templateKey, createdAt: p.createdAt,
  }
}
/** What the BODY sees: never the floor, the cost, the profit, or our notes. */
function publicView(p: NonNullable<Row>) {
  const lines = ((Array.isArray(p.lines) ? p.lines : []) as unknown[]).map(cleanLine).filter((l): l is PackageLine => !!l)
  return {
    id: p.id, number: p.number, title: p.title,
    lines: lines.map((l) => ({ name: l.name, nameAr: l.nameAr, kind: l.kind, unit: l.unit, qty: l.qty, periods: l.periods, unitPrice: l.unitPrice, total: money(l.qty * l.periods * l.unitPrice) })),
    subtotal: num(p.subtotal), discounts: ((p.discounts ?? []) as { en: string; ar: string; pct: number | null; amount: number }[]).map((d) => ({ en: d.en, ar: d.ar, pct: d.pct, amount: d.amount })),
    discount: num(p.discount), total: num(p.total), schedule: ((p.schedule ?? []) as unknown as Instalment[]), startDate: dayOf(p.startDate), endDate: dayOf(p.endDate),
  }
}

export async function listPackages(partnerId: string) {
  const [rows, rules, offers] = await Promise.all([
    prisma.partnerPackage.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' } }),
    getRules(),
    prisma.packageOffer.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ])
  return {
    packages: rows.map((r) => staffView(r, rules)),
    offers: offers.map((o) => ({ id: o.id, packageIds: (o.packageIds ?? []) as string[], status: offerState(o), validUntil: dayOf(o.validUntil), viewedAt: o.viewedAt, viewCount: o.viewCount, decidedAt: o.decidedAt, decidedName: o.decidedName, decidedNote: o.decidedNote, chosenId: o.chosenId, createdAt: o.createdAt })),
    capacity: await capacityHint(),
  }
}
export async function getPackage(id: string) {
  const p = await prisma.partnerPackage.findUnique({ where: { id } })
  return p ? staffView(p, await getRules()) : null
}

/** «Do we have free instructors?» — a hint, not a promise: active instructors and the sessions they give a week now. */
export async function capacityHint() {
  const [teachers, groups] = await Promise.all([
    prisma.teacher.count({ where: { user: { isActive: true } } }),
    prisma.classSection.findMany({ where: { status: 'ACTIVE', kind: { not: 'RECORDED' } }, select: { scheduleSlots: true } }),
  ])
  const weekly = groups.reduce((s, g) => s + (Array.isArray(g.scheduleSlots) ? g.scheduleSlots.length : 0), 0)
  return { instructors: teachers, weeklySessionsNow: weekly }
}

// ── the offer link ───────────────────────────────────────────────────────────
const offerState = (o: { status: string; validUntil: Date | null }) => ((o.status === 'SENT' || o.status === 'VIEWED') && o.validUntil && dayOf(o.validUntil)! < cairoToday() ? 'EXPIRED' : o.status)

/** Why a package is not sent: the plain «cannot be sent» left people guessing (final test 14/12). */
const SEND_REFUSED: Record<string, { en: string; ar: string }> = {
  SENT: { en: 'already sent; withdraw the open offer first', ar: 'اتبعتت خلاص؛ اسحب العرض المفتوح الأول' },
  ACCEPTED: { en: 'already accepted; make a new version of it', ar: 'الشريك وافق عليها خلاص؛ اعمل منها إصدار جديد' },
  REPLACED: { en: 'there is a newer version of it; send that one', ar: 'ليها إصدار أحدث؛ ابعت الإصدار الجديد' },
  CANCELLED: { en: 'it was cancelled; make a new package', ar: 'اتلغت؛ اعمل باقة جديدة' },
}
export async function sendOffer(userId: string, partnerId: string, input: { packageIds?: unknown; validUntil?: unknown }): Promise<Outcome<{ id: string; path: string }>> {
  const ids = [...new Set((Array.isArray(input.packageIds) ? input.packageIds : []).map(String))].slice(0, 3)
  if (!ids.length) return bad('Choose 1 to 3 packages · اختار من باقة لـ 3')
  const rows = await prisma.partnerPackage.findMany({ where: { id: { in: ids }, partnerId } })
  if (rows.length !== ids.length) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
  const rules = await getRules()
  for (const r of rows) {
    const v = staffView(r, rules)
    if (r.status === 'SENT') continue // sending again (a new link) is fine
    if (!packageSendable(r.status, v.belowFloor, v.floorOk)) return bad(v.belowFloor && !v.floorOk ? `${r.number}: below the lowest price — the manager must approve first · ${r.number}: تحت أقل سعر — لازم موافقة المدير الأول` : `${r.number}: ${SEND_REFUSED[r.status]?.en ?? 'cannot be sent'} · ${r.number}: ${SEND_REFUSED[r.status]?.ar ?? 'ماينفعش تتبعت'}`, 'CONFLICT')
  }
  const validUntil = isDay(input.validUntil) && input.validUntil >= cairoToday() ? day(input.validUntil) : null
  const token = randomBytes(24).toString('base64url')
  const offer = await prisma.$transaction(async (tx) => {
    // an older open offer holding one of these packages is withdrawn: one live link per package
    const open = await tx.packageOffer.findMany({ where: { partnerId, status: { in: ['SENT', 'VIEWED'] } }, select: { id: true, packageIds: true } })
    const stale = open.filter((o) => ((o.packageIds ?? []) as string[]).some((x) => ids.includes(x))).map((o) => o.id)
    if (stale.length) await tx.packageOffer.updateMany({ where: { id: { in: stale } }, data: { status: 'WITHDRAWN' } })
    // freeze the numbers the body will see
    for (const r of rows) {
      const v = staffView(r, rules)
      await tx.partnerPackage.update({ where: { id: r.id }, data: { status: 'SENT', subtotal: v.subtotal, discount: v.discount, total: v.total, floor: v.floor, cost: v.cost, discounts: v.discounts as object[] } })
    }
    return tx.packageOffer.create({ data: { partnerId, tokenHash: sha(token), packageIds: ids, validUntil, createdById: userId }, select: { id: true } })
  })
  return { ok: true, value: { id: offer.id, path: `/pk/${token}` } }
}

/** The public page of an offer. The first open tells us (once). */
export async function openOffer(token: string, count = true) {
  if (!token || token.length < 20 || token.length > 80) return null
  const o = await prisma.packageOffer.findUnique({ where: { tokenHash: sha(token) } })
  if (!o || o.status === 'WITHDRAWN') return null
  const partner = await prisma.partner.findUnique({ where: { id: o.partnerId }, select: { name: true } })
  const ids = (o.packageIds ?? []) as string[]
  const rows = await prisma.partnerPackage.findMany({ where: { id: { in: ids }, partnerId: o.partnerId } })
  const state = offerState(o)
  if (count && (state === 'SENT' || state === 'VIEWED')) {
    const first = o.status === 'SENT'
    await prisma.packageOffer.update({ where: { id: o.id }, data: { viewCount: { increment: 1 }, ...(first && { status: 'VIEWED', viewedAt: new Date() }) } })
    if (first) await tellManagers(o.partnerId, 'The package offer was opened', 'عرض الباقة اتفتح', o.id, false)
  }
  return {
    partner: partner?.name ?? '', status: state === 'SENT' ? 'VIEWED' : state, validUntil: dayOf(o.validUntil), decidedName: o.decidedName, chosenId: o.chosenId,
    packages: ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<Row> => !!r).map(publicView),
  }
}

/** The body answers: accepts one of the packages, sends notes, or declines. An answered or expired offer is frozen. */
export async function answerOffer(token: string, input: { action?: unknown; packageId?: unknown; name?: unknown; note?: unknown }): Promise<Outcome<{ status: string }>> {
  const o = await prisma.packageOffer.findUnique({ where: { tokenHash: sha(String(token ?? '')) } })
  if (!o || o.status === 'WITHDRAWN') return bad('Offer not found · العرض مش موجود', 'NOT_FOUND')
  const state = offerState(o)
  if (state === 'EXPIRED') return bad('This offer has expired. Ask TechNova for a new one · العرض ده انتهى. اطلب من TechNova عرض جديد', 'CONFLICT')
  if (state !== 'SENT' && state !== 'VIEWED') return bad('This offer was already answered · العرض ده اترد عليه قبل كده', 'CONFLICT')
  const name = clip(input.name, 120)
  if (name.length < 3) return bad('Write your name · اكتب اسمك')
  const note = clip(input.note, 2000) || null
  const ids = (o.packageIds ?? []) as string[]
  const action = String(input.action ?? '')
  if (action === 'NOTES') {
    if (!note || note.length < 3) return bad('Write your notes · اكتب ملاحظاتك')
    const done = await prisma.packageOffer.updateMany({ where: { id: o.id, status: { in: ['SENT', 'VIEWED'] } }, data: { status: 'NOTES', decidedAt: new Date(), decidedName: name, decidedNote: note } })
    if (!done.count) return bad('This offer was already answered · العرض ده اترد عليه قبل كده', 'CONFLICT')
    // the packages go back to drafts so we can change them and send again
    await prisma.partnerPackage.updateMany({ where: { id: { in: ids }, partnerId: o.partnerId, status: 'SENT' }, data: { status: 'DRAFT' } })
    await tellManagers(o.partnerId, 'Notes on the package offer', 'ملاحظات على عرض الباقة', o.id, false)
    return { ok: true, value: { status: 'NOTES' } }
  }
  if (action === 'DECLINE') {
    const done = await prisma.packageOffer.updateMany({ where: { id: o.id, status: { in: ['SENT', 'VIEWED'] } }, data: { status: 'DECLINED', decidedAt: new Date(), decidedName: name, decidedNote: note } })
    if (!done.count) return bad('This offer was already answered · العرض ده اترد عليه قبل كده', 'CONFLICT')
    await prisma.partnerPackage.updateMany({ where: { id: { in: ids }, partnerId: o.partnerId, status: 'SENT' }, data: { status: 'DECLINED' } })
    await tellManagers(o.partnerId, 'The package offer was declined', 'عرض الباقة اترفض', o.id, false)
    return { ok: true, value: { status: 'DECLINED' } }
  }
  if (action !== 'ACCEPT') return bad('Unknown answer · الرد ده مش معروف')
  const chosen = String(input.packageId ?? (ids.length === 1 ? ids[0] : ''))
  if (!ids.includes(chosen)) return bad('Choose one of the packages · اختار باقة من المعروضين')
  // claim the offer first: two taps at the same moment accept once
  const done = await prisma.packageOffer.updateMany({ where: { id: o.id, status: { in: ['SENT', 'VIEWED'] } }, data: { status: 'ACCEPTED', decidedAt: new Date(), decidedName: name, decidedNote: note, chosenId: chosen } })
  if (!done.count) return bad('This offer was already answered · العرض ده اترد عليه قبل كده', 'CONFLICT')
  await prisma.partnerPackage.updateMany({ where: { id: { in: ids.filter((x) => x !== chosen) }, partnerId: o.partnerId, status: 'SENT' }, data: { status: 'CANCELLED' } })
  await acceptPackage(chosen)
  await tellManagers(o.partnerId, 'The package offer was ACCEPTED', 'عرض الباقة اتوافق عليه', o.id, false)
  return { ok: true, value: { status: 'ACCEPTED' } }
}

/**
 * What the system does by itself when a package is accepted: it is locked, the version it replaces is closed, and the
 * body gets a programme for every programme line (never twice: `applied` remembers). Groups, the check before the
 * start and the instalments follow from there (the statements read the schedule in batch B2).
 */
export async function acceptPackage(id: string) {
  const p = await prisma.partnerPackage.findUnique({ where: { id } })
  if (!p || p.status === 'ACCEPTED') return
  const partner = await prisma.partner.findUnique({ where: { id: p.partnerId }, select: { coops: true } })
  const coops = cleanCoops(partner?.coops)
  const lines = ((Array.isArray(p.lines) ? p.lines : []) as unknown[]).map(cleanLine).filter((l): l is PackageLine => !!l)
  const made: string[] = []
  for (const l of lines) {
    if (l.kind !== 'PROGRAMME' && !l.shape) continue
    const shape: Shape = isShape(l.shape) ? l.shape : 'GROUPS'
    const name = (l.nameAr || l.name).slice(0, 120)
    const had = await prisma.partnerProgramme.findFirst({ where: { partnerId: p.partnerId, name }, select: { id: true } })
    if (had) { made.push(had.id); continue }
    const row = await prisma.partnerProgramme.create({ data: { partnerId: p.partnerId, name, shape, coop: coopOfShape(shape, coops), payer: 'BODY' /* ش1 16/12: a package the body accepted = the body pays */, notes: `${p.number}${shapeIsIntensive(shape) ? ' · intensive' : ''}` }, select: { id: true } })
    made.push(row.id)
  }
  await prisma.$transaction([
    ...(p.previousId ? [prisma.partnerPackage.updateMany({ where: { id: p.previousId, status: 'ACCEPTED' }, data: { status: 'REPLACED' } })] : []),
    prisma.partnerPackage.update({ where: { id }, data: { status: 'ACCEPTED', acceptedAt: new Date(), applied: { programmes: made } } }),
  ])
}

/** Staff record an acceptance that came by phone / on paper (same effects as the link). */
export async function acceptByStaff(partnerId: string, id: string): Promise<Outcome> {
  const p = await prisma.partnerPackage.findFirst({ where: { id, partnerId }, select: { id: true, status: true, total: true, floor: true, floorOkById: true } })
  if (!p) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
  if (p.status !== 'SENT' && p.status !== 'DRAFT') return bad('Only a draft or a sent package can be accepted · الموافقة على مسودة أو باقة مبعوتة بس', 'CONFLICT')
  if (num(p.total) < num(p.floor) && !p.floorOkById) return bad('Below the lowest price — the manager must approve first · تحت أقل سعر — لازم موافقة المدير الأول', 'CONFLICT')
  // the open link that carries this package is withdrawn (the answer came another way)
  const open = await prisma.packageOffer.findMany({ where: { partnerId, status: { in: ['SENT', 'VIEWED'] } }, select: { id: true, packageIds: true } })
  const mine = open.filter((o) => ((o.packageIds ?? []) as string[]).includes(id)).map((o) => o.id)
  if (mine.length) await prisma.packageOffer.updateMany({ where: { id: { in: mine } }, data: { status: 'WITHDRAWN' } })
  await acceptPackage(id)
  return { ok: true, value: null }
}

/** A change to a live package = a new version (a draft copy). `raisePct` = next year's renewal. */
export async function newVersion(userId: string, partnerId: string, id: string, opts: { raisePct?: unknown; startDate?: unknown; endDate?: unknown } = {}): Promise<Outcome<{ id: string; number: string }>> {
  const p = await prisma.partnerPackage.findFirst({ where: { id, partnerId } })
  if (!p) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
  if (p.status !== 'ACCEPTED' && p.status !== 'ENDED') return bad('Only a live or ended package gets a new version · الإصدار الجديد للباقة الشغالة أو المنتهية بس', 'CONFLICT')
  if (await prisma.partnerPackage.findFirst({ where: { previousId: id, status: { in: ['DRAFT', 'NEEDS_OK', 'SENT'] } }, select: { id: true } })) return bad('A new version is already open · فيه إصدار جديد مفتوح بالفعل', 'CONFLICT')
  const lines = ((Array.isArray(p.lines) ? p.lines : []) as unknown[]).map(cleanLine).filter((l): l is PackageLine => !!l)
  const raise = Number(opts.raisePct)
  const next = Number.isFinite(raise) && raise > 0 ? renewLines(lines, raise) : lines
  const number = await takeNumber(prisma, { prefix: `TN-PKG-${cairoToday().slice(0, 4)}-`, pad: 5, table: 'PartnerPackage', column: 'number' })
  const m = computePackage(next, await getRules(), cleanChoices(p.choices))
  const made = await prisma.partnerPackage.create({
    data: {
      number, partnerId, title: p.title, version: p.version + 1, previousId: p.id, status: m.belowFloor ? 'NEEDS_OK' : 'DRAFT', lines: next as object[], choices: (p.choices ?? {}) as object, discounts: m.discounts as object[],
      subtotal: m.subtotal, discount: m.discount, total: m.total, floor: m.floor, cost: m.cost, schedule: [], startDate: isDay(opts.startDate) ? day(opts.startDate) : null, endDate: isDay(opts.endDate) ? day(opts.endDate) : null,
      note: p.note, createdById: userId, templateKey: p.templateKey,
    },
    select: { id: true },
  })
  return { ok: true, value: { id: made.id, number } }
}

export async function cancelPackage(partnerId: string, id: string): Promise<Outcome> {
  const p = await prisma.partnerPackage.findFirst({ where: { id, partnerId }, select: { status: true } })
  if (!p) return bad('Package not found · الباقة مش موجودة', 'NOT_FOUND')
  if (p.status === 'ACCEPTED') {
    await prisma.partnerPackage.update({ where: { id }, data: { status: 'ENDED' } })
    return { ok: true, value: null }
  }
  if (!['DRAFT', 'NEEDS_OK', 'SENT', 'DECLINED'].includes(p.status)) return bad('This package is already closed · الباقة دي مقفولة بالفعل', 'CONFLICT')
  // PK06 (20/12): the open link stops offering it first (the body could still accept a cancelled package); nothing left = withdrawn
  const open = await prisma.packageOffer.findMany({ where: { partnerId, status: { in: ['SENT', 'VIEWED'] } }, select: { id: true, packageIds: true } })
  for (const o of open) {
    const ids = (o.packageIds ?? []) as string[]
    if (!ids.includes(id)) continue
    const left = ids.filter((x) => x !== id)
    const done = await prisma.packageOffer.updateMany({ where: { id: o.id, status: { in: ['SENT', 'VIEWED'] } }, data: left.length ? { packageIds: left } : { status: 'WITHDRAWN' } })
    if (!done.count) return bad('The partner has just answered this offer; refresh the page · الشريك لسه رادد على العرض ده؛ حدّث الصفحة', 'CONFLICT')
  }
  await prisma.partnerPackage.update({ where: { id }, data: { status: 'CANCELLED' } })
  return { ok: true, value: null }
}

/** Which package sells most and what it earns (accepted / replaced / ended = sold). */
export async function packagesReport() {
  const rows = await prisma.partnerPackage.findMany({ where: { status: { in: ['ACCEPTED', 'REPLACED', 'ENDED'] } }, select: { templateKey: true, title: true, total: true, cost: true, partnerId: true } })
  const sent = await prisma.partnerPackage.groupBy({ by: ['status'], _count: { _all: true } })
  const templates = await prisma.packageTemplate.findMany({ select: { key: true, name: true, nameAr: true } })
  const by = new Map<string, { key: string; name: string; nameAr: string | null; sold: number; total: number; profit: number; partners: Set<string> }>()
  for (const r of rows) {
    const t = templates.find((x) => x.key && x.key === r.templateKey)
    const key = t?.key ?? 'CUSTOM'
    const cur = by.get(key) ?? { key, name: t?.name ?? 'Built by hand', nameAr: t?.nameAr ?? 'اتبنت يدوي', sold: 0, total: 0, profit: 0, partners: new Set<string>() }
    cur.sold++; cur.total += num(r.total); cur.profit += num(r.total) - num(r.cost); cur.partners.add(r.partnerId)
    by.set(key, cur)
  }
  return {
    rows: [...by.values()].sort((a, b) => b.sold - a.sold).map((r) => ({ key: r.key, name: r.name, nameAr: r.nameAr, sold: r.sold, partners: r.partners.size, total: money(r.total), avgTotal: money(r.total / r.sold), profit: money(r.profit), avgProfit: money(r.profit / r.sold), marginPct: r.total > 0 ? Math.round((r.profit / r.total) * 1000) / 10 : null })),
    states: Object.fromEntries(sent.map((s) => [s.status, s._count._all])),
  }
}

/** For the check before the start: a live package counts as «the money deal is written». */
export const livePackages = (partnerId: string) => prisma.partnerPackage.count({ where: { partnerId, status: 'ACCEPTED' } })
