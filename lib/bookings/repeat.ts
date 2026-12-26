/**
 * S2612 (owner 26/12): a family that keeps booking the same group without paying holds the seat for nothing. When a booking of this group
 * ended unpaid (its time ran out, or the family cancelled it) in the last N days, the next one waits for a staff member's yes.
 * N = accounts.settings.repeatDays (7; 0 = off). A booking the staff ended themselves does not count.
 */
import { prisma } from '@/lib/prisma'

export const REPEAT_REASON = 'REPEAT_BOOKING'
export const FAMILY_CANCELLED = 'Cancelled by the family · العيلة لغت الحجز'

export async function endedUnpaid(i: { guardianId: string; studentId: string | null; groupId: string; days: number }): Promise<boolean> {
  if (!i.days) return false
  const rows = await prisma.courseBooking.findMany({
    where: {
      classSectionId: i.groupId, decidedAt: { gte: new Date(Date.now() - i.days * 86_400_000) }, invoiceId: { not: null },
      AND: [{ OR: [{ guardianId: i.guardianId }, ...(i.studentId ? [{ studentId: i.studentId }] : [])] }, { OR: [{ status: 'EXPIRED' }, { status: 'CANCELLED', reason: FAMILY_CANCELLED }] }],
    },
    select: { invoiceId: true },
  })
  return rows.length > 0 && (await prisma.feeInvoice.count({ where: { id: { in: rows.map((r) => r.invoiceId!) }, paidAmount: 0 } })) > 0
}
