/**
 * S1402 / S1403 (owner 20/12): the events pass and the gift ticket. Rules: ./pass-rules.ts.
 * A pass / gift is paid by its own invoice (on the family's first child, notes EVENT_PASS:<id>; the wallet pays it first when it
 * can). It works once that invoice is paid. book() takes `passId`; cancelBookingRow() gives the uses back; eventIncome() counts
 * each use at the pass's unit value. The daily sweep ends passes past their day and reminds a week before.
 */
import { createHash, randomBytes } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { EventsError, eventInvoice, guardianById, lastDay, rawEventFor, studentOf } from './engine'
import { addMonths, buySchema, cleanPassSettings, giftSchema, passPaid, passProblem, passSettingsSchema, r2, sellable, unitOf } from './pass-rules'

const KEY = 'events.passes'
const num = (v: unknown) => Number(v ?? 0)
const hash = (t: string) => createHash('sha256').update(t).digest('hex')

export async function passSettings() { return cleanPassSettings(await getSetting(KEY, null)) }
export async function savePassSettings(input: unknown, userId: string) {
  const v = passSettingsSchema.parse(input)
  await setSetting(KEY, v, userId)
  return v
}

/**
 * The invoice is paid → the pass works. Called lazily wherever passes are read. Night 25/12: the other way too — a receipt
 * cancelled or money given back closes the pass (it kept booking events with nothing paid).
 */
async function refresh(ids: string[]) {
  const rows = await prisma.eventPass.findMany({ where: { id: { in: ids }, status: { in: ['WAITING', 'ACTIVE'] }, invoiceId: { not: null } }, select: { id: true, invoiceId: true, status: true } })
  if (!rows.length) return
  const invoices = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: rows.map((w) => w.invoiceId!) } }, select: { id: true, status: true, paidAmount: true, refundedAmount: true } })).map((i) => [i.id, i]))
  for (const w of rows) {
    const i = invoices.get(w.invoiceId!)
    const should = i && passPaid({ status: i.status, paid: num(i.paidAmount), refunded: num(i.refundedAmount) }) ? 'ACTIVE' : 'WAITING'
    if (should !== w.status) await prisma.eventPass.updateMany({ where: { id: w.id, status: w.status }, data: { status: should } })
  }
}

/** Which child of the family carries the invoice: the first one who is a student, else the first one (made a student). */
async function payingStudent(guardianId: string) {
  const g = await guardianById(guardianId)
  if (!g) throw new EventsError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(guardianId)
  const own = fam.find((p) => p.studentId)?.studentId
  if (own) return { guardian: g, studentId: own }
  const first = fam[0]
  const made = first ? await studentOf(g, (p) => p === first || (p.memberId != null && p.memberId === first.memberId), { campusId: null, placeKind: 'BRANCH' }) : null
  if (!made) throw new EventsError('NO_CHILD', 'Add a child to the family first · ضيف طفل في العيلة الأول', 409)
  return { guardian: g, studentId: made }
}

async function invoiceFor(passId: string, studentId: string, userId: string, title: string, amount: number) {
  const inv = await eventInvoice({
    studentId, event: { id: passId, titleAr: title }, userId, items: [{ description: title, amount }],
    taken: async (tx) => !!(await tx.eventPass.findUnique({ where: { id: passId }, select: { invoiceId: true } }))?.invoiceId,
    keep: (tx, invoiceId) => tx.eventPass.update({ where: { id: passId }, data: { invoiceId } }),
  })
  if (inv) {
    await prisma.feeInvoice.update({ where: { id: inv }, data: { notes: `EVENT_PASS:${passId}`, month: title.slice(0, 190) } }).catch(() => null)
    try { await (await import('@/lib/wallet/engine')).autoPay(studentId, { userId, preferInvoiceId: inv, exact: true }) } catch (err) { console.warn('[EVENT_PASS_AUTOPAY]', err) }
  }
  await refresh([passId])
  return inv
}

