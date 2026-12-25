/**
 * S2426 (owner 24/12): partner extras — catalog (AppSetting `partners.addons`), orders from the portal (PartnerAddonOrder),
 * TechNova's price, the manager's yes, «done», and one line on the next statement (claimed once, like events).
 */
import { partnerPackages } from '@/lib/family-packages/engine'
import { isRealDay } from '@/lib/validation/day'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { placeOrAllWhere, type PortalCtx } from '@/lib/partner-portal/server'
import { addonTotal, catalogFor, cleanCatalog, nextState, ADDON_STATES, type Addon, type AddonState } from './addons-rules'

export const ADDONS_KEY = 'partners.addons'
type Out<T = undefined> = { ok: true; value: T } | { ok: false; code: string; message: string }
const bad = (message: string, code = 'INVALID'): Out<never> => ({ ok: false, code, message })
const DAY = { test: isRealDay }
const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

export async function addonCatalog(): Promise<Addon[]> { return cleanCatalog(await getSetting<unknown>(ADDONS_KEY, [])) }
export async function saveAddonCatalog(userId: string, raw: unknown) {
  const list = cleanCatalog(raw)
  await setSetting(ADDONS_KEY, list, userId)
  return list
}

const view = (o: { id: string; campusId: string | null; addonKey: string; kind: string; name: string; nameAr: string; unit: string; quantity: number; price: unknown; wantedOn: string | null; note: string | null; answer: string | null; status: string; doneOn: string | null; statementId: string | null; createdAt: Date; quotedAt: Date | null }) => ({
  id: o.id, campusId: o.campusId, key: o.addonKey, kind: o.kind, name: o.name, nameAr: o.nameAr, unit: o.unit, quantity: o.quantity, price: Number(o.price),
  total: addonTotal(Number(o.price), o.quantity), wantedOn: o.wantedOn, note: o.note, answer: o.answer, status: o.status as AddonState, doneOn: o.doneOn, billed: !!o.statementId, at: o.createdAt.toISOString(), quotedAt: o.quotedAt?.toISOString() ?? null,
})

async function managersOf(partnerId: string) {
  return (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true }, select: { id: true } })).map((u) => u.id)
}
async function staffOf(partnerId: string) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, accountManagerId: true } })
  return { name: p?.name ?? '', ids: [...new Set([...(await usersWithPermission('partners', 'update')), ...(p?.accountManagerId ? [p.accountManagerId] : [])])] }
}

// ── the portal ───────────────────────────────────────────────────────────────
export async function portalAddons(ctx: PortalCtx) {
  const [catalog, rows, places, familyPackages] = await Promise.all([
    addonCatalog(),
    ctx.demo ? Promise.resolve([]) : prisma.partnerAddonOrder.findMany({ where: { partnerId: ctx.partnerId, ...placeOrAllWhere(ctx) }, orderBy: { createdAt: 'desc' }, take: 60 }),
    ctx.demo ? Promise.resolve([]) : prisma.campus.findMany({ where: { partnerId: ctx.partnerId, ...(ctx.places?.length && { id: { in: ctx.places } }) }, select: { id: true, name: true } }),
    ctx.demo ? Promise.resolve([]) : partnerPackages(ctx.partnerId, ctx.places ?? null),
  ])
  return { familyPackages, catalog: catalogFor(catalog, ctx.kind), orders: rows.map(view), places, canOrder: !ctx.preview && ctx.role !== 'VIEWER', canAccept: !ctx.preview && ctx.role === 'MANAGER' }
}

/** Does this partner have anything to ask for (decides the portal screen). */
export async function hasAddons(ctx: Pick<PortalCtx, 'kind'>) { return (await prisma.familyPackage.count({ where: { status: 'PUBLISHED', scopeType: { in: ['ALL', 'PARTNERS', 'PARTNER', 'CAMPUS'] } } })) > 0 || catalogFor(await addonCatalog(), ctx.kind).length > 0 }

