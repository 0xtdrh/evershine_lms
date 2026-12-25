/**
 * Batch B (owner 5/12) — instalments with a schedule (server). Pure rules: ./rules.ts.
 * Rows: InvoiceInstallment (one per part; what is paid is worked out from FeeInvoice.paidAmount, so the payment code
 * (recordPayment) is untouched). Made when an invoice of a group that allows instalments is created (createCycleInvoice),
 * and by the daily job for any open invoice of such a group that has none yet.
 */
import { prisma } from '@/lib/prisma'
import { quietly } from '@/lib/errors/quiet'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday, arDay } from '@/lib/dates/cairo'
import { notifyFamilies } from '@/lib/notifications/events'
import { buildSchedule, checkEdited, DEFAULT_PLANS, partsToRemind, planFor, plansSettingsSchema, scheduleStatus, type PlansSettings, type SchedulePart } from './rules'

export class InstallmentError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const KEY = 'installments.plans'
export async function installmentSettings(): Promise<PlansSettings> {
  return plansSettingsSchema.catch(DEFAULT_PLANS).parse(await getSetting(KEY, DEFAULT_PLANS))
}
export async function saveInstallmentSettings(userId: string, v: Partial<PlansSettings>) {
  const next = plansSettingsSchema.parse({ ...(await installmentSettings()), ...v })
  await setSetting(KEY, next, userId)
  return next
}

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']

type Inv = { id: string; totalAmount: unknown; paidAmount: unknown; refundedAmount: unknown; status: string; dueDate: Date; classSectionId: string | null; levelId: string | null }
const invSelect = { id: true, totalAmount: true, paidAmount: true, refundedAmount: true, status: true, dueDate: true, classSectionId: true, levelId: true } as const

/** Makes the schedule of an open invoice of a group that allows instalments (once). Never throws. */
export async function ensureSchedule(invoiceId: string): Promise<boolean> {
  try {
    if (await prisma.invoiceInstallment.count({ where: { invoiceId } })) return false
    const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: invSelect }) as Inv | null
    if (!inv || !inv.classSectionId || !OPEN.includes(inv.status) || Number(inv.totalAmount) <= 0) return false
    const g = await prisma.classSection.findUnique({ where: { id: inv.classSectionId }, select: { installmentsAllowed: true, currentCycleStartDate: true, startDate: true, expectedEndDate: true, levelId: true } })
    if (!g?.installmentsAllowed) return false
    const s = await installmentSettings()
    const { plan } = planFor(s, { groupId: inv.classSectionId, levelId: inv.levelId ?? g.levelId })
    const start = ymd(g.currentCycleStartDate ?? g.startDate) ?? ymd(inv.dueDate)!
    const parts = buildSchedule(Number(inv.totalAmount), plan, start < ymd(inv.dueDate)! ? ymd(inv.dueDate)! : start, ymd(g.expectedEndDate))
    await prisma.invoiceInstallment.createMany({ data: parts.map((p) => ({ invoiceId, n: p.n, amount: p.amount, dueDate: new Date(`${p.dueDate}T00:00:00Z`) })), skipDuplicates: true })
    await syncDueDate(inv, parts)
    return true
  } catch (e) {
    console.error('[INSTALLMENTS]', invoiceId, e)
    return false
  }
}

/** The invoice's due date follows the next unpaid part (so «late invoices» everywhere keep one meaning). */
async function syncDueDate(inv: Inv, parts: SchedulePart[]) {
  const st = scheduleStatus(parts, Number(inv.paidAmount), cairoToday(), 3, Number(inv.totalAmount))
  const next = st.next?.dueDate
  if (next && next !== ymd(inv.dueDate)) await prisma.feeInvoice.update({ where: { id: inv.id }, data: { dueDate: new Date(`${next}T00:00:00Z`) } }).catch(quietly('instalments → due date', undefined))
}

const partsOf = (rows: { n: number; amount: unknown; dueDate: Date }[]): SchedulePart[] => rows.map((r) => ({ n: r.n, amount: Number(r.amount), dueDate: ymd(r.dueDate)! }))

/** The schedule of an invoice + what is paid of each part (null = not an instalment invoice). */
export async function scheduleOf(invoiceId: string) {
  const rows = await prisma.invoiceInstallment.findMany({ where: { invoiceId }, orderBy: { n: 'asc' } })
  if (!rows.length) return null
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { paidAmount: true, totalAmount: true } })
  const st = scheduleStatus(partsOf(rows), Number(inv?.paidAmount ?? 0), cairoToday(), 3, inv ? Number(inv.totalAmount) : undefined)
  return { total: Number(inv?.totalAmount ?? 0), ...st, cut: st.parts.some((p) => p.state === 'CUT') ? await cutReason(invoiceId) : null }
}

/** S1051 (owner 16/12): why parts of an instalment invoice were taken off — a move to another group (day + group), else the total went down. */
export type CutReason = { why: 'TRANSFER'; day: string; toGroup: string | null } | { why: 'TOTAL' }
async function cutReason(invoiceId: string): Promise<CutReason> {
  const t = await prisma.groupTransfer.findFirst({ where: { oldInvoiceId: invoiceId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, toClassSectionId: true } })
  if (!t) return { why: 'TOTAL' }
  const g = await prisma.classSection.findUnique({ where: { id: t.toClassSectionId }, select: { className: true } })
  return { why: 'TRANSFER', day: cairoToday(t.createdAt), toGroup: g?.className ?? null }
}