/** S1402: the family buys a pass. */
export async function buyPass(guardianId: string, userId: string, input: unknown) {
  const v = buySchema.parse(input)
  const pack = (await passSettings()).packs.find((p) => p.key === v.packKey)
  if (!pack || !sellable(pack)) throw new EventsError('NOT_FOUND', 'This pass is not sold now · الكارنيه ده مش متاح دلوقتي', 404)
  const { studentId } = await payingStudent(guardianId)
  const p = await prisma.eventPass.create({ data: {
    kind: 'PASS', ownerGuardianId: guardianId, holderGuardianId: guardianId, packKey: pack.key, nameAr: pack.ar, nameEn: pack.en || pack.ar, count: pack.count,
    price: pack.price, maxTicket: pack.maxTicket ?? null, validUntil: addMonths(cairoToday(), pack.months), createdById: userId,
  } })
  const inv = await invoiceFor(p.id, studentId, userId, `${pack.ar} · ${pack.en || 'Events pass'}`, pack.price)
  return { id: p.id, invoiceId: inv, ...(await passView(p.id)) }
}

/** S1403: a gift ticket for another family's child: one seat of one public event, at its highest child price. */
export async function buyGift(guardianId: string, userId: string, input: unknown, origin: string) {
  if (!(await passSettings()).gifts) throw new EventsError('OFF', 'Gift tickets are off · تذاكر الهدية مقفولة', 409)
  const v = giftSchema.parse(input)
  const e = await rawEventFor(v.eventId)
  if (!e || e.status !== 'PUBLISHED' || e.inviteOnly || e.host || !e.showPortal) throw new EventsError('NOT_FOUND', 'Event not found · الفعالية مش موجودة', 404)
  if (lastDay(e).date < cairoToday()) throw new EventsError('CLOSED', 'The event has passed · الفعالية عدّت', 409)
  const price = Math.max(0, ...e.prices.filter((x) => x.who === 'CHILD' && x.unit === 'ALL').map((x) => num(x.amount)))
  if (!(price > 0)) throw new EventsError('FREE', 'This event is free: send its link instead · الفعالية دي ببلاش: ابعت لينكها بدل الهدية', 409)
  const { studentId } = await payingStudent(guardianId)
  const token = randomBytes(18).toString('base64url')
  const p = await prisma.eventPass.create({ data: {
    kind: 'GIFT', ownerGuardianId: guardianId, eventId: e.id, nameAr: `تذكرة هدية: ${e.titleAr}`.slice(0, 120), nameEn: `Gift ticket: ${e.titleEn}`.slice(0, 120), count: 1, price,
    maxTicket: price, validUntil: lastDay(e).date, tokenHash: hash(token), forName: v.forName, message: v.message || null, createdById: userId,
  } })
  const inv = await invoiceFor(p.id, studentId, userId, `تذكرة هدية · Gift ticket: ${e.titleAr}`, price)
  return { id: p.id, invoiceId: inv, link: `${origin}/e/gift/${token}`, ...(await passView(p.id)) }
}

async function passView(id: string) {
  const p = await prisma.eventPass.findUniqueOrThrow({ where: { id } })
  return { status: p.status, left: p.count - p.used, validUntil: p.validUntil }
}

