/**
 * KITS STAGE 1 — the monthly count by phone (S1448) and selling / renting a unit to a child with a NORMAL invoice
 * (owner decision 2: the secretary through the existing invoice + recordPayment / wallet; no shop). Server-only.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { allowsCampus, type Places } from '@/lib/places/rules'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { invoiceDueDate, paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import { countSummary, priceOpen, readUnitCode, type sellSchema } from './rules'
import { campusNames, InvError, invSettings, peopleNames, type Actor } from './engine'
import type { z } from 'zod'

const ymNow = () => cairoToday().slice(0, 7)

export async function listCounts(places: Places, ym?: string) {
  const rows = await prisma.invCount.findMany({
    where: { ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }), ...(ym && { ym }) },
    orderBy: { createdAt: 'desc' }, take: 100, include: { lines: { select: { itemId: true, unitId: true, expected: true, counted: true } } },
  })
  const [campuses, people] = await Promise.all([campusNames(), peopleNames(rows.flatMap((r) => [r.startedById, r.decidedById]))])
  return rows.map((r) => ({ id: r.id, campusId: r.campusId, campusName: campuses.get(r.campusId)?.name ?? '', ym: r.ym, status: r.status, note: r.note, startedBy: people.get(r.startedById) ?? '', decidedBy: r.decidedById ? people.get(r.decidedById) ?? '' : '', createdAt: r.createdAt, summary: countSummary(r.lines) }))
}

/** Starts this month's count of one place: a line per unit there + a line per counted item. One open count per place. */
export async function startCount(campusId: string, actor: Actor, places: Places) {
  if (!allowsCampus(places, campusId)) throw new InvError('PLACE', 'Not one of your places · المكان ده مش من أماكنك', 403)
  const open = await prisma.invCount.findFirst({ where: { campusId, status: { in: ['OPEN', 'SUBMITTED'] } }, select: { id: true } })
  if (open) return { id: open.id, existing: true }
  const [units, stock] = await Promise.all([
    prisma.invUnit.findMany({ where: { campusId, locType: 'PLACE' }, select: { id: true, itemId: true } }),
    prisma.invStock.findMany({ where: { campusId }, select: { itemId: true, qty: true } }),
  ])
  const c = await prisma.invCount.create({
    data: {
      campusId, ym: ymNow(), startedById: actor.id,
      lines: { create: [...units.map((u) => ({ itemId: u.itemId, unitId: u.id, expected: 1 })), ...stock.map((s) => ({ itemId: s.itemId, unitId: null, expected: s.qty }))] },
    },
  })
  return { id: c.id, existing: false }
}

export async function countDetail(id: string, places: Places) {
  const c = await prisma.invCount.findUnique({ where: { id }, include: { lines: true } })
  if (!c || !allowsCampus(places, c.campusId)) throw new InvError('NOT_FOUND', 'Count not found · الجرد مش موجود', 404)
  const [items, units, campuses] = await Promise.all([
    prisma.invItem.findMany({ where: { id: { in: [...new Set(c.lines.map((l) => l.itemId))] } }, select: { id: true, nameAr: true, nameEn: true } }),
    prisma.invUnit.findMany({ where: { id: { in: c.lines.map((l) => l.unitId).filter((x): x is string => !!x) } }, select: { id: true, code: true, label: true, campusId: true } }),
    campusNames(),
  ])
  return {
    id: c.id, campusId: c.campusId, campusName: campuses.get(c.campusId)?.name ?? '', ym: c.ym, status: c.status, note: c.note,
    summary: countSummary(c.lines),
    lines: c.lines.map((l) => {
      const u = units.find((x) => x.id === l.unitId)
      const it = items.find((x) => x.id === l.itemId)
      return { id: l.id, itemId: l.itemId, itemAr: it?.nameAr ?? '', itemEn: it?.nameEn ?? '', unitId: l.unitId, code: u?.code ?? null, label: u?.label ?? null, otherPlace: u && u.campusId !== c.campusId ? campuses.get(u.campusId)?.name ?? '' : null, expected: l.expected, counted: l.counted, scannedAt: l.scannedAt }
    }).sort((a, b) => Number(a.counted !== null) - Number(b.counted !== null) || (a.code ?? a.itemAr).localeCompare(b.code ?? b.itemAr)),
  }
}

async function openCount(id: string, places: Places) {
  const c = await prisma.invCount.findUnique({ where: { id }, select: { id: true, campusId: true, status: true } })
  if (!c || !allowsCampus(places, c.campusId)) throw new InvError('NOT_FOUND', 'Count not found · الجرد مش موجود', 404)
  if (c.status !== 'OPEN') throw new InvError('CLOSED', 'This count was already sent · الجرد ده اتبعت خلاص', 409)
  return c
}

