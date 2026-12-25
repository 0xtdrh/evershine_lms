/**
 * Batch B (owner 5/12) — one invoice for the family (server). Pure rules: ./rules.ts.
 *  - familySheet: every open invoice of the guardian's children on one sheet (+ the instalment parts), totals.
 *  - payFamily: staff take one amount; it is split over the invoices (oldest first) and EACH part goes through
 *    recordPayment (its own receipt, wallet-first, month lock …). The payments share one reference «FAM-…» kept in
 *    FeePayment.transactionId, so the family receipt lists them together (/receipts/family/<ref>).
 * The family sees the same sheet on their home page (owner 5/12: visible to parents too).
 */
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { repeatedSince } from '@/lib/http/repeat'
import { recordPayment } from '@/lib/fees/record-payment'
import { scheduleStatus } from '@/lib/installments/rules'
import { allocate, familyTotals } from './rules'

export class FamilyInvoiceError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const r2 = (n: number) => Math.round(n * 100) / 100

/** The guardian (family) + children; `studentIds` limits it to children the viewer may see (staff places). */
export async function familySheet(guardianId: string, opts: { canSeeStudent?: (id: string) => Promise<boolean> } = {}) {
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { id: true, phoneNumber: true, firstName: true, lastName: true, students: { where: { isActive: true }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } } } }) as unknown as
    { id: string; phoneNumber: string; firstName: string | null; lastName: string | null; students: { id: string; firstName: string; lastName: string; registrationNumber: string | null }[] } | null
  if (!g) throw new FamilyInvoiceError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const kids = []
  for (const s of g.students) if (!opts.canSeeStudent || (await opts.canSeeStudent(s.id))) kids.push(s)
  const invoices = await prisma.feeInvoice.findMany({
    where: { studentId: { in: kids.map((k) => k.id).concat('-') }, status: { in: OPEN as never[] } },
    orderBy: { dueDate: 'asc' },
    select: { id: true, challanNumber: true, studentId: true, month: true, dueDate: true, totalAmount: true, paidAmount: true, classSectionId: true, classSection: { select: { className: true, installmentsAllowed: true } } },
  })
  const parts = await prisma.invoiceInstallment.findMany({ where: { invoiceId: { in: invoices.map((i) => i.id).concat('-') } }, orderBy: { n: 'asc' } })
  const today = cairoToday()
  const rows = invoices.map((i) => {
    const mine = parts.filter((p) => p.invoiceId === i.id).map((p) => ({ n: p.n, amount: Number(p.amount), dueDate: ymd(p.dueDate) }))
    const st = mine.length ? scheduleStatus(mine, Number(i.paidAmount), today, 3, Number(i.totalAmount)) : null
    const kid = kids.find((k) => k.id === i.studentId)!
    return {
      id: i.id, number: i.challanNumber, student: `${kid.firstName} ${kid.lastName}`.trim(), studentId: kid.id, label: i.month,
      group: i.classSection?.className ?? null, dueDate: ymd(i.dueDate), total: Number(i.totalAmount), paid: Number(i.paidAmount),
      remaining: r2(Number(i.totalAmount) - Number(i.paidAmount)), partialOk: !i.classSectionId || !!i.classSection?.installmentsAllowed,
      parts: st?.parts ?? null, lateAmount: st ? st.lateAmount : undefined,
    }
  })
  return {
    family: { id: g.id, name: `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim(), phone: g.phoneNumber, children: kids.map((k) => ({ id: k.id, name: `${k.firstName} ${k.lastName}`.trim(), reg: k.registrationNumber })) },
    today, invoices: rows, totals: familyTotals(rows, today),
  }
}

/** Staff take one amount for the family; each share is a normal payment with its own receipt. */
export async function payFamily(guardianId: string, v: { amount: number; method: string; receivedBy: string; remarks?: string | null }, canSeeStudent: (id: string) => Promise<boolean>) {
  // sent again after the internet was cut: the family payment that was saved the first time is the answer
  const since = await repeatedSince()
  const saved = since ? await prisma.feePayment.findMany({ where: { receivedBy: v.receivedBy, source: 'STAFF', status: 'COMPLETED', paymentMethod: v.method, createdAt: { gte: since }, transactionId: { startsWith: 'FAM-' }, student: { guardians: { some: { id: guardianId } } } }, orderBy: { createdAt: 'asc' } }) : []
  for (const ref of new Set(saved.map((p) => p.transactionId!))) {
    const mine = saved.filter((p) => p.transactionId === ref), paid = r2(mine.reduce((a, p) => a + Number(p.amount), 0))
    if (paid === r2(v.amount)) return { ref, paid, notPaid: 0, payments: mine.map((p) => ({ invoiceId: p.invoiceId, amount: Number(p.amount), receiptNumber: p.receiptNumber!, paymentId: p.id })) }
  }
  const sheet = await familySheet(guardianId, { canSeeStudent })
  if (!sheet.invoices.length) throw new FamilyInvoiceError('NOTHING_DUE', 'Nothing to pay · مفيش حاجة مطلوبة', 409)
  const amount = r2(v.amount)
  if (amount > sheet.totals.open + 0.009) throw new FamilyInvoiceError('OVERPAY', `More than what is due (${sheet.totals.open}) · أكتر من المطلوب (${sheet.totals.open})`)
  const plan = allocate(sheet.invoices, amount)
  if (!plan.length) throw new FamilyInvoiceError('NO_SPLIT', 'This amount cannot pay any invoice in full (no instalments allowed) · المبلغ ده مش بيكمّل أي فاتورة (التقسيط مش مسموح)')
  const ref = `FAM-${cairoToday().replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`
  const done: { invoiceId: string; amount: number; receiptNumber: string; paymentId: string }[] = []
  for (const p of plan) {
    const r = await recordPayment({ invoiceId: p.id, amount: p.amount, method: v.method, source: 'STAFF', receivedBy: v.receivedBy, transactionId: ref, remarks: v.remarks ? `${v.remarks} · family payment` : 'Family payment · دفعة للعيلة' })
    if (!r.ok) {
      const f = r as { code: string; message: string }
      if (!done.length) throw new FamilyInvoiceError(f.code, f.message)
      break // the payments already recorded stay (each is complete on its own); the rest is shown as not paid
    }
    done.push({ invoiceId: p.id, amount: r.amount, receiptNumber: r.receiptNumber, paymentId: r.payment.id })
  }
  const paid = r2(done.reduce((a, d) => a + d.amount, 0))
  return { ref, paid, notPaid: r2(amount - paid), payments: done }
}

/** The family receipt: the payments of one family reference. */
export async function familyReceipt(ref: string) {
  const pays = await prisma.feePayment.findMany({
    where: { transactionId: ref, status: 'COMPLETED' }, // hunt 18/12: a voided line is not money received
    orderBy: { createdAt: 'asc' },
    select: { id: true, amount: true, receiptNumber: true, paymentMethod: true, paymentDate: true, invoice: { select: { challanNumber: true, month: true, studentId: true, student: { select: { firstName: true, lastName: true, guardians: { select: { id: true } } } } } } },
  }) as unknown as { id: string; amount: unknown; receiptNumber: string | null; paymentMethod: string; paymentDate: Date; invoice: { challanNumber: string; month: string; studentId: string; student: { firstName: string; lastName: string; guardians: { id: string }[] } } }[]
  if (!pays.length) return null
  return {
    ref, date: pays[0].paymentDate.toISOString(), method: pays[0].paymentMethod, total: r2(pays.reduce((a, p) => a + Number(p.amount), 0)),
    guardianIds: [...new Set(pays.flatMap((p) => p.invoice.student.guardians.map((g) => g.id)))],
    studentIds: [...new Set(pays.map((p) => p.invoice.studentId))],
    lines: pays.map((p) => ({ id: p.id, receipt: p.receiptNumber, invoice: p.invoice.challanNumber, label: p.invoice.month, student: `${p.invoice.student.firstName} ${p.invoice.student.lastName}`.trim(), amount: Number(p.amount) })),
  }
}
