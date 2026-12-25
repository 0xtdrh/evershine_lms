/**
 * S444 (hunt 8/12): ONE message when a payment proof is approved or rejected. Before, the invoice screen
 * (/api/fees/[id]/verify) told only the STUDENT account (the parent who uploaded the proof heard nothing), and the
 * collection screen told the student twice and the parents only a generic line (no amount, no receipt).
 * Now the detailed message goes to every guardian, and to the student only when the student may see invoices
 * (STUDENT MONEY VIEW rule, lib/family/student-money.ts). Never throws: a failed notice must not undo a payment.
 */
import { prisma } from '@/lib/prisma'
import { studentMoneyViewById } from '@/lib/family/student-money'

export interface ProofNote { title: string; titleAr: string; message: string; messageAr: string; relatedId: string }

export async function notifyProofDecision(studentId: string, studentUserId: string | null, note: ProofNote): Promise<void> {
  try {
    if (await (await import('@/lib/students/stop')).isDeceased(studentId)) return // S2665
    const [s, view] = await Promise.all([
      prisma.student.findUnique({ where: { id: studentId }, select: { guardians: { select: { userId: true } } } }),
      studentMoneyViewById(studentId),
    ])
    const to = new Set((s?.guardians ?? []).map((g) => g.userId).filter((u): u is string => !!u))
    if (studentUserId && (!view || view.invoices)) to.add(studentUserId)
    if (to.size) await prisma.notification.createMany({ data: [...to].map((userId) => ({ userId, ...note, type: 'FEE_UPDATE' })) })
  } catch (err) {
    console.error('[PROOF_DECISION_NOTIFY]', err)
  }
}
