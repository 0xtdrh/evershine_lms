/**
 * Events batch 5 — what a booking needs after it is made: the parent's yes for a trip (a seat that came from the waiting list or
 * the desk), and the tools box of an online event (S1200): to send → sent → arrived, the family is told.
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import type { Who } from '@/lib/places/server'
import { EventsError, bookingView, eventFor, shipOf } from './engine'
import { SHIP_STATES, tripOf } from './special-rules'

const permissionSchema = z.object({ name: z.string().trim().max(120).nullish(), emergency: z.string().trim().min(8).max(20) })
async function keepPermission(b: { id: string; contactName: string }, input: unknown) {
  const v = permissionSchema.parse(input)
  const { canonicalPhone } = await import('@/lib/accounts/engine')
  const emergency = canonicalPhone(v.emergency)
  if (!emergency) throw new EventsError('PHONE', 'The emergency number is not right · رقم الطوارئ مش صح')
  await prisma.eventBooking.update({ where: { id: b.id }, data: { permissionAt: new Date(), permissionBy: (v.name || b.contactName).slice(0, 120), emergency } })
}
const tripBooking = async (id: string) => {
  const b = await prisma.eventBooking.findUnique({ where: { id }, include: { event: { select: { kind: true, trip: true } } } })
  if (!b || b.status === 'CANCELLED' || !tripOf(b.event)?.permission) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  return b
}

export async function familyPermission(guardianId: string, bookingId: string, input: unknown) {
  const b = await tripBooking(bookingId)
  if (b.guardianId !== guardianId) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  if (b.permissionAt) throw new EventsError('DONE', 'Approved already · اتوافق عليها قبل كده', 409)
  await keepPermission(b, { ...(input as object), name: null })
  return bookingView(bookingId)
}

export async function staffExtras(user: Who, bookingId: string, input: unknown) {
  const v = z.object({ permission: permissionSchema.optional(), shipping: z.object({ state: z.enum(SHIP_STATES), ref: z.string().trim().max(80).nullish() }).optional() }).parse(input)
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { id: true, eventId: true, status: true, guardianId: true, contactName: true, shipping: true } })
  if (!b || b.status === 'CANCELLED') throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const e = await eventFor(user, b.eventId)
  if (v.permission) await keepPermission(await tripBooking(bookingId), v.permission)
  if (v.shipping) {
    const old = shipOf(b.shipping)
    if (!old) throw new EventsError('NO_BOX', 'This booking has no box · الحجز ده مالهوش شنطة', 409)
    if (b.status !== 'CONFIRMED') throw new EventsError('WAITING', 'The seat is not confirmed yet · المكان لسه ماتأكدش', 409)
    const next = { ...old, state: v.shipping.state, ref: v.shipping.ref ?? old.ref ?? null, at: new Date().toISOString() }
    await prisma.eventBooking.update({ where: { id: bookingId }, data: { shipping: next as never } })
    if (next.state === 'SENT' && old.state === 'TO_SEND' && b.guardianId) {
      const { notifyGuardian } = await import('@/lib/notifications/events')
      const ref = next.ref ? ` (${next.ref})` : ''
      await notifyGuardian(b.guardianId, 'EVENT_UPDATE', { title: `Your tools box is on the way: ${e.titleEn}`, titleAr: `شنطة الأدوات في الطريق: ${e.titleAr}`, message: `It goes to: ${next.address}${ref}`, messageAr: `رايحة على: ${next.address}${ref}`, relatedId: e.id })
    }
  }
  return { ok: true }
}

/** Today: boxes not sent yet, for events in the coming 7 days. */
export async function boxesToSend(campusIds: string[] | null, today: string) {
  const last = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const rows = await prisma.eventBooking.findMany({
    where: { status: 'CONFIRMED', event: { status: 'PUBLISHED', placeKind: 'ONLINE', days: { some: { date: { gte: today, lte: last } } }, ...(campusIds ? { OR: [{ campusId: null }, { campusId: { in: campusIds } }] } : {}) } },
    select: { shipping: true },
  })
  return rows.filter((r) => shipOf(r.shipping)?.state === 'TO_SEND').length
}
