/**
 * 2-ج (S2766 + S2767, 26/12): scanning one after another (out / in), a new thing added from the scan with its supplier and
 * price, and «order again»: what is under its minimum → who sells it cheapest → arrived → an expense that waits for approval.
 * Server-only. Pure rules in ./rules.ts.
 */
import { Prisma } from '@prisma/client'
import type { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { allowsCampus, campusWhere, type Places } from '@/lib/places/rules'
import { campusNames, canManage, createUnits, InvError, peopleNames, saveItem, stockMove, unitAction, type Actor } from './engine'
import { cleanBarcode, isNumbered, MOVE_LABEL, orderQty, orderText, readItemCode, readUnitCode, scanAction, supplierChoice, type newItemSchema, type scanSchema, type supplierSchema, type supplyOpSchema } from './rules'

const dec = (n: number) => new Prisma.Decimal(n)
const itemPick = { id: true, code: true, nameAr: true, nameEn: true, form: true, isActive: true } as const

async function itemOfCode(raw: string) {
  const ours = readItemCode(raw)
  if (ours) return prisma.invItem.findUnique({ where: { code: ours }, select: itemPick })
  const b = await prisma.invBarcode.findUnique({ where: { code: cleanBarcode(raw) } })
  return b ? prisma.invItem.findUnique({ where: { id: b.itemId }, select: itemPick }) : null
}

/** One scan in the «out / in» mode. Answers in one shape, so the screen writes one line per scan. */
export async function scan(v: z.infer<typeof scanSchema>, actor: Actor, places: Places) {
  const unitCode = readUnitCode(v.code)
  if (unitCode) {
    const u = await prisma.invUnit.findUnique({ where: { code: unitCode }, select: { id: true, locType: true, item: { select: { nameAr: true, nameEn: true, components: { select: { id: true }, take: 1 } } } } })
    if (!u) throw new InvError('NOT_FOUND', 'No unit with this code · مفيش وحدة بالكود ده', 404)
    const what = { kind: 'UNIT' as const, code: unitCode, nameAr: u.item.nameAr, nameEn: u.item.nameEn, hasParts: u.item.components.length > 0 }
    const act = scanAction(v.dir, u.locType)
    if (act === 'HERE' || act === 'OUT_ALREADY') return { ...what, state: act, en: act === 'HERE' ? 'It is here already' : 'It is out already', ar: act === 'HERE' ? 'موجودة أصلًا' : 'خارجة أصلًا' }
    if (act === 'NOT_READY') throw new InvError('NOT_NOW', 'It cannot go out now (maintenance, lost or sold) · مينفعش تخرج دلوقتي (صيانة أو ضايعة أو متباعة)', 409)
    await unitAction(u.id, { action: act, scanned: true, holderId: v.holderId }, actor, places)
    return { ...what, state: 'DONE' as const, en: MOVE_LABEL[act as keyof typeof MOVE_LABEL]?.[0] ?? act, ar: MOVE_LABEL[act as keyof typeof MOVE_LABEL]?.[1] ?? act }
  }
  const item = await itemOfCode(v.code)
  if (!item) throw new InvError('UNKNOWN', 'We do not know this code yet · الكود ده جديد علينا', 404)
  if (isNumbered(item.form)) throw new InvError('SCAN_UNIT', `${item.nameEn || item.nameAr}: scan the label of the unit itself (TN-KT) · ${item.nameAr}: امسح ملصق الوحدة نفسها (TN-KT)`, 409)
  if (!(await canManage(actor))) throw new InvError('FORBIDDEN', 'Counted pieces are moved by the desk · القطع بالعدد بتحركها السكرتيرة', 403)
  if (!v.campusId) throw new InvError('PLACE', 'Choose the place first · اختار المكان الأول')
  const what = { kind: 'ITEM' as const, code: item.code, nameAr: item.nameAr, nameEn: item.nameEn, hasParts: false }
  if (v.dir === 'IN' && !v.ignoreOrder) {
    const o = await prisma.invOrder.findFirst({ where: { itemId: item.id, campusId: v.campusId, status: 'SENT' }, orderBy: { createdAt: 'asc' } })
    if (o) return { ...what, state: 'ORDER' as const, en: 'This was ordered: did it arrive?', ar: 'ده كان مطلوب: وصل؟', order: { id: o.id, qty: o.qty, unitPrice: o.unitPrice === null ? null : Number(o.unitPrice) } }
  }
  const r = await stockMove({ itemId: item.id, campusId: v.campusId, kind: v.dir === 'IN' ? 'RECEIVE' : 'CONSUME', qty: v.qty }, actor, places)
  return { ...what, state: 'DONE' as const, en: `${v.dir === 'IN' ? '+' : '−'}${v.qty}: ${r.qty} now`, ar: `${v.dir === 'IN' ? '+' : '−'}${v.qty}: بقى ${r.qty}` }
}

// ---------- suppliers ----------
export async function saveSupplier(v: z.infer<typeof supplierSchema>) {
  const same = await prisma.invSupplier.findUnique({ where: { name: v.name }, select: { id: true } })
  if (same && same.id !== v.id) throw new InvError('SAME_NAME', 'This supplier is already here · المورد ده متسجل قبل كده', 409)
  const data = { name: v.name, phone: v.phone || null, note: v.note || null, isActive: v.isActive }
  if (!v.id) return prisma.invSupplier.create({ data, select: { id: true } })
  if (!(await prisma.invSupplier.findUnique({ where: { id: v.id }, select: { id: true } }))) throw new InvError('NOT_FOUND', 'Supplier not found · المورد مش موجود', 404)
  return prisma.invSupplier.update({ where: { id: v.id }, data, select: { id: true } })
}
async function mustSupplier(id: string) {
  const s = await prisma.invSupplier.findUnique({ where: { id }, select: { id: true, isActive: true } })
  if (!s?.isActive) throw new InvError('BAD_SUPPLIER', 'Choose a supplier from the list · اختار مورد من القايمة')
}
const keepPrice = (supplierId: string, itemId: string, price: number, byUserId: string) => prisma.invSupplierPrice.create({ data: { supplierId, itemId, price: dec(price), byUserId } })

/** A code we do not know → a new item (its barcode, supplier and price), with its first pieces or units. */
export async function newFromScan(v: z.infer<typeof newItemSchema>, actor: Actor, places: Places) {
  if (!allowsCampus(places, v.campusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
  const code = cleanBarcode(v.barcode)
  if (code && (readUnitCode(code) || readItemCode(code) || (await prisma.invBarcode.findUnique({ where: { code } })))) throw new InvError('CODE_TAKEN', 'This code belongs to another item · الكود ده لصنف تاني', 409)
  if (v.supplierId) await mustSupplier(v.supplierId)
  const item = await saveItem({ nameAr: v.nameAr, nameEn: v.nameEn, form: v.form, category: v.category, unitCost: v.price, minStock: v.minStock, isActive: true }, actor.id)
  if (code) await prisma.invBarcode.create({ data: { code, itemId: item.id, byUserId: actor.id } })
  let supplierId = v.supplierId ?? null
  if (!supplierId && v.supplierName) {
    const known = await prisma.invSupplier.findUnique({ where: { name: v.supplierName }, select: { id: true } })
    supplierId = known?.id ?? (await prisma.invSupplier.create({ data: { name: v.supplierName, phone: v.supplierPhone || null }, select: { id: true } })).id
  }
  if (supplierId && v.price) await keepPrice(supplierId, item.id, v.price, actor.id)
  const units = v.qty && isNumbered(v.form) ? await createUnits({ itemId: item.id, campusId: v.campusId, count: v.qty }, actor, places) : []
  if (v.qty && !isNumbered(v.form)) await stockMove({ itemId: item.id, campusId: v.campusId, kind: 'RECEIVE', qty: v.qty }, actor, places)
  return { ...item, units }
}

// ---------- order again ----------
/** Everything under its minimum, place by place (counted pieces, and numbered things by what is free at the place). */
export async function lowRows(places: Places) {
  const pw = campusWhere(places)
  const [stocks, items, units, orders] = await Promise.all([
    prisma.invStock.findMany({ where: { ...pw, item: { isActive: true } }, select: { itemId: true, campusId: true, qty: true, minQty: true, item: { select: { minStock: true } } } }),
    prisma.invItem.findMany({ where: { isActive: true, form: { in: ['UNIT', 'SET'] }, minStock: { gt: 0 } }, select: { id: true, minStock: true } }),
    prisma.invUnit.groupBy({ by: ['itemId', 'campusId', 'locType', 'condition'], where: { ...pw, locType: { not: 'GONE' } }, _count: { _all: true } }),
    prisma.invOrder.findMany({ where: { ...pw, status: 'SENT' }, select: { itemId: true, campusId: true, qty: true } }),
  ])
  const onWay = (i: string, c: string) => orders.filter((o) => o.itemId === i && o.campusId === c).reduce((a, o) => a + o.qty, 0)
  const rows = stocks.map((s) => ({ itemId: s.itemId, campusId: s.campusId, have: s.qty, min: s.minQty ?? s.item.minStock }))
  for (const i of items) for (const c of new Set(units.filter((u) => u.itemId === i.id).map((u) => u.campusId)))
    rows.push({ itemId: i.id, campusId: c, have: units.filter((u) => u.itemId === i.id && u.campusId === c && u.locType === 'PLACE' && u.condition !== 'DAMAGED').reduce((a, u) => a + u._count._all, 0), min: i.minStock })
  return rows.filter((r) => r.min > 0 && r.have < r.min).map((r) => { const way = onWay(r.itemId, r.campusId); return { ...r, onWay: way, ask: orderQty(r.have, r.min, way) } })
}

export async function supplyBoard(places: Places) {
  const [low, suppliers, open, done] = await Promise.all([
    lowRows(places), prisma.invSupplier.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
    prisma.invOrder.findMany({ where: { ...campusWhere(places), status: 'SENT' }, orderBy: { createdAt: 'asc' } }),
    prisma.invOrder.findMany({ where: { ...campusWhere(places), status: { not: 'SENT' } }, orderBy: { closedAt: 'desc' }, take: 20 }),
  ])
  const ids = [...new Set([...low, ...open, ...done].map((x) => x.itemId))]
  const [items, prices, lastOrders, campuses, people] = await Promise.all([
    prisma.invItem.findMany({ where: { id: { in: ids } }, select: itemPick }),
    prisma.invSupplierPrice.findMany({ where: { itemId: { in: ids } }, orderBy: { at: 'asc' } }),
    prisma.invOrder.findMany({ where: { itemId: { in: ids }, status: 'ARRIVED', supplierId: { not: null } }, orderBy: { closedAt: 'asc' }, select: { itemId: true, supplierId: true } }),
    campusNames(), peopleNames([...open, ...done].map((o) => o.createdById)),
  ])
  const sup = new Map(suppliers.map((s) => [s.id, s])), it = new Map(items.map((i) => [i.id, i]))
  const last = new Map(lastOrders.map((o) => [o.itemId, o.supplierId]))
  const named = (p: { supplierId: string; price: number } | null) => (p ? { id: p.supplierId, name: sup.get(p.supplierId)?.name ?? '', phone: sup.get(p.supplierId)?.phone ?? null, price: p.price } : null)
  const order = (o: (typeof open)[number]) => ({
    id: o.id, itemId: o.itemId, itemAr: it.get(o.itemId)?.nameAr ?? '', itemEn: it.get(o.itemId)?.nameEn ?? '', numbered: isNumbered(it.get(o.itemId)?.form ?? ''), campusId: o.campusId, campusName: campuses.get(o.campusId)?.name ?? '',
    supplier: o.supplierId ? sup.get(o.supplierId)?.name ?? '' : '', phone: o.supplierId ? sup.get(o.supplierId)?.phone ?? null : null, qty: o.qty, unitPrice: o.unitPrice === null ? null : Number(o.unitPrice),
    status: o.status, arrivedQty: o.arrivedQty, paid: o.paid === null ? null : Number(o.paid), note: o.note, by: people.get(o.createdById) ?? '', createdAt: o.createdAt, closedAt: o.closedAt,
    text: orderText(it.get(o.itemId)?.nameAr ?? '', o.qty, campuses.get(o.campusId)?.name ?? ''),
  })
  return {
    low: low.map((r) => {
      const c = supplierChoice(prices.filter((p) => p.itemId === r.itemId && sup.get(p.supplierId)?.isActive).map((p) => ({ supplierId: p.supplierId, price: Number(p.price), at: p.at })), last.get(r.itemId) ?? null)
      return { ...r, itemAr: it.get(r.itemId)?.nameAr ?? '', itemEn: it.get(r.itemId)?.nameEn ?? '', campusName: campuses.get(r.campusId)?.name ?? '', cheapest: named(c.cheapest), last: named(c.last) }
    }).sort((a, b) => Number(!!a.onWay) - Number(!!b.onWay) || a.have / a.min - b.have / b.min),
    open: open.map(order), done: done.map(order),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, phone: s.phone, note: s.note, isActive: s.isActive })),
  }
}