/** The family's passes and the gifts it bought or got. */
export async function familyPasses(guardianId: string) {
  const rows = await prisma.eventPass.findMany({ where: { OR: [{ ownerGuardianId: guardianId }, { holderGuardianId: guardianId }], status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, take: 30 })
  await refresh(rows.map((r) => r.id))
  const fresh = await prisma.eventPass.findMany({ where: { id: { in: rows.map((r) => r.id) } }, orderBy: { createdAt: 'desc' } })
  const events = new Map((await prisma.event.findMany({ where: { id: { in: fresh.map((r) => r.eventId).filter((x): x is string => !!x) } }, select: { id: true, titleEn: true, titleAr: true, slug: true } })).map((e) => [e.id, e]))
  const s = await passSettings()
  return {
    passes: fresh.map((p) => ({
      id: p.id, kind: p.kind, name: { en: p.nameEn, ar: p.nameAr }, count: p.count, used: p.used, left: p.count - p.used, price: num(p.price), maxTicket: p.maxTicket == null ? null : num(p.maxTicket),
      validUntil: p.validUntil, status: p.status, invoiceId: p.ownerGuardianId === guardianId ? p.invoiceId : null, mine: p.holderGuardianId === guardianId,
      gift: p.kind === 'GIFT' ? { forName: p.forName, claimed: !!p.claimedAt, given: p.ownerGuardianId === guardianId, event: p.eventId ? events.get(p.eventId) ?? null : null } : null,
    })),
    packs: s.packs.filter(sellable).map((p) => ({ key: p.key, name: { en: p.en || p.ar, ar: p.ar }, count: p.count, price: p.price, months: p.months, maxTicket: p.maxTicket ?? null, perEvent: unitOf({ price: p.price ?? 0, count: p.count ?? 0 }) })),
    gifts: s.gifts,
  }
}

/** A gift's public page: what it is (no price, no mobile, the giver's first name only). */
export async function giftByToken(token: string) {
  const p = token.length >= 10 ? await prisma.eventPass.findUnique({ where: { tokenHash: hash(token) } }) : null
  if (!p || p.kind !== 'GIFT' || p.status === 'CANCELLED') throw new EventsError('NOT_FOUND', 'Gift not found · الهدية مش موجودة', 404)
  await refresh([p.id])
  const fresh = await prisma.eventPass.findUniqueOrThrow({ where: { id: p.id } })
  const e = fresh.eventId ? await rawEventFor(fresh.eventId) : null
  const giver = await prisma.guardian.findUnique({ where: { id: p.ownerGuardianId }, select: { firstName: true } })
  return {
    pass: fresh, state: fresh.used >= fresh.count ? 'USED' : fresh.status === 'WAITING' ? 'WAITING' : fresh.validUntil < cairoToday() || fresh.status === 'EXPIRED' ? 'ENDED' : fresh.claimedAt ? 'CLAIMED' : 'READY',
    view: { forName: fresh.forName, message: fresh.message, from: giver?.firstName ?? null, event: e ? { title: { en: e.titleEn, ar: e.titleAr }, slug: e.slug, day: e.days[0]?.date ?? null, start: e.days[0]?.start ?? null } : null },
  }
}

/** The other family opens the link signed in: the gift becomes its own (once; the giver cannot take it). */
export async function claimGift(token: string, guardianId: string) {
  const g = await giftByToken(token)
  if (g.pass.ownerGuardianId === guardianId) throw new EventsError('OWN', 'This is the gift you gave: send the link to the other family · دي الهدية اللي انت بعتها: ابعت اللينك للعيلة التانية', 409)
  if (g.state === 'WAITING') throw new EventsError('WAITING', 'The gift is not paid yet · الهدية لسه ماتدفعتش', 409)
  if (g.state !== 'READY' && !(g.state === 'CLAIMED' && g.pass.holderGuardianId === guardianId)) throw new EventsError('TAKEN', 'This gift was used already · الهدية دي اتاخدت', 409)
  const n = await prisma.eventPass.updateMany({ where: { id: g.pass.id, OR: [{ holderGuardianId: null }, { holderGuardianId: guardianId }] }, data: { holderGuardianId: guardianId, claimedAt: g.pass.claimedAt ?? new Date() } })
  if (!n.count) throw new EventsError('TAKEN', 'This gift was used already · الهدية دي اتاخدت', 409)
  return { passId: g.pass.id, eventId: g.pass.eventId }
}

// ── used by book() / cancel / the event's money ─────────────────────────────

/** Checks the pass for this family and event; the uses are taken inside the booking's transaction by takeUses(). */
export async function passFor(passId: string, guardianId: string, eventId: string) {
  await refresh([passId])
  const p = await prisma.eventPass.findUnique({ where: { id: passId } })
  if (!p || p.holderGuardianId !== guardianId) throw new EventsError('NOT_FOUND', 'Pass not found · الكارنيه مش موجود', 404)
  const bad = passProblem({ ...p, maxTicket: p.maxTicket == null ? null : num(p.maxTicket) }, { id: eventId }, cairoToday())
  if (bad) throw new EventsError('PASS', `${bad.en} · ${bad.ar}`, 409)
  return { id: p.id, left: p.count - p.used, maxTicket: p.maxTicket == null ? null : num(p.maxTicket) }
}
/** Two bookings at the same moment never take more than is left. */
export async function takeUses(tx: Prisma.TransactionClient, passId: string, uses: number) {
  if (uses <= 0) return
  const n = await tx.$executeRaw`UPDATE EventPass SET used = used + ${uses}, status = IF(used >= count, 'USED', status) WHERE id = ${passId} AND status = 'ACTIVE' AND used + ${uses} <= count`
  if (!n) throw new EventsError('PASS', 'Nothing is left on the pass · مفيش حاجة فاضلة في الكارنيه', 409)
}
/** A cancelled booking gives its uses back (while the pass has not ended). */
export async function giveBack(bookingId: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { passId: true, passUses: true } })
  if (!b?.passId || !b.passUses) return
  // night 25/12: one statement, so two bookings cancelled at the same moment both give their uses back
  const won = await prisma.eventBooking.updateMany({ where: { id: bookingId, passUses: b.passUses }, data: { passUses: 0 } })
  if (!won.count) return
  await prisma.$executeRaw`UPDATE EventPass SET used = GREATEST(0, used - ${b.passUses}), status = IF(status = 'USED' AND used < count, 'ACTIVE', status) WHERE id = ${b.passId}`
}
/** The event's income from passes: each use at its pass's value. */
export async function passIncome(eventId: string) {
  const rows = await prisma.eventBooking.findMany({ where: { eventId, status: { not: 'CANCELLED' }, passId: { not: null }, passUses: { gt: 0 } }, select: { passId: true, passUses: true } })
  if (!rows.length) return 0
  const passes = new Map((await prisma.eventPass.findMany({ where: { id: { in: rows.map((r) => r.passId!) } }, select: { id: true, price: true, count: true } })).map((p) => [p.id, unitOf({ price: num(p.price), count: p.count })]))
  return r2(rows.reduce((s, r) => s + (passes.get(r.passId!) ?? 0) * r.passUses, 0))
}

