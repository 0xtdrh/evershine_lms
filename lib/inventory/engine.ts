/**
 * KITS STAGE 1 (owner 24/12, docs/design-kits-inventory.md) — engine: items, units, every action on a unit (with its
 * history row), stock per place, session needs, the moves list, settings. Server-only. Pure rules in ./rules.ts.
 * Never touches an old table except to read names (plain ids, no FK).
 */
import { cairoMidnight, cairoNextMidnight } from '@/lib/dates/cairo'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { takeNumber } from '@/lib/ids/counter'
import { allowsCampus, campusWhere, type Places } from '@/lib/places/rules'
import {
  allowedActions, needsReason, scanIsMust, capMissing, cleanMissing, cleanSettings, conditionOf, isNumbered, missingCount, nextMaintenance, placeAfter,
  UNIT_PREFIX, type InvSettings, type itemSchema, type Missing, type needSchema, type stockMoveSchema, type UnitAction, type unitActionSchema, type unitsCreateSchema,
} from './rules'
import type { z } from 'zod'

export class InvError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
export interface Actor { id: string; role: string }
export const SETTINGS_KEY = 'inventory.settings'

export async function invSettings(): Promise<InvSettings> { return cleanSettings(await getSetting<unknown>(SETTINGS_KEY, {})) }
export async function saveInvSettings(raw: unknown, userId: string): Promise<InvSettings> {
  const s = cleanSettings(raw)
  await setSetting(SETTINGS_KEY, s, userId)
  return s
}

/** May this person manage stock (not only take / return his own units)? */
export async function canManage(actor: Actor): Promise<boolean> {
  const { checkPermission } = await import('@/lib/rbac')
  return checkPermission(actor.role as never, 'inventory', 'update')
}

// ---------- names ----------
export async function peopleNames(userIds: (string | null | undefined)[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))]
  const out = new Map<string, string>()
  if (!ids.length) return out
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true, email: true, teacher: { select: { firstName: true, lastName: true } } } })
  for (const u of users) out.set(u.id, u.teacher ? `${u.teacher.firstName} ${u.teacher.lastName}`.trim() : u.displayName || u.email)
  return out
}
export async function studentNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((x): x is string => !!x))]
  if (!list.length) return new Map()
  const rows = await prisma.student.findMany({ where: { id: { in: list } }, select: { id: true, firstName: true, lastName: true } })
  return new Map(rows.map((s) => [s.id, `${s.firstName} ${s.lastName}`.trim()]))
}
export async function campusNames(): Promise<Map<string, { name: string; kind: string }>> {
  const rows = await prisma.campus.findMany({ select: { id: true, name: true, kind: true } })
  return new Map(rows.map((c) => [c.id, { name: c.name, kind: c.kind }]))
}

// ---------- items ----------
const num = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d))
const dec = (n: number | null | undefined) => (n == null || n <= 0 ? null : new Prisma.Decimal(n))

export async function listItems(opts: { all?: boolean; places?: Places } = {}) {
  const items = await prisma.invItem.findMany({
    where: opts.all ? {} : { isActive: true },
    orderBy: [{ isActive: 'desc' }, { nameAr: 'asc' }],
    include: { components: { include: { part: { select: { id: true, nameAr: true, nameEn: true, code: true } } } } },
  })
  const pw = opts.places ? campusWhere(opts.places) : {}
  const [units, stocks] = await Promise.all([
    prisma.invUnit.groupBy({ by: ['itemId', 'locType'], where: { locType: { not: 'GONE' }, ...pw }, _count: { _all: true } }),
    prisma.invStock.groupBy({ by: ['itemId'], where: pw, _sum: { qty: true } }),
  ])
  return items.map((i) => {
    const mine = units.filter((u) => u.itemId === i.id)
    return {
      id: i.id, code: i.code, nameAr: i.nameAr, nameEn: i.nameEn, form: i.form, category: i.category, isActive: i.isActive,
      unitCost: num(i.unitCost), salePrice: num(i.salePrice), rentMonthly: num(i.rentMonthly), deposit: num(i.deposit),
      minStock: i.minStock, maintenanceEveryDays: i.maintenanceEveryDays, photoUrl: i.photoUrl, notes: i.notes,
      components: i.components.map((c) => ({ partId: c.partId, qty: c.qty, code: c.part.code, nameAr: c.part.nameAr, nameEn: c.part.nameEn })),
      units: mine.reduce((a, b) => a + b._count._all, 0),
      unitsAtPlace: mine.filter((u) => u.locType === 'PLACE').reduce((a, b) => a + b._count._all, 0),
      pieces: stocks.find((s) => s.itemId === i.id)?._sum.qty ?? 0,
    }
  })
}

