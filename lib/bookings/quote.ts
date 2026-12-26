/**
 * S2501 (owner 25/12): the price the family saw when it booked stays its price for N days (register settings, 14 by default), also when
 * the group / course price goes up meanwhile. A lower price is always given. Only for the group that was booked: another group = its own price.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSetting } from '@/lib/settings/app-settings'
import { mergeSettings, type RegisterSettings } from '@/lib/register/settings'

const DAY = 86_400_000
export const priceHoldDays = async () => mergeSettings(await getSetting<Partial<RegisterSettings>>('register.settings', {})).priceHoldDays
/** Until when the price of a booking made at `at` is kept (null = not kept). */
export const heldUntil = (at: Date, days: number) => (days > 0 ? new Date(at.getTime() + days * DAY) : null)

/** Pure: what is billed. */
export function priceToBill(now: number, quoted: number | null, bookedAt: Date | null, days: number, today = new Date()): number {
  const until = bookedAt && heldUntil(bookedAt, days)
  return quoted !== null && until && until > today ? Math.min(now, quoted) : now
}

/** The price of a group for one student: his booking's, while it is kept. */
export async function bookedPrice(studentId: string, groupId: string, now: number): Promise<number> {
  const b = await prisma.courseBooking.findFirst({
    where: { studentId, classSectionId: groupId, quotedPrice: { not: null }, status: { in: ['REVIEW', 'HOLD', 'WAITING', 'CONFIRMED'] } },
    orderBy: { createdAt: 'desc' }, select: { quotedPrice: true, createdAt: true },
  })
  return b ? priceToBill(now, Number(b.quotedPrice), b.createdAt, await priceHoldDays()) : now
}

/** The booking goes to another group: the old group's price no longer counts. */
export const forgetQuote = (where: Prisma.CourseBookingWhereInput, newGroupId: string | null) =>
  prisma.courseBooking.updateMany({ where: { ...where, quotedPrice: { not: null }, ...(newGroupId && { NOT: { classSectionId: newGroupId } }) }, data: { quotedPrice: null } })
