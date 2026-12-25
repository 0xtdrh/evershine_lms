/**
 * 2-ج (S2768, 26/12): the kit a child rents, seen by the parent (what is in it, when it goes back, how much) with two asks:
 * «longer» and «a part is missing»; the desk answers. Yes to «longer» = a normal invoice + a new date. Server-only.
 */
import { Prisma } from '@prisma/client'
import type { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { allowsCampus, campusWhere, type Places } from '@/lib/places/rules'
import { kitInvoice } from './counts'
import { InvError, invSettings, studentNames, type Actor } from './engine'
import { capMissing, cleanMissing, conditionOf, extendTo, missingCount, priceOpen, type rentAnswerSchema, type rentAskSchema } from './rules'

const unitWith = { item: { select: { nameAr: true, nameEn: true, photoUrl: true, rentMonthly: true, components: { select: { partId: true, qty: true, part: { select: { nameAr: true, nameEn: true } } } } } } } satisfies Prisma.InvUnitInclude

export async function familyKits(userId: string) {
  const kids = await getChildrenForGuardianUser(userId, 'REQUESTS')
  if (!kids.length) return []
  const units = await prisma.invUnit.findMany({ where: { locType: 'STUDENT', holderId: { in: kids.map((k) => k.id) } }, include: unitWith, orderBy: { dueBackAt: 'asc' } })
  if (!units.length) return []
  const [money, asks] = await Promise.all([
    getChildrenForGuardianUser(userId, 'MONEY'),
    prisma.invRentAsk.findMany({ where: { unitId: { in: units.map((u) => u.id) }, studentId: { in: kids.map((k) => k.id) } }, orderBy: { createdAt: 'desc' }, take: 50 }),
  ])
  return units.map((u) => ({
    unitId: u.id, code: u.code, nameAr: u.item.nameAr, nameEn: u.item.nameEn, photoUrl: u.item.photoUrl, studentId: u.holderId ?? '', child: kids.find((k) => k.id === u.holderId)?.firstName ?? '',
    dueBackAt: u.dueBackAt, late: !!u.dueBackAt && u.dueBackAt < new Date(),
    monthly: money.some((k) => k.id === u.holderId) && priceOpen(u.item.rentMonthly) ? Number(u.item.rentMonthly) : null, canExtend: priceOpen(u.item.rentMonthly),
    parts: u.item.components.map((c) => ({ partId: c.partId, nameAr: c.part.nameAr, nameEn: c.part.nameEn, qty: c.qty, missing: cleanMissing(u.missing)[c.partId] ?? 0 })),
    asks: asks.filter((a) => a.unitId === u.id && a.studentId === u.holderId).slice(0, 3).map((a) => ({ id: a.id, kind: a.kind, months: a.months, status: a.status, answer: a.answer, at: a.createdAt })),
  }))
}

export async function askAboutKit(userId: string, v: z.infer<typeof rentAskSchema>) {
  const kids = await getChildrenForGuardianUser(userId, 'REQUESTS')
  const u = await prisma.invUnit.findUnique({ where: { id: v.unitId }, include: unitWith })
  const kid = u?.locType === 'STUDENT' ? kids.find((k) => k.id === u.holderId) : undefined
  if (!u || !kid) throw new InvError('NOT_FOUND', 'This kit is not with your child · الكيت ده مش مع ابنك', 404)
  if (v.kind === 'EXTEND' && !priceOpen(u.item.rentMonthly)) throw new InvError('CLOSED', 'Talk to us to keep it longer · كلّمنا علشان تمدّ', 409)
  const parts = capMissing(cleanMissing(v.parts), u.item.components)
  if (v.kind === 'MISSING' && !missingCount(parts) && v.note.length < 3) throw new InvError('WHICH', 'Mark the missing part, or write what it is · علّم القطعة الناقصة أو اكتبها')
  if (await prisma.invRentAsk.findFirst({ where: { unitId: u.id, studentId: kid.id, kind: v.kind, status: 'NEW' }, select: { id: true } })) throw new InvError('ASKED', 'We have your request and will answer soon · طلبك وصلنا وهنرد عليك', 409)
  const a = await prisma.invRentAsk.create({ data: { unitId: u.id, studentId: kid.id, campusId: u.campusId, kind: v.kind, months: v.kind === 'EXTEND' ? v.months : null, parts: v.kind === 'MISSING' ? parts : Prisma.DbNull, note: v.note || null, byUserId: userId }, select: { id: true } })
  try {
    const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
    const ext = v.kind === 'EXTEND'
    await notifyUsers(await usersWithPermission('inventory', 'update', u.campusId), 'INVENTORY_ALERT', {
      title: ext ? 'A family wants the kit longer' : 'A part is missing in a rented kit', message: `${kid.firstName} · ${u.code}`,
      titleAr: ext ? 'ولي أمر عايز يمدّ الكيت' : 'قطعة ناقصة في كيت مؤجّر', messageAr: `${kid.firstName} · ${u.item.nameAr} · ${u.code}`, relatedId: a.id,
    })
  } catch { /* a message never breaks the request */ }
  return a
}

export async function rentAsks(places: Places) {
  const rows = await prisma.invRentAsk.findMany({ where: { ...campusWhere(places) }, orderBy: [{ createdAt: 'desc' }], take: 60 })
  const units = await prisma.invUnit.findMany({ where: { id: { in: rows.map((r) => r.unitId) } }, include: unitWith })
  const names = await studentNames(rows.map((r) => r.studentId))
  return rows.map((r) => {
    const u = units.find((x) => x.id === r.unitId), parts = cleanMissing(r.parts)
    return {
      id: r.id, kind: r.kind, status: r.status, months: r.months, note: r.note, answer: r.answer, at: r.createdAt, studentId: r.studentId, student: names.get(r.studentId) ?? '',
      code: u?.code ?? '', unitId: r.unitId, itemAr: u?.item.nameAr ?? '', itemEn: u?.item.nameEn ?? '', dueBackAt: u?.dueBackAt ?? null, price: r.months && u?.item.rentMonthly ? Number(u.item.rentMonthly) * r.months : null,
      parts: (u?.item.components ?? []).filter((c) => parts[c.partId]).map((c) => ({ nameAr: c.part.nameAr, nameEn: c.part.nameEn, qty: parts[c.partId] })),
    }
  }).sort((a, b) => Number(b.status === 'NEW') - Number(a.status === 'NEW'))
}
export const rentAsksWaiting = (places: Places) => prisma.invRentAsk.count({ where: { ...campusWhere(places), status: 'NEW' } })

export async function answerRentAsk(v: z.infer<typeof rentAnswerSchema>, actor: Actor, places: Places) {
  const a = await prisma.invRentAsk.findUnique({ where: { id: v.id } })
  if (!a || !allowsCampus(places, a.campusId)) throw new InvError('NOT_FOUND', 'Request not found · الطلب مش موجود', 404)
  if (!v.yes && v.answer.length < 3) throw new InvError('WHY', 'Write the reason: the family reads it · اكتب السبب: ولي الأمر هيقراه')
  const s = await invSettings()
  const out = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM InvUnit WHERE id = ${a.unitId} FOR UPDATE`
    // one answer only, also when two people press together
    const took = await tx.invRentAsk.updateMany({ where: { id: a.id, status: 'NEW' }, data: { status: v.yes ? 'DONE' : 'REFUSED', answer: v.answer || null, decidedById: actor.id, decidedAt: new Date() } })
    if (!took.count) throw new InvError('ANSWERED', 'Somebody answered it already · حد رد عليه قبل كده', 409)
    const u = await tx.invUnit.findUnique({ where: { id: a.unitId }, include: unitWith })
    if (!v.yes) return { invoiceId: null, due: null, item: u?.item.nameAr ?? '' }
    if (!u || u.locType !== 'STUDENT' || u.holderId !== a.studentId) throw new InvError('NOT_NOW', 'The kit is not with this child any more · الكيت مابقاش مع الطفل ده', 409)
    const base = { itemId: u.itemId, unitId: u.id, campusId: u.campusId, toType: 'STUDENT', toId: a.studentId, byUserId: actor.id }
    if (a.kind === 'MISSING') {
      const now = cleanMissing(u.missing), more = cleanMissing(a.parts)
      for (const c of u.item.components) if (more[c.partId]) now[c.partId] = Math.min(c.qty, (now[c.partId] ?? 0) + more[c.partId])
      if (missingCount(more)) await tx.invUnit.update({ where: { id: u.id }, data: { missing: now, condition: conditionOf(now, u.condition === 'DAMAGED') } })
      await tx.invMove.create({ data: { ...base, kind: 'MISSING', missing: missingCount(more) ? more : Prisma.DbNull, note: a.note } })
      return { invoiceId: null, due: null, item: u.item.nameAr }
    }
    if (!priceOpen(u.item.rentMonthly)) throw new InvError('CLOSED', 'Renting this item is closed (no price) · إيجار الصنف ده مقفول (مفيش سعر)', 409)
    const months = a.months ?? 1, total = Number(u.item.rentMonthly) * months, due = extendTo(u.dueBackAt, new Date(), months, s.rentDays)
    const inv = await kitInvoice(tx, { studentId: a.studentId, label: `Kit rent · إيجار كيت: ${u.item.nameAr}`, lines: [{ description: `Kit rent, ${months} more month(s) · تمديد إيجار ${months} شهر: ${u.item.nameAr} (${u.code})`, amount: total }], by: actor.id })
    await tx.invUnit.update({ where: { id: u.id }, data: { dueBackAt: due } })
    await tx.invMove.create({ data: { ...base, kind: 'RENT', fromType: 'STUDENT', fromId: a.studentId, invoiceId: inv.id, cost: new Prisma.Decimal(total), note: `تمديد ${months} شهر` } })
    await tx.invRentAsk.update({ where: { id: a.id }, data: { invoiceId: inv.id } })
    return { invoiceId: inv.id, due, item: u.item.nameAr }
  })
  if (out.invoiceId) try { await (await import('@/lib/wallet/engine')).autoPay(a.studentId, { userId: actor.id, preferInvoiceId: out.invoiceId }) } catch { /* paid later the usual way */ }
  try {
    const { notifyFamilies } = await import('@/lib/notifications/events')
    const day = (l: string) => out.due?.toLocaleDateString(l, { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' })
    await notifyFamilies([a.studentId], 'KIT_RENT', () => ({
      title: v.yes ? (a.kind === 'EXTEND' ? 'The kit stays with you longer' : 'We are getting the missing part ready') : 'About your kit request',
      message: v.yes ? (a.kind === 'EXTEND' ? `Give it back by ${day('en-GB')}` : v.answer || out.item) : v.answer,
      titleAr: v.yes ? (a.kind === 'EXTEND' ? 'مدّينا لك الكيت' : 'بنجهّز لك القطعة الناقصة') : 'بخصوص طلب الكيت',
      messageAr: v.yes ? (a.kind === 'EXTEND' ? `${out.item}: يرجع لحد ${day('ar-EG-u-nu-latn')}` : v.answer || out.item) : v.answer, relatedId: a.id,
    }))
  } catch { /* a message never breaks the answer */ }
  return { status: v.yes ? 'DONE' : 'REFUSED', invoiceId: out.invoiceId, dueBackAt: out.due }
}