/** Staff change one invoice's schedule by hand (fees:update). The parts must add up to the total. */
export async function editSchedule(invoiceId: string, parts: { amount: number; dueDate: string }[], byUserId: string) {
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: invSelect }) as Inv | null
  if (!inv) throw new InstallmentError('NOT_FOUND', 'Invoice not found · الفاتورة مش موجودة', 404)
  if (!OPEN.includes(inv.status)) throw new InstallmentError('CLOSED', 'This invoice is paid or cancelled · الفاتورة دي اتدفعت أو اتلغت', 409)
  const list = parts.map((p, i) => ({ n: i + 1, amount: Math.round(p.amount * 100) / 100, dueDate: p.dueDate }))
  const bad = checkEdited(list, Number(inv.totalAmount))
  if (bad) throw new InstallmentError('INVALID', bad)
  await prisma.$transaction([
    prisma.invoiceInstallment.deleteMany({ where: { invoiceId } }),
    prisma.invoiceInstallment.createMany({ data: list.map((p) => ({ invoiceId, n: p.n, amount: p.amount, dueDate: new Date(`${p.dueDate}T00:00:00Z`), editedById: byUserId })) }),
  ])
  await syncDueDate(inv, list)
  return scheduleOf(invoiceId)
}

/** Daily: schedules for open invoices that have none, due dates follow the next part, reminders before each part. */
export async function installmentsDailyJob() {
  const s = await installmentSettings()
  const today = cairoToday()
  const since = new Date(Date.now() - 120 * 86_400_000)
  const open = await prisma.feeInvoice.findMany({ where: { status: { in: OPEN as never[] }, createdAt: { gte: since }, classSection: { installmentsAllowed: true } } as never, select: invSelect, take: 5000 }) as Inv[]
  let made = 0, reminded = 0
  for (const inv of open) {
    if (await ensureSchedule(inv.id)) made++
    const rows = await prisma.invoiceInstallment.findMany({ where: { invoiceId: inv.id }, orderBy: { n: 'asc' } })
    if (!rows.length) continue
    const parts = partsOf(rows)
    await syncDueDate(inv, parts)
    const st = scheduleStatus(parts, Number(inv.paidAmount), today, s.remindDaysBefore, Number(inv.totalAmount))
    const due = partsToRemind(st.parts, new Set(rows.filter((r) => r.remindedAt).map((r) => r.n)), today, s.remindDaysBefore)
    for (const p of due) {
      const student = await prisma.feeInvoice.findUnique({ where: { id: inv.id }, select: { studentId: true, challanNumber: true } })
      if (!student) continue
      await notifyFamilies([student.studentId], 'INSTALLMENT_DUE', (k) => ({
        title: `Instalment ${p.n} for ${k.firstName}`, titleAr: `القسط ${p.n} لـ ${k.firstName}`,
        message: `${p.left} EGP due on ${p.dueDate} (invoice ${student.challanNumber}).`,
        messageAr: `${p.left} ج.م معاده ${arDay(p.dueDate)} (فاتورة ${student.challanNumber}).`,
        relatedId: inv.id,
      }))
      await prisma.invoiceInstallment.updateMany({ where: { invoiceId: inv.id, n: p.n }, data: { remindedAt: new Date() } })
      reminded++
    }
  }
  return { checked: open.length, made, reminded }
}

/** Open invoices with a part past its date (in the person's places) — the office list behind «your work today». */
export async function lateInstallmentList(invoiceWhere: object = {}) {
  const today = cairoToday()
  const rows = await prisma.invoiceInstallment.findMany({ where: { dueDate: { lt: new Date(`${today}T00:00:00Z`) } }, select: { invoiceId: true }, distinct: ['invoiceId'], take: 5000 })
  if (!rows.length) return []
  const invs = await prisma.feeInvoice.findMany({
    where: { AND: [{ id: { in: rows.map((r) => r.invoiceId) } }, { status: { in: OPEN as never[] } }, invoiceWhere] },
    select: { id: true, challanNumber: true, paidAmount: true, totalAmount: true, studentId: true, student: { select: { firstName: true, lastName: true, guardians: { select: { phoneNumber: true }, take: 1 } } }, classSection: { select: { className: true } } },
  }) as unknown as { id: string; challanNumber: string; paidAmount: unknown; totalAmount: unknown; studentId: string; student: { firstName: string; lastName: string; guardians: { phoneNumber: string }[] }; classSection: { className: string } | null }[]
  const out: { invoiceId: string; number: string; studentId: string; student: string; group: string | null; phone: string | null; lateAmount: number; since: string }[] = []
  for (const inv of invs) {
    const parts = partsOf(await prisma.invoiceInstallment.findMany({ where: { invoiceId: inv.id }, orderBy: { n: 'asc' } }))
    const st = scheduleStatus(parts, Number(inv.paidAmount), today, 3, Number(inv.totalAmount))
    if (!st.latePart) continue
    out.push({ invoiceId: inv.id, number: inv.challanNumber, studentId: inv.studentId, student: `${inv.student.firstName} ${inv.student.lastName}`.trim(), group: inv.classSection?.className ?? null, phone: inv.student.guardians[0]?.phoneNumber ?? null, lateAmount: st.lateAmount, since: st.latePart.dueDate })
  }
  return out.sort((a, b) => a.since.localeCompare(b.since))
}

/** «Your work today»: how many open invoices have a part past its date. */
export async function lateInstallments(invoiceWhere: object = {}): Promise<number> {
  return (await lateInstallmentList(invoiceWhere)).length
}