export async function orderAddon(ctx: PortalCtx, b: Record<string, unknown>): Promise<Out<{ id: string }>> {
  if (ctx.preview || ctx.demo || ctx.role === 'VIEWER') return bad('A look only · معاينة بس', 'FORBIDDEN')
  const a = catalogFor(await addonCatalog(), ctx.kind).find((x) => x.key === b.key)
  if (!a) return bad('This extra is not offered to you · الإضافة دي مش متاحة ليكم')
  const quantity = Math.floor(Number(b.quantity ?? 1))
  if (!(quantity >= 1 && quantity <= 2000)) return bad('Check the number · راجع العدد')
  const wantedOn = typeof b.wantedOn === 'string' && DAY.test(b.wantedOn) ? b.wantedOn : null
  // S2422: a branch person always asks for one of his branches
  const campusId = typeof b.campusId === 'string' && b.campusId ? b.campusId : ctx.places?.length ? ctx.places[0] : null
  if (campusId && (!(await prisma.campus.count({ where: { id: campusId, partnerId: ctx.partnerId } })) || (ctx.places?.length && !ctx.places.includes(campusId)))) return bad('This place is not yours · المكان ده مش بتاعكم')
  const open = await prisma.partnerAddonOrder.count({ where: { partnerId: ctx.partnerId, status: { in: ['REQUESTED', 'QUOTED'] } } })
  if (open >= 20) return bad('You have 20 requests waiting — we answer them first · عندكم 20 طلب مستنيين — هنرد عليهم الأول', 'CONFLICT')
  const row = await prisma.partnerAddonOrder.create({ data: { partnerId: ctx.partnerId, campusId, addonKey: a.key, kind: a.kind, name: a.name, nameAr: a.nameAr, unit: a.unit, quantity, price: a.price, wantedOn, note: typeof b.note === 'string' ? b.note.trim().slice(0, 1000) || null : null, byUserId: ctx.userId } })
  try {
    const st = await staffOf(ctx.partnerId)
    await notifyUsers(st.ids, 'PARTNER_ADDON', { title: `${st.name} asks for: ${a.name} ×${quantity}`, titleAr: `${st.name} طالب: ${a.nameAr} ×${quantity}`, message: 'Send the price from the partner page (Extras).', messageAr: 'ابعت السعر من صفحة الشريك (الإضافات).', relatedId: ctx.partnerId })
  } catch (err) { console.error('[partner-addon] notify failed', err) }
  return { ok: true, value: { id: row.id } }
}

export async function answerAddon(ctx: PortalCtx, id: unknown, action: unknown): Promise<Out<{ status: string }>> {
  if (ctx.preview || ctx.demo || ctx.role === 'VIEWER') return bad('A look only · معاينة بس', 'FORBIDDEN')
  const o = await prisma.partnerAddonOrder.findFirst({ where: { id: String(id ?? ''), partnerId: ctx.partnerId, ...placeOrAllWhere(ctx) } })
  if (!o) return bad('Request not found · الطلب مش موجود', 'NOT_FOUND')
  const to = nextState(o.status as AddonState, String(action), ctx.role === 'MANAGER' ? 'MANAGER' : 'COORDINATOR')
  if (!(ADDON_STATES as readonly string[]).includes(to)) return bad(to, to.startsWith('Only') ? 'FORBIDDEN' : 'CONFLICT')
  const done = await prisma.partnerAddonOrder.updateMany({ where: { id: o.id, status: o.status }, data: { status: to, ...(to === 'ACCEPTED' && { acceptedById: ctx.userId, acceptedAt: new Date() }) } })
  if (!done.count) return bad('It changed meanwhile — open it again · اتغيّر دلوقتي — افتحه تاني', 'CONFLICT')
  try {
    const st = await staffOf(ctx.partnerId)
    const word = to === 'ACCEPTED' ? ['agreed to', 'وافق على'] : to === 'DECLINED' ? ['said no to', 'رفض'] : ['cancelled', 'لغى']
    await notifyUsers(st.ids, 'PARTNER_ADDON', { title: `${st.name} ${word[0]} ${o.name} (${money(addonTotal(Number(o.price), o.quantity))} EGP)`, titleAr: `${st.name} ${word[1]} ${o.nameAr} (${money(addonTotal(Number(o.price), o.quantity))} جنيه)`, message: st.name, messageAr: st.name, relatedId: ctx.partnerId })
  } catch (err) { console.error('[partner-addon] notify failed', err) }
  return { ok: true, value: { status: to } }
}