type Op = z.infer<typeof supplyOpSchema>
export async function supplyOp(v: Op, actor: Actor, places: Places) {
  if (v.op === 'supplier') return saveSupplier(v.supplier)
  if (v.op === 'price') {
    await mustSupplier(v.supplierId)
    if (!(await prisma.invItem.findUnique({ where: { id: v.itemId }, select: { id: true } }))) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
    await keepPrice(v.supplierId, v.itemId, v.price, actor.id); return { ok: true }
  }
  if (v.op === 'order') {
    if (!allowsCampus(places, v.campusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
    const item = await prisma.invItem.findUnique({ where: { id: v.itemId }, select: { isActive: true, form: true } })
    if (!item?.isActive) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
    if (isNumbered(item.form) && v.qty > 200) throw new InvError('QTY', 'At most 200 units in one order · أقصى حاجة 200 وحدة في الطلب')
    if (v.supplierId) await mustSupplier(v.supplierId)
    if (await prisma.invOrder.findFirst({ where: { itemId: v.itemId, campusId: v.campusId, status: 'SENT', supplierId: v.supplierId }, select: { id: true } }))
      throw new InvError('ORDERED', 'It is already ordered from this supplier for this place · متطلب بالفعل من نفس المورد لنفس المكان', 409)
    if (v.supplierId && v.unitPrice) await keepPrice(v.supplierId, v.itemId, v.unitPrice, actor.id)
    return prisma.invOrder.create({ data: { itemId: v.itemId, campusId: v.campusId, supplierId: v.supplierId, qty: v.qty, unitPrice: v.unitPrice === null ? null : dec(v.unitPrice), note: v.note || null, createdById: actor.id }, select: { id: true } })
  }
  const o = await prisma.invOrder.findUnique({ where: { id: v.id } })
  if (!o || !allowsCampus(places, o.campusId)) throw new InvError('NOT_FOUND', 'Order not found · الطلب مش موجود', 404)
  const close = (status: string, more: Prisma.InvOrderUpdateManyMutationInput) => prisma.invOrder.updateMany({ where: { id: o.id, status: 'SENT' }, data: { status, closedById: actor.id, closedAt: new Date(), ...more } })
  const closed = () => new InvError('CLOSED', 'This order is closed already · الطلب ده اتقفل قبل كده', 409)
  if (v.op === 'cancel') { if (!(await close('CANCELLED', { note: v.note })).count) throw closed(); return { ok: true } }
  return arrive(o, v as { qty: number; paid: number }, actor, places, close, closed)
}

/** Arrived: closed first (so two presses never bring it in twice), then the stock, then the cost as an expense to approve. */
async function arrive(o: Prisma.InvOrderGetPayload<object>, v: { qty: number; paid: number }, actor: Actor, places: Places, close: (s: string, m: Prisma.InvOrderUpdateManyMutationInput) => Promise<{ count: number }>, closed: () => InvError) {
  const item = await prisma.invItem.findUnique({ where: { id: o.itemId }, select: { form: true, nameAr: true } })
  if (!item) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
  if (isNumbered(item.form) && v.qty > 200) throw new InvError('QTY', 'At most 200 units at once · أقصى حاجة 200 وحدة مرة واحدة')
  if (!(await close('ARRIVED', { arrivedQty: v.qty, paid: dec(v.paid) })).count) throw closed()
  const each = Math.round((v.paid / v.qty) * 100) / 100
  let units: { id: string; code: string }[] = []
  try {
    if (isNumbered(item.form)) units = await createUnits({ itemId: o.itemId, campusId: o.campusId, count: v.qty, cost: each || undefined }, actor, places)
    else await stockMove({ itemId: o.itemId, campusId: o.campusId, kind: 'RECEIVE', qty: v.qty, cost: v.paid }, actor, places)
  } catch (e) {
    await prisma.invOrder.update({ where: { id: o.id }, data: { status: 'SENT', closedAt: null, closedById: null, arrivedQty: null, paid: null } })
    throw e
  }
  if (o.supplierId && each > 0) await keepPrice(o.supplierId, o.itemId, each, actor.id)
  let expenseId: string | null = null
  if (v.paid > 0) {
    const supplier = o.supplierId ? (await prisma.invSupplier.findUnique({ where: { id: o.supplierId }, select: { name: true } }))?.name : null
    const e = await prisma.expense.create({
      data: { title: `${item.nameAr} × ${v.qty}`, description: `طلب مخزون${supplier ? ` من ${supplier}` : ''}`.slice(0, 190), amount: v.paid, category: 'EQUIPMENT', date: new Date(cairoToday()), campusId: o.campusId, recordedByUserId: actor.id, isApproved: false, waitKind: 'ORDER' },
      select: { id: true, title: true, amount: true, campusId: true },
    })
    expenseId = e.id
    await prisma.invOrder.update({ where: { id: o.id }, data: { expenseId } })
    await (await import('@/lib/expenses/approval')).announcePendingExpense(e, actor.id)
  }
  return { ok: true, expenseId, units }
}
