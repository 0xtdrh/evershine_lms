/**
 * S2591 (owner 26/12): brothers and sisters booked together. The discount belongs to the second one whatever order the seats were given in,
 * so when a seat is given or let go, the UNPAID booking invoices of the others are put right (never one with a payment, a receipt waiting,
 * or a discount somebody typed by hand).
 */
import { prisma } from '@/lib/prisma'
import { getDiscountRules, reapplyDiscountsToInvoice, siblingDiscountApplies } from '@/lib/discounts/engine'
import { notifyUsers } from '@/lib/notifications/events'

export async function refreshSiblingBookings(studentId: string, actorId: string): Promise<number> {
  const types = (await prisma.discountType.findMany({ where: { kind: 'SIBLING', isActive: true, autoApply: true }, select: { id: true } })).map((t) => t.id)
  if (!types.length) return 0
  const me = await prisma.student.findUnique({ where: { id: studentId }, select: { guardians: { select: { students: { select: { id: true } } } } } })
  const kin = [...new Set((me?.guardians ?? []).flatMap((g) => g.students.map((s) => s.id)))].filter((id) => id !== studentId)
  if (!kin.length) return 0
  const held = await prisma.courseBooking.findMany({ where: { studentId: { in: kin }, status: 'HOLD', invoiceId: { not: null }, OR: [{ holdUntil: null }, { holdUntil: { gt: new Date() } }] /* one that ends in this same sweep is left alone */ }, select: { id: true, studentId: true, guardianId: true, invoiceId: true } })
  const rules = held.length ? await getDiscountRules() : null
  let n = 0
  for (const b of held) {
    const inv = await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId! }, select: { id: true, challanNumber: true, status: true, paidAmount: true, discount: true, totalAmount: true, proofStatus: true } })
    if (!inv || !['ISSUED', 'OVERDUE'].includes(inv.status) || Number(inv.paidAmount) > 0 || inv.proofStatus === 'PENDING') continue
    const lines = await prisma.invoiceDiscount.findMany({ where: { invoiceId: inv.id }, select: { discountTypeId: true, amount: true } })
    if (Math.abs(lines.reduce((s, l) => s + Number(l.amount), 0) - Number(inv.discount)) > 0.01) continue
    if (lines.some((l) => types.includes(l.discountTypeId)) === (await siblingDiscountApplies(prisma as never, b.studentId!, rules!.siblingAppliesTo))) continue
    const out = await reapplyDiscountsToInvoice(inv.id, actorId)
    if (!out.ok || out.totalAmount === Number(inv.totalAmount)) continue
    n++
    const g = await prisma.guardian.findUnique({ where: { id: b.guardianId }, select: { userId: true } }), up = out.totalAmount > Number(inv.totalAmount)
    await notifyUsers([g?.userId], 'BOOKING_UPDATE', {
      title: up ? 'The siblings discount was taken off' : 'Siblings discount added', message: `Invoice ${inv.challanNumber} is now ${out.totalAmount} EGP.${up ? ' The other booking has ended.' : ''}`,
      titleAr: up ? 'خصم الإخوات اتشال' : 'خصم الإخوات نزل', messageAr: `الفاتورة ${inv.challanNumber} بقت ${out.totalAmount} ج.م.${up ? ' علشان الحجز التاني انتهى.' : ''}`, relatedId: b.id,
    })
  }
  return n
}