// ── TechNova staff ───────────────────────────────────────────────────────────
export async function staffAddons(partnerId: string) {
  const rows = await prisma.partnerAddonOrder.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map(view)
}

export async function staffAddonAction(userId: string, partnerId: string, id: string, b: Record<string, unknown>): Promise<Out<{ status: string }>> {
  const o = await prisma.partnerAddonOrder.findFirst({ where: { id, partnerId } })
  if (!o) return bad('Request not found · الطلب مش موجود', 'NOT_FOUND')
  const to = nextState(o.status as AddonState, String(b.action), 'STAFF')
  if (!(ADDON_STATES as readonly string[]).includes(to)) return bad(to, 'CONFLICT')
  const data: Record<string, unknown> = { status: to }
  if (to === 'QUOTED') {
    const price = b.price === undefined ? Number(o.price) : Number(b.price)
    const quantity = b.quantity === undefined ? o.quantity : Math.floor(Number(b.quantity))
    if (!(price >= 0 && price <= 10_000_000) || !(quantity >= 1 && quantity <= 2000)) return bad('Check the price and the number · راجع السعر والعدد')
    Object.assign(data, { price, quantity, quotedById: userId, quotedAt: new Date() })
  }
  if (to === 'DONE') {
    const doneOn = typeof b.doneOn === 'string' && DAY.test(b.doneOn) ? b.doneOn : new Date().toISOString().slice(0, 10)
    data.doneOn = doneOn
  }
  if (typeof b.answer === 'string') data.answer = b.answer.trim().slice(0, 1000) || null
  const done = await prisma.partnerAddonOrder.updateMany({ where: { id: o.id, status: o.status }, data })
  if (!done.count) return bad('It changed meanwhile — open it again · اتغيّر دلوقتي — افتحه تاني', 'CONFLICT')
  if (to === 'QUOTED' || to === 'REFUSED') {
    try {
      const total = addonTotal(Number(data.price ?? o.price), Number(data.quantity ?? o.quantity))
      await notifyUsers(await managersOf(partnerId), 'PARTNER_ADDON', to === 'QUOTED'
        ? { title: `Price for ${o.name}: ${money(total)} EGP`, titleAr: `سعر ${o.nameAr}: ${money(total)} جنيه`, message: 'Open «Extras» in your portal to agree or say no.', messageAr: 'افتح «الإضافات» في البوابة ووافق أو ارفض.', relatedId: o.id }
        : { title: `${o.name}: not possible`, titleAr: `${o.nameAr}: مش متاح`, message: (data.answer as string) ?? '', messageAr: (data.answer as string) ?? '', relatedId: o.id })
    } catch (err) { console.error('[partner-addon] notify failed', err) }
  }
  return { ok: true, value: { status: to } }
}

// ── into the statement (like events) ─────────────────────────────────────────
/** Done extras up to `to` (YYYY-MM-DD) in no other statement: a place statement takes its place's and the partner-wide ones. */
export async function statementAddons(partnerId: string, campusId: string | null, to: string, statementId: string | null) {
  const rows = await prisma.partnerAddonOrder.findMany({
    where: { partnerId, status: 'DONE', doneOn: { lte: to }, AND: [{ OR: [{ statementId: null }, ...(statementId ? [{ statementId }] : [])] }, ...(campusId ? [{ OR: [{ campusId }, { campusId: null }] }] : [])] },
    orderBy: { doneOn: 'asc' },
  })
  const scoped = rows
  const lines = scoped.map((r) => ({ label: `Extra: ${r.name}`, labelAr: `إضافة: ${r.nameAr}`, quantity: r.quantity, rate: Number(r.price), amount: addonTotal(Number(r.price), r.quantity), payer: 'PARTNER' as const }))
  return { ids: scoped.map((r) => r.id), lines, balance: Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100 }
}
export async function claimAddons(ids: string[], statementId: string) {
  if (!ids.length) return 0
  await prisma.partnerAddonOrder.updateMany({ where: { id: { in: ids }, statementId: null }, data: { statementId } })
  return prisma.partnerAddonOrder.count({ where: { id: { in: ids }, statementId } })
}