async function nextItemCode(): Promise<string> {
  const n = await prisma.invItem.count()
  for (let i = n + 1; i < n + 500; i++) {
    const code = `ITM-${String(i).padStart(4, '0')}`
    if (!(await prisma.invItem.findUnique({ where: { code }, select: { id: true } }))) return code
  }
  return `ITM-${Date.now()}`
}

export async function saveItem(v: z.infer<typeof itemSchema>, userId: string, id?: string) {
  const before = id ? await prisma.invItem.findUnique({ where: { id }, select: { id: true, form: true } }) : null
  if (id && !before) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
  if (before && before.form !== v.form && (await prisma.invUnit.count({ where: { itemId: id } })) + (await prisma.invStock.count({ where: { itemId: id, qty: { gt: 0 } } })) > 0)
    throw new InvError('FORM_LOCKED', 'This item already has units or pieces: its form cannot change · الصنف عليه وحدات أو رصيد، شكله مايتغيرش', 409)
  const code = (v.code || '').toUpperCase() || (id ? undefined : await nextItemCode())
  if (code) {
    const same = await prisma.invItem.findUnique({ where: { code }, select: { id: true } })
    if (same && same.id !== id) throw new InvError('CODE_TAKEN', 'Another item has this code · الكود ده لصنف تاني', 409)
  }
  const comps = v.form === 'SET' ? (v.components ?? []).filter((c) => c.partId !== id) : []
  if (comps.length) {
    const parts = await prisma.invItem.findMany({ where: { id: { in: comps.map((c) => c.partId) } }, select: { id: true, components: { select: { partId: true } } } })
    if (parts.length !== new Set(comps.map((c) => c.partId)).size) throw new InvError('BAD_PART', 'A part is not in the catalogue · قطعة مش موجودة في الأصناف')
    if (id && parts.some((p) => p.components.some((c) => c.partId === id))) throw new InvError('CYCLE', 'A part cannot contain this set · القطعة مينفعش تكون جواها الطقم نفسه')
  }
  const data = {
    nameAr: v.nameAr, nameEn: v.nameEn, form: v.form, category: v.category,
    unitCost: dec(v.unitCost), salePrice: dec(v.salePrice), rentMonthly: dec(v.rentMonthly), deposit: dec(v.deposit),
    minStock: v.minStock, maintenanceEveryDays: v.maintenanceEveryDays ?? null, photoUrl: v.photoUrl ?? null, notes: v.notes ?? null, isActive: v.isActive,
  }
  return prisma.$transaction(async (tx) => {
    const item = id
      ? await tx.invItem.update({ where: { id }, data: { ...data, ...(code && { code }) } })
      : await tx.invItem.create({ data: { ...data, code: code!, createdById: userId } })
    if (v.components !== undefined || v.form !== 'SET') {
      await tx.invComponent.deleteMany({ where: { setId: item.id } })
      const merged = new Map<string, number>()
      for (const c of comps) merged.set(c.partId, (merged.get(c.partId) ?? 0) + c.qty)
      if (merged.size) await tx.invComponent.createMany({ data: [...merged].map(([partId, qty]) => ({ setId: item.id, partId, qty })) })
    }
    return { id: item.id, code: item.code }
  })
}

// ---------- units ----------
async function move(tx: Prisma.TransactionClient, m: Prisma.InvMoveUncheckedCreateInput) { return tx.invMove.create({ data: m }) }