/** Daily: a pass past its day ends; a week before, a family with uses left is told once. */
export async function passSweep() {
  const today = cairoToday()
  const ended = await prisma.eventPass.updateMany({ where: { status: { in: ['ACTIVE', 'WAITING'] }, validUntil: { lt: today } }, data: { status: 'EXPIRED' } })
  const soon = new Date(`${today}T12:00:00Z`); soon.setUTCDate(soon.getUTCDate() + 7)
  const rows = await prisma.eventPass.findMany({ where: { kind: 'PASS', status: 'ACTIVE', remindedAt: null, validUntil: { lte: soon.toISOString().slice(0, 10) } }, take: 200 })
  const { notifyGuardian } = await import('@/lib/notifications/events')
  let told = 0
  for (const p of rows) {
    if (!p.holderGuardianId || p.used >= p.count) continue
    const left = p.count - p.used, day = p.validUntil.split('-').reverse().join('/')
    await notifyGuardian(p.holderGuardianId, 'EVENT_UPDATE', { title: `${left} events left on your pass`, message: `It ends on ${day}. Book from the events page.`, titleAr: `فاضل ${left} فعالية في الكارنيه`, messageAr: `بينتهي يوم ${day}. احجز من صفحة الفعاليات.` })
    await prisma.eventPass.update({ where: { id: p.id }, data: { remindedAt: new Date() } })
    told++
  }
  return { ended: ended.count, told }
}