/** A unit scanned during the count: found here (a unit of another place / not expected becomes a «found here» line). */
export async function scanInCount(id: string, raw: string, places: Places) {
  const c = await openCount(id, places)
  const code = readUnitCode(raw)
  const unit = code ? await prisma.invUnit.findUnique({ where: { code }, select: { id: true, itemId: true, code: true, locType: true } }) : null
  if (!unit) throw new InvError('NOT_FOUND', 'No unit with this code · مفيش وحدة بالكود ده', 404)
  const line = await prisma.invCountLine.findFirst({ where: { countId: c.id, unitId: unit.id } })
  if (line) await prisma.invCountLine.update({ where: { id: line.id }, data: { counted: 1, scannedAt: new Date() } })
  else await prisma.invCountLine.create({ data: { countId: c.id, itemId: unit.itemId, unitId: unit.id, expected: 0, counted: 1, scannedAt: new Date() } })
  return { code: unit.code, extra: !line }
}

/** Pieces counted for one item (or a unit marked «not here»: counted 0). */
export async function setCountLine(id: string, lineId: string, counted: number | null, places: Places) {
  const c = await openCount(id, places)
  const line = await prisma.invCountLine.findFirst({ where: { id: lineId, countId: c.id } })
  if (!line) throw new InvError('NOT_FOUND', 'Line not found · السطر مش موجود', 404)
  const n = counted == null ? null : line.unitId ? (counted > 0 ? 1 : 0) : Math.max(0, Math.floor(counted))
  await prisma.invCountLine.update({ where: { id: line.id }, data: { counted: n, scannedAt: n == null ? null : new Date() } })
  return { ok: true }
}

/** Sent for approval; with no difference and the setting on it is approved at once. Lines not counted = not found / 0. */
export async function submitCount(id: string, actor: Actor, places: Places, note?: string) {
  const c = await openCount(id, places)
  await prisma.invCountLine.updateMany({ where: { countId: c.id, counted: null }, data: { counted: 0 } })
  await prisma.invCount.update({ where: { id: c.id }, data: { status: 'SUBMITTED', submittedAt: new Date(), note: note || null } })
  const lines = await prisma.invCountLine.findMany({ where: { countId: c.id } })
  const s = await invSettings()
  if (countSummary(lines).clean && s.countAutoApproveNoDiff) return decideCount(id, true, actor, places, true)
  return { id, status: 'SUBMITTED' }
}

/** Approve = units not found become LOST, units found here come back to this place, pieces take the counted number. */
export async function decideCount(id: string, approve: boolean, actor: Actor, places: Places, auto = false) {
  const c = await prisma.invCount.findUnique({ where: { id }, include: { lines: true } })
  if (!c || !allowsCampus(places, c.campusId)) throw new InvError('NOT_FOUND', 'Count not found · الجرد مش موجود', 404)
  if (c.status !== 'SUBMITTED') throw new InvError('NOT_SUBMITTED', 'Only a sent count can be decided · الجرد لازم يتبعت الأول', 409)
  if (!approve) {
    await prisma.invCount.update({ where: { id }, data: { status: 'OPEN', decidedById: actor.id, decidedAt: new Date() } })
    return { id, status: 'OPEN' }
  }
  await prisma.$transaction(async (tx) => {
    for (const l of c.lines) {
      if (l.unitId) {
        const u = await tx.invUnit.findUnique({ where: { id: l.unitId } })
        if (!u) continue
        if (l.expected === 1 && l.counted === 0 && u.locType === 'PLACE' && u.campusId === c.campusId) {
          await tx.invUnit.update({ where: { id: u.id }, data: { locType: 'LOST' } })
          await tx.invMove.create({ data: { kind: 'LOST', itemId: u.itemId, unitId: u.id, campusId: c.campusId, fromType: 'PLACE', fromId: c.campusId, toType: 'LOST', countId: c.id, note: 'not found in the count · مااتلقتش في الجرد', byUserId: actor.id } })
        } else if (l.expected === 0 && (l.counted ?? 0) > 0 && !(u.locType === 'PLACE' && u.campusId === c.campusId)) {
          await tx.invUnit.update({ where: { id: u.id }, data: { locType: 'PLACE', campusId: c.campusId, holderId: null, dueBackAt: null } })
          await tx.invMove.create({ data: { kind: 'FOUND', itemId: u.itemId, unitId: u.id, campusId: u.campusId, toCampusId: c.campusId, fromType: u.locType, fromId: u.locType === 'PLACE' ? u.campusId : u.holderId, toType: 'PLACE', toId: c.campusId, countId: c.id, note: 'found in the count · اتلقت في الجرد', byUserId: actor.id } })
        }
      } else if (l.counted !== null && l.counted !== l.expected) {
        const st = await tx.invStock.findUnique({ where: { itemId_campusId: { itemId: l.itemId, campusId: c.campusId } } })
        if (!st) continue
        const delta = l.counted - st.qty
        if (delta === 0) continue
        await tx.invStock.update({ where: { id: st.id }, data: { qty: l.counted } })
        await tx.invMove.create({ data: { kind: 'ADJUST', itemId: l.itemId, qty: delta, campusId: c.campusId, countId: c.id, note: 'monthly count · الجرد الشهري', byUserId: actor.id } })
      }
    }
    await tx.invCount.update({ where: { id }, data: { status: 'APPROVED', decidedById: actor.id, decidedAt: new Date(), ...(auto && { note: [c.note, 'auto: no difference · اتوافق لوحده: مفيش فرق'].filter(Boolean).join(' — ') }) } })
  })
  return { id, status: 'APPROVED' }
}

