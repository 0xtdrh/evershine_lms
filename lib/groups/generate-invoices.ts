import { cyclePrice } from '@/lib/pricing/group-price'
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { createCycleInvoice } from './sync-progress'

export interface GenerateInvoicesResult {
  generated: number
  skipped: number // already had an invoice for this cycle
}

/**
 * Ensures every currently-active student in a group has an invoice for the
 * group's CURRENT cycle (the one it's on right now — not a past or future
 * one). Safe to call repeatedly: students who already have one are skipped.
 *
 * Used for:
 * - backfilling a group whose first cycle never got billed (it only starts
 *   getting invoices automatically once a cycle *closes*, which a brand-new
 *   group hasn't done yet)
 * - billing a student the moment they're added to a group mid-cycle
 */
export async function generateMissingCycleInvoices(
  classSectionId: string,
  actingUserId: string,
  onlyForStudentId?: string
): Promise<GenerateInvoicesResult> {
  // «is there an invoice already?» then «make one» — two runs at once (a double click, adding a student while the group is
  // being billed) both saw «none» and billed the student twice. One run per group at a time.
  return withNamedLock(`tn-billing:${classSectionId}`, () => billGroup(classSectionId, actingUserId, onlyForStudentId), () => {
    throw new Error('This group is being billed right now, please try again · فواتير الجروب بتتعمل دلوقتي، جرّب تاني')
  }, 60)
}

async function billGroup(classSectionId: string, actingUserId: string, onlyForStudentId?: string): Promise<GenerateInvoicesResult> {
  const group = await prisma.classSection.findUnique({
    where: { id: classSectionId },
    include: {
      level: { include: { subject: true } },
      enrollments: {
        where: { status: 'ACTIVE', ...(onlyForStudentId && { studentId: onlyForStudentId }) },
        select: { studentId: true },
      },
    },
  })
  if (!group || !group.level) return { generated: 0, skipped: 0 }
  // owner 13/12: a group waiting to be complete is never billed; the invoices come out when it is (lib/groups/gathering.ts)
  if (await (await import('./gathering')).isHeld(classSectionId)) return { generated: 0, skipped: 0 }

  const cycleNumber = group.level.pricingType === 'MONTHLY' ? group.currentCycleNumber : null
  // Partners part 1: group price → place price → level price
  const amount = await cyclePrice(group.level, group.campusId, group.priceOverride)
  if (amount <= 0) return { generated: 0, skipped: 0 }

  const activeYear = await getActiveAcademicYear()
  const academicYearName = activeYear?.name ?? new Date().getFullYear().toString()

  let generated = 0
  let skipped = 0

  for (const e of group.enrollments) {
    // a CANCELLED invoice (a cancelled booking, a student taken off "waiting for payment") must not count: when the same
    // student comes back to the group in the same cycle he needs a new invoice, or he would sit in the group for free
    // (final test C10, 20/11)
    const existing = await prisma.feeInvoice.findFirst({
      where: { studentId: e.studentId, classSectionId, cycleNumber, status: { not: 'CANCELLED' } },
      select: { id: true, paidAmount: true, refundedAmount: true },
    })
    // hunt 18/12: an invoice whose money was all given back (refund + «withdraw from the group») no longer covers the
    // month — a student brought back gets a new invoice instead of studying for free
    const fullyRefunded = !!existing && Number(existing.refundedAmount) > 0 && Number(existing.refundedAmount) >= Number(existing.paidAmount)
    if (existing && !fullyRefunded) {
      skipped++
      continue
    }
    await createCycleInvoice({
      studentId: e.studentId,
      classSectionId,
      levelId: group.levelId!,
      cycleNumber,
      amount,
      academicYearName,
      issuedBy: actingUserId,
      label: cycleNumber
        ? `${group.level.subject.name} — ${group.level.name} — Month ${cycleNumber}`
        : `${group.level.subject.name} — ${group.level.name}`,
    })
    generated++
  }

  return { generated, skipped }
}