export async function createUnits(v: z.infer<typeof unitsCreateSchema>, actor: Actor, places: Places) {
  if (!allowsCampus(places, v.campusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
  const item = await prisma.invItem.findUnique({ where: { id: v.itemId }, select: { id: true, form: true, unitCost: true, maintenanceEveryDays: true, isActive: true } })
  if (!item || !item.isActive) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
  if (!isNumbered(item.form)) throw new InvError('NOT_NUMBERED', 'Counted items have stock, not units · الصنف ده بالعدد: استلمه في الرصيد', 409)
  const serials = (v.serials ?? []).filter(Boolean)
  if (serials.length) {
    const dup = await prisma.invUnit.findFirst({ where: { itemId: item.id, serial: { in: serials } }, select: { serial: true } })
    if (dup) throw new InvError('SERIAL_TAKEN', `Serial ${dup.serial} is already registered · السيريال ${dup.serial} متسجل قبل كده`, 409)
  }
  const count = Math.max(v.count, serials.length)
  const now = new Date()
  const out: { id: string; code: string }[] = []
  for (let i = 0; i < count; i++) {
    const u = await prisma.$transaction(async (tx) => {
      const code = await takeNumber(tx, { prefix: UNIT_PREFIX, pad: 5, table: 'InvUnit', column: 'code' })
      const unit = await tx.invUnit.create({
        data: {
          code, itemId: item.id, serial: serials[i] || null, label: v.label ? (count > 1 ? `${v.label} ${i + 1}` : v.label) : null,
          campusId: v.campusId, shelf: v.shelf || null, purchasedAt: v.purchasedAt ? new Date(`${v.purchasedAt}T00:00:00Z`) : null,
          cost: v.cost != null ? new Prisma.Decimal(v.cost) : item.unitCost, nextMaintenanceAt: nextMaintenance(now, item.maintenanceEveryDays),
        },
      })
      await move(tx, { kind: 'RECEIVE', itemId: item.id, unitId: unit.id, campusId: v.campusId, toType: 'PLACE', toId: v.campusId, condition: 'OK', cost: unit.cost, byUserId: actor.id })
      return { id: unit.id, code }
    })
    out.push(u)
  }
  return out
}

export interface UnitFilters { campusId?: string; locType?: string; itemId?: string; condition?: string; holderId?: string; q?: string; overdue?: boolean; maintenanceDue?: boolean; ids?: string[] }
export async function listUnits(places: Places, f: UnitFilters, viewer?: { teacherOnly?: string }) {
  const q = f.q?.trim()
  const where: Prisma.InvUnitWhereInput = {
    AND: [
      viewer?.teacherOnly ? { locType: 'TEACHER', holderId: viewer.teacherOnly } : campusWhere(places),
      f.campusId ? { campusId: f.campusId } : {},
      f.ids?.length ? { id: { in: f.ids.slice(0, 500) } } : {},
      f.locType ? { locType: f.locType } : { locType: { not: 'GONE' } },
      f.itemId ? { itemId: f.itemId } : {},
      f.condition ? { condition: f.condition } : {},
      f.holderId ? { holderId: f.holderId } : {},
      f.overdue ? { locType: { in: ['TEACHER', 'STUDENT'] }, dueBackAt: { lt: new Date() } } : {},
      f.maintenanceDue ? { nextMaintenanceAt: { lte: new Date() }, locType: { in: ['PLACE', 'TEACHER'] } } : {},
      q ? { OR: [{ code: { contains: q } }, { serial: { contains: q } }, { label: { contains: q } }, { item: { nameAr: { contains: q } } }, { item: { nameEn: { contains: q } } }] } : {},
    ],
  }
  const rows = await prisma.invUnit.findMany({ where, orderBy: { code: 'asc' }, take: 1000, include: { item: { select: { nameAr: true, nameEn: true, form: true, category: true } } } })
  const [people, kids, campuses] = await Promise.all([
    peopleNames(rows.filter((r) => r.locType === 'TEACHER').map((r) => r.holderId)),
    studentNames(rows.filter((r) => r.locType === 'STUDENT').map((r) => r.holderId)),
    campusNames(),
  ])
  return rows.map((r) => unitView(r, people, kids, campuses))
}

type UnitRow = Prisma.InvUnitGetPayload<{ include: { item: { select: { nameAr: true; nameEn: true; form: true; category: true } } } }>
function unitView(r: UnitRow, people: Map<string, string>, kids: Map<string, string>, campuses: Map<string, { name: string; kind: string }>) {
  const missing = cleanMissing(r.missing)
  return {
    id: r.id, code: r.code, serial: r.serial, label: r.label, itemId: r.itemId, itemAr: r.item.nameAr, itemEn: r.item.nameEn, form: r.item.form, category: r.item.category,
    campusId: r.campusId, campusName: campuses.get(r.campusId)?.name ?? '', shelf: r.shelf, locType: r.locType, holderId: r.holderId,
    holderName: r.holderId ? (r.locType === 'STUDENT' ? kids.get(r.holderId) : people.get(r.holderId)) ?? '' : '',
    dueBackAt: r.dueBackAt, overdue: !!r.dueBackAt && r.dueBackAt < new Date() && (r.locType === 'TEACHER' || r.locType === 'STUDENT'),
    condition: r.condition, missing, missingCount: missingCount(missing), sessionsUsed: r.sessionsUsed,
    nextMaintenanceAt: r.nextMaintenanceAt, lastMaintenanceAt: r.lastMaintenanceAt, cost: num(r.cost), purchasedAt: r.purchasedAt, notes: r.notes,
  }
}

/** One unit by id or QR code, with its component list, the history and what this person may do now. */
export async function unitDetail(idOrCode: string, actor: Actor, places: Places) {
  const r = await prisma.invUnit.findFirst({ where: { OR: [{ id: idOrCode }, { code: idOrCode.toUpperCase() }] }, include: { item: { select: { nameAr: true, nameEn: true, form: true, category: true, salePrice: true, rentMonthly: true, deposit: true, components: { include: { part: { select: { id: true, nameAr: true, nameEn: true } } } } } } } })
  if (!r) throw new InvError('NOT_FOUND', 'No unit with this code · مفيش وحدة بالكود ده', 404)
  const isTeacher = actor.role === 'TEACHER'
  const manage = await canManage(actor)
  const mine = r.locType === 'TEACHER' && r.holderId === actor.id
  if (!mine && !allowsCampus(places, r.campusId)) throw new InvError('PLACE', 'This unit belongs to another place · الوحدة دي تبع مكان تاني', 403)
  const s = await invSettings()
  const moves = await prisma.invMove.findMany({ where: { unitId: r.id }, orderBy: { at: 'desc' }, take: 200 })
  const [people, kids, campuses] = await Promise.all([
    peopleNames([r.holderId, ...moves.flatMap((m) => [m.byUserId, m.fromType === 'TEACHER' ? m.fromId : null, m.toType === 'TEACHER' ? m.toId : null])]),
    studentNames([r.holderId, ...moves.flatMap((m) => [m.fromType === 'STUDENT' ? m.fromId : null, m.toType === 'STUDENT' ? m.toId : null])]),
    campusNames(),
  ])
  const nameOf = (t: string | null, id: string | null) => (!t || !id ? '' : t === 'TEACHER' ? people.get(id) ?? '' : t === 'STUDENT' ? kids.get(id) ?? '' : t === 'PLACE' ? campuses.get(id)?.name ?? '' : '')
  const partName = new Map(r.item.components.map((c) => [c.partId, c.part.nameAr]))
  return {
    ...unitView(r, people, kids, campuses),
    components: r.item.components.map((c) => ({ partId: c.partId, qty: c.qty, nameAr: c.part.nameAr, nameEn: c.part.nameEn })),
    prices: { sale: num(r.item.salePrice), rent: num(r.item.rentMonthly), deposit: num(r.item.deposit) },
    actions: allowedActions(r, { userId: actor.id, isTeacher, canManage: manage, selfCheckout: s.teacherSelfCheckout }),
    canSell: manage && r.locType === 'PLACE' && r.condition !== 'DAMAGED',
    history: moves.map((m) => {
      const miss = cleanMissing(m.missing)
      return {
        id: m.id, at: m.at, kind: m.kind, by: m.byUserId ? people.get(m.byUserId) ?? '' : '',
        from: nameOf(m.fromType, m.fromId), to: nameOf(m.toType, m.toId), condition: m.condition, cost: num(m.cost), note: m.note,
        missing: Object.entries(miss).map(([k, n]) => ({ name: partName.get(k) ?? k, qty: n })), invoiceId: m.invoiceId,
      }
    }),
  }
}

/** Any action on a unit: checks who may do it, moves it, keeps the missing parts and writes ONE history row. */
export async function unitAction(unitId: string, v: z.infer<typeof unitActionSchema>, actor: Actor, places: Places) {
  const s = await invSettings()
  const manage = await canManage(actor)
  const isTeacher = actor.role === 'TEACHER'
  const res = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM InvUnit WHERE id = ${unitId} FOR UPDATE`
    const u = await tx.invUnit.findUnique({ where: { id: unitId }, include: { item: { select: { maintenanceEveryDays: true, components: { select: { partId: true, qty: true } } } } } })
    if (!u) throw new InvError('NOT_FOUND', 'Unit not found · الوحدة مش موجودة', 404)
    const mine = u.locType === 'TEACHER' && u.holderId === actor.id
    if (!mine && !allowsCampus(places, u.campusId) && !(isTeacher && v.action === 'CHECKOUT' && places.campusIds.includes(u.campusId)))
      throw new InvError('PLACE', 'This unit belongs to another place · الوحدة دي تبع مكان تاني', 403)
    const allowed = allowedActions(u, { userId: actor.id, isTeacher, canManage: manage, selfCheckout: s.teacherSelfCheckout })
    if (!allowed.includes(v.action)) throw new InvError('NOT_NOW', 'This cannot be done with the unit now · مينفعش تعمل كده في الوحدة دلوقتي', 409)
    const now = new Date()
    let holderId: string | undefined
    if (v.action === 'CHECKOUT') {
      holderId = isTeacher && !manage ? actor.id : v.holderId || actor.id
      const h = await tx.user.findUnique({ where: { id: holderId }, select: { isActive: true, role: true } })
      if (!h?.isActive || ['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER'].includes(h.role)) throw new InvError('BAD_HOLDER', 'Choose an active instructor or staff member · اختار مدرب أو موظف شغال')
    }
    if (v.action === 'TRANSFER') {
      if (!v.toCampusId || v.toCampusId === u.campusId) throw new InvError('BAD_PLACE', 'Choose the other place · اختار المكان التاني')
      if (!allowsCampus(places, v.toCampusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
    }
    if (scanIsMust(v.action, !!v.scanned, s.scanOnly)) throw new InvError('SCAN_ONLY', 'It leaves only by scanning its label; the label is gone? print it again first · مايخرجش غير بمسح الملصق. الملصق ضاع؟ اطبعه تاني الأول', 409)
    if (needsReason(v.action, !!v.scanned, v.note, s.scanToLeave)) throw new InvError('SCAN_FIRST', 'Scan its label, or write why it leaves without a scan · امسح الملصق، أو اكتب ليه خارج من غير مسح', 409)
    const to = placeAfter(v.action, u, { holderId, toCampusId: v.toCampusId, now, returnHours: s.teacherReturnHours })
    let missing: Missing = cleanMissing(u.missing)
    let damaged = u.condition === 'DAMAGED'
    let noted: Missing | null = null
    if (v.action === 'CHECKIN' || v.action === 'RETURN') {
      noted = capMissing(cleanMissing(v.missing), u.item.components)
      for (const [k, n] of Object.entries(noted)) missing[k] = Math.min((missing[k] ?? 0) + n, u.item.components.find((c) => c.partId === k)?.qty ?? n)
      if (v.damaged) damaged = true
    }
    if (v.action === 'DAMAGE') damaged = true
    if (v.action === 'MAINT_END') damaged = false
    if (v.action === 'REFILL') {
      // parts come from the place's stock when it has them
      for (const [partId, n] of Object.entries(missing)) {
        const st = await tx.invStock.findUnique({ where: { itemId_campusId: { itemId: partId, campusId: u.campusId } } })
        const take = Math.min(n, st?.qty ?? 0)
        if (st && take > 0) {
          await tx.invStock.update({ where: { id: st.id }, data: { qty: { decrement: take } } })
          await move(tx, { kind: 'CONSUME', itemId: partId, qty: take, campusId: u.campusId, fromType: 'PLACE', fromId: u.campusId, note: `→ ${u.code}`, byUserId: actor.id })
        }
      }
      missing = {}
    }
    const condition = conditionOf(missing, damaged)
    const kind: string = v.action === 'MOVE_SHELF' ? 'EDIT' : v.action
    const data: Prisma.InvUnitUncheckedUpdateInput = { condition, missing: Object.keys(missing).length ? missing : Prisma.DbNull }
    if (to) Object.assign(data, { locType: to.locType, holderId: to.holderId, campusId: to.campusId, dueBackAt: to.dueBackAt })
    if (v.action === 'TRANSFER' || v.action === 'MOVE_SHELF') data.shelf = v.shelf || null
    if (v.action === 'MAINT_END') Object.assign(data, { lastMaintenanceAt: now, nextMaintenanceAt: nextMaintenance(now, u.item.maintenanceEveryDays) })
    await tx.invUnit.update({ where: { id: u.id }, data })
    await move(tx, {
      kind, itemId: u.itemId, unitId: u.id, campusId: u.campusId, toCampusId: v.action === 'TRANSFER' ? v.toCampusId : null,
      fromType: u.locType, fromId: u.locType === 'PLACE' ? u.campusId : u.holderId, toType: to?.locType ?? null,
      toId: to ? (to.locType === 'PLACE' ? to.campusId : to.holderId) : null, condition,
      missing: noted && Object.keys(noted).length ? noted : (v.action === 'REFILL' ? cleanMissing(u.missing) : Prisma.DbNull),
      cost: v.cost != null ? new Prisma.Decimal(v.cost) : null, note: (['CHECKOUT', 'TRANSFER'].includes(v.action) && s.scanToLeave && !v.scanned ? `من غير مسح: ${v.note}` : v.note) || null, groupId: v.groupId || null, byUserId: actor.id,
    })
    return { id: u.id, code: u.code, campusId: u.campusId, fromTeacher: u.locType === 'TEACHER' ? u.holderId : null, action: v.action as UnitAction, condition, locType: to?.locType ?? u.locType, missingCount: missingCount(missing), notedMissing: noted ? missingCount(noted) : 0 }
  })
  // owner decision 4: missing parts with an instructor are SHOWN to the manager (setting), never deducted; lost / damaged too
  const tell = (res.notedMissing > 0 && res.fromTeacher && s.teacherMissingToManager) || res.action === 'LOST' || res.action === 'DAMAGE' || (res.condition === 'DAMAGED' && res.action === 'CHECKIN')
  if (tell) {
    try {
      const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
      const who = res.fromTeacher ? (await peopleNames([res.fromTeacher])).get(res.fromTeacher) ?? '' : ''
      const what = res.action === 'LOST' ? ['marked lost', 'اتسجلت ضايعة'] : res.condition === 'DAMAGED' ? ['came back damaged', 'رجعت تالفة'] : [`came back with ${res.notedMissing} part(s) missing`, `رجعت ناقصة ${res.notedMissing} قطعة`]
      await notifyUsers((await usersWithPermission('inventory', 'approve', res.campusId)).filter((x) => x !== actor.id), 'INVENTORY_ALERT', {
        title: `Kit ${res.code} ${what[0]}`, message: who ? `With ${who}` : 'Open the unit to see its history', titleAr: `الوحدة ${res.code} ${what[1]}`, messageAr: who ? `كانت مع ${who}` : 'افتح الوحدة وشوف تاريخها', relatedId: res.id,
      })
    } catch { /* a message never breaks the action */ }
  }
  return res
}

// ---------- stock (counted items) ----------
export async function listStock(places: Places, f: { campusId?: string; itemId?: string; low?: boolean }) {
  const rows = await prisma.invStock.findMany({
    where: { AND: [campusWhere(places), f.campusId ? { campusId: f.campusId } : {}, f.itemId ? { itemId: f.itemId } : {}] },
    include: { item: { select: { nameAr: true, nameEn: true, form: true, minStock: true, code: true, unitCost: true } } },
    orderBy: [{ campusId: 'asc' }],
  })
  const campuses = await campusNames()
  const out = rows.map((r) => {
    const min = r.minQty ?? r.item.minStock
    return { id: r.id, itemId: r.itemId, code: r.item.code, itemAr: r.item.nameAr, itemEn: r.item.nameEn, form: r.item.form, campusId: r.campusId, campusName: campuses.get(r.campusId)?.name ?? '', qty: r.qty, minQty: r.minQty, min, shelf: r.shelf, low: min > 0 && r.qty < min, value: num(r.item.unitCost) != null ? num(r.item.unitCost)! * r.qty : null }
  })
  return f.low ? out.filter((r) => r.low) : out
}

export async function stockMove(v: z.infer<typeof stockMoveSchema>, actor: Actor, places: Places) {
  if (!allowsCampus(places, v.campusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
  if (v.kind === 'TRANSFER' && (!v.toCampusId || v.toCampusId === v.campusId || !allowsCampus(places, v.toCampusId))) throw new InvError('BAD_PLACE', 'Choose the other place · اختار المكان التاني')
  const item = await prisma.invItem.findUnique({ where: { id: v.itemId }, select: { form: true, unitCost: true } })
  if (!item) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
  if (isNumbered(item.form)) throw new InvError('NUMBERED', 'Numbered items are moved unit by unit · الصنف ده بالوحدة: حرّك الوحدات', 409)
  if (v.kind !== 'ADJUST' && v.qty <= 0) throw new InvError('QTY', 'Enter how many · اكتب العدد')
  return prisma.$transaction(async (tx) => {
    const key = { itemId_campusId: { itemId: v.itemId, campusId: v.campusId } }
    await tx.invStock.upsert({ where: key, create: { itemId: v.itemId, campusId: v.campusId, qty: 0 }, update: {} })
    await tx.$queryRaw`SELECT id FROM InvStock WHERE itemId = ${v.itemId} AND campusId = ${v.campusId} FOR UPDATE`
    const st = (await tx.invStock.findUnique({ where: key }))!
    let delta = 0
    if (v.kind === 'RECEIVE') delta = v.qty
    else if (v.kind === 'ADJUST') delta = v.qty - st.qty
    else {
      if (v.qty > st.qty) throw new InvError('NOT_ENOUGH', `Only ${st.qty} here · الموجود ${st.qty} بس`, 409)
      delta = -v.qty
    }
    await tx.invStock.update({ where: { id: st.id }, data: { qty: st.qty + delta, ...(v.minQty !== undefined && { minQty: v.minQty }), ...(v.shelf !== undefined && { shelf: v.shelf || null }) } })
    if (v.kind === 'TRANSFER') {
      const k2 = { itemId_campusId: { itemId: v.itemId, campusId: v.toCampusId! } }
      await tx.invStock.upsert({ where: k2, create: { itemId: v.itemId, campusId: v.toCampusId!, qty: v.qty }, update: { qty: { increment: v.qty } } })
    }
    if (delta !== 0 || v.kind === 'ADJUST') {
      await move(tx, {
        kind: v.kind, itemId: v.itemId, qty: v.kind === 'ADJUST' ? delta : v.qty, campusId: v.campusId, toCampusId: v.kind === 'TRANSFER' ? v.toCampusId : null,
        fromType: v.kind === 'RECEIVE' ? null : 'PLACE', fromId: v.kind === 'RECEIVE' ? null : v.campusId, toType: v.kind === 'RECEIVE' || v.kind === 'TRANSFER' ? 'PLACE' : null,
        toId: v.kind === 'RECEIVE' ? v.campusId : v.kind === 'TRANSFER' ? v.toCampusId : null,
        cost: v.cost != null ? new Prisma.Decimal(v.cost) : item.unitCost && v.kind === 'RECEIVE' ? new Prisma.Decimal(Number(item.unitCost) * v.qty) : null, note: v.note || null, byUserId: actor.id,
      })
    }
    return { itemId: v.itemId, campusId: v.campusId, qty: st.qty + delta }
  })
}

// ---------- session needs ----------
export async function needsOfLevel(levelId: string) {
  const rows = await prisma.invNeed.findMany({ where: { levelId }, orderBy: [{ sessionNo: 'asc' }] })
  const items = await prisma.invItem.findMany({ where: { id: { in: rows.map((r) => r.itemId) } }, select: { id: true, nameAr: true, nameEn: true, form: true } })
  return rows.map((r) => ({ ...r, itemAr: items.find((i) => i.id === r.itemId)?.nameAr ?? '', itemEn: items.find((i) => i.id === r.itemId)?.nameEn ?? '', form: items.find((i) => i.id === r.itemId)?.form ?? '' }))
}
export async function saveNeed(v: z.infer<typeof needSchema>, userId: string) {
  const level = await prisma.level.findUnique({ where: { id: v.levelId }, select: { numberOfSessions: true } })
  if (!level) throw new InvError('NOT_FOUND', 'Level not found · المستوى مش موجود', 404)
  if (v.sessionNo > Math.max(1, level.numberOfSessions)) throw new InvError('BAD_SESSION', `This level has ${level.numberOfSessions} sessions · المستوى ده فيه ${level.numberOfSessions} حصص بس`)
  const item = await prisma.invItem.findUnique({ where: { id: v.itemId }, select: { id: true } })
  if (!item) throw new InvError('NOT_FOUND', 'Item not found · الصنف مش موجود', 404)
  const key = { levelId_sessionNo_itemId: { levelId: v.levelId, sessionNo: v.sessionNo, itemId: v.itemId } }
  // qty 0 on the level row removes it; on a session row it is kept (it means «not this session»)
  if (v.qty === 0 && v.sessionNo === 0) { await prisma.invNeed.deleteMany({ where: { levelId: v.levelId, sessionNo: 0, itemId: v.itemId } }); return null }
  return prisma.invNeed.upsert({ where: key, create: { levelId: v.levelId, sessionNo: v.sessionNo, itemId: v.itemId, qty: v.qty, perStudents: v.perStudents, consume: v.consume, updatedById: userId }, update: { qty: v.qty, perStudents: v.perStudents, consume: v.consume, updatedById: userId } })
}
export async function removeNeed(id: string) { await prisma.invNeed.deleteMany({ where: { id } }) }

// ---------- history ----------
export async function listMoves(places: Places, f: { campusId?: string; itemId?: string; kind?: string; from?: string; to?: string; take?: number }) {
  const rows = await prisma.invMove.findMany({
    where: {
      AND: [
        { itemId: { not: '-' } },
        places.all ? {} : { OR: [campusWhere(places), campusWhere(places, 'toCampusId')] },
        f.campusId ? { OR: [{ campusId: f.campusId }, { toCampusId: f.campusId }] } : {},
        f.itemId ? { itemId: f.itemId } : {}, f.kind ? { kind: f.kind } : {},
        f.from || f.to ? { at: { ...(f.from && { gte: cairoMidnight(f.from) }), ...(f.to && { lt: cairoNextMidnight(f.to) }) } } : {},
      ],
    },
    orderBy: { at: 'desc' }, take: Math.min(f.take ?? 300, 10000),
  })
  const [items, units, people, kids, campuses] = await Promise.all([
    prisma.invItem.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.itemId))] } }, select: { id: true, nameAr: true, nameEn: true } }),
    prisma.invUnit.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.unitId).filter((x): x is string => !!x))] } }, select: { id: true, code: true } }),
    peopleNames(rows.flatMap((r) => [r.byUserId, r.fromType === 'TEACHER' ? r.fromId : null, r.toType === 'TEACHER' ? r.toId : null])),
    studentNames(rows.flatMap((r) => [r.fromType === 'STUDENT' ? r.fromId : null, r.toType === 'STUDENT' ? r.toId : null])),
    campusNames(),
  ])
  const who = (t: string | null, id: string | null) => (!t || !id ? '' : t === 'TEACHER' ? people.get(id) ?? '' : t === 'STUDENT' ? kids.get(id) ?? '' : t === 'PLACE' ? campuses.get(id)?.name ?? '' : '')
  return rows.map((r) => ({
    id: r.id, at: r.at, kind: r.kind, qty: r.qty, itemId: r.itemId, itemAr: items.find((i) => i.id === r.itemId)?.nameAr ?? '', itemEn: items.find((i) => i.id === r.itemId)?.nameEn ?? '',
    unitId: r.unitId, unitCode: units.find((u) => u.id === r.unitId)?.code ?? null, campusName: campuses.get(r.campusId)?.name ?? '',
    from: who(r.fromType, r.fromId), to: who(r.toType, r.toId), condition: r.condition, missing: missingCount(cleanMissing(r.missing)),
    cost: num(r.cost), note: r.note, by: r.byUserId ? people.get(r.byUserId) ?? '' : '', groupId: r.groupId, invoiceId: r.invoiceId,
  }))
}