/** Places whose count of this month is not done yet (from the setting's day). */
export async function countsMissing(places: Places): Promise<number> {
  const s = await invSettings()
  if (Number(cairoToday().slice(8, 10)) < s.countDay) return 0
  const withStock = await prisma.invUnit.groupBy({ by: ['campusId'], where: { locType: 'PLACE', ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) } })
  if (!withStock.length) return 0
  const done = await prisma.invCount.findMany({ where: { ym: ymNow(), status: { in: ['SUBMITTED', 'APPROVED'] }, campusId: { in: withStock.map((w) => w.campusId) } }, select: { campusId: true } })
  return withStock.filter((w) => !done.some((d) => d.campusId === w.campusId)).length
}

// ---------- sale / rent to a child (a normal invoice) ----------
export async function kitInvoice(tx: Prisma.TransactionClient, v: { studentId: string; label: string; lines: { description: string; amount: number }[]; by: string }) {
  const total = v.lines.reduce((a, b) => a + b.amount, 0), year = Number(cairoToday().slice(0, 4))
  const [dueDate, bankAccounts] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot()])
  return createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
    data: { challanNumber, studentId: v.studentId, month: v.label, academicYear: `${year}-${year + 1}`, dueDate, subtotal: total, discount: 0, totalAmount: total, status: 'ISSUED', bankAccounts, issuedBy: v.by, items: { create: v.lines } },
  }), tx)
}
export async function sellUnit(unitId: string, v: z.infer<typeof sellSchema>, actor: Actor, places: Places) {
  const u = await prisma.invUnit.findUnique({ where: { id: unitId }, include: { item: { select: { nameAr: true, nameEn: true, salePrice: true, rentMonthly: true, deposit: true } } } })
  if (!u || !allowsCampus(places, u.campusId)) throw new InvError('NOT_FOUND', 'Unit not found · الوحدة مش موجودة', 404)
  if (u.locType !== 'PLACE' || u.condition === 'DAMAGED') throw new InvError('NOT_NOW', 'Only a unit at the place, not damaged · لازم الوحدة تبقى في المكان ومش تالفة', 409)
  const price = v.mode === 'SALE' ? u.item.salePrice : u.item.rentMonthly
  if (!priceOpen(price)) throw new InvError('CLOSED', v.mode === 'SALE' ? 'Selling this item is closed (no price) · بيع الصنف ده مقفول (مفيش سعر)' : 'Renting this item is closed (no price) · إيجار الصنف ده مقفول (مفيش سعر)', 409)
  const student = await prisma.student.findUnique({ where: { id: v.studentId }, select: { id: true, campusId: true } })
  if (!student) throw new InvError('NOT_FOUND', 'Student not found · الطالب مش موجود', 404)
  const s = await invSettings()
  const amount = v.mode === 'SALE' ? Number(price) : Number(price) * v.months
  const lines = [{ description: v.mode === 'SALE' ? `Kit sale · بيع: ${u.item.nameAr} (${u.code})` : `Kit rent ${v.months} month(s) · إيجار ${v.months} شهر: ${u.item.nameAr} (${u.code})`, amount }]
  if (v.mode === 'RENT' && v.withDeposit && priceOpen(u.item.deposit)) lines.push({ description: `Kit deposit · تأمين: ${u.item.nameAr} (${u.code})`, amount: Number(u.item.deposit) })
  const total = lines.reduce((a, b) => a + b.amount, 0)
  const label = v.mode === 'SALE' ? `Kit · كيت: ${u.item.nameAr}` : `Kit rent · إيجار كيت: ${u.item.nameAr}`
  const invId = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM InvUnit WHERE id = ${u.id} FOR UPDATE`
    const again = await tx.invUnit.findUnique({ where: { id: u.id }, select: { locType: true } })
    if (again?.locType !== 'PLACE') throw new InvError('NOT_NOW', 'The unit just moved · الوحدة لسه متحركة', 409)
    const inv = await kitInvoice(tx, { studentId: student.id, label, lines, by: actor.id })
    const due = v.mode === 'RENT' ? new Date(Date.now() + v.months * s.rentDays * 86400_000) : null
    await tx.invUnit.update({ where: { id: u.id }, data: { locType: v.mode === 'SALE' ? 'GONE' : 'STUDENT', holderId: student.id, dueBackAt: due } })
    await tx.invMove.create({ data: { kind: v.mode, itemId: u.itemId, unitId: u.id, campusId: u.campusId, fromType: 'PLACE', fromId: u.campusId, toType: 'STUDENT', toId: student.id, invoiceId: inv.id, cost: new Prisma.Decimal(total), note: v.note || null, byUserId: actor.id } })
    return inv.id
  })
  try { await (await import('@/lib/wallet/engine')).autoPay(student.id, { userId: actor.id, preferInvoiceId: invId }) } catch { /* paid later the usual way */ }
  return { invoiceId: invId, total }
}
