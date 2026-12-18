/**
 * S1314 (hunt 18/12): approving a parent's payment receipt must be about the SAME receipt the staff member looked at — the parent
 * may upload a new picture while it is being checked — and the amount must be written when the parent did not write one
 * (it used to default to the whole balance). Pure; used by both approval routes (fees/[id]/verify, accountant proof).
 */
export type ProofRefusal = { code: 'PROOF_CHANGED' | 'AMOUNT_NEEDED'; message: string; status: number }

export function proofApprovalProblem(v: { seenProofUrl?: string | null; currentProofUrl: string | null; paidAmount?: number | null; declaredAmount: number | null }): ProofRefusal | null {
  if (!v.seenProofUrl || v.seenProofUrl !== v.currentProofUrl) {
    return { code: 'PROOF_CHANGED', message: 'The receipt changed while you were checking it — open it again · الإيصال اتغيّر وانت بتراجعه — افتحه تاني', status: 409 }
  }
  if (!(v.paidAmount && v.paidAmount > 0) && !(v.declaredAmount && v.declaredAmount > 0)) {
    return { code: 'AMOUNT_NEEDED', message: 'Write the amount on the receipt (the parent did not) · اكتب المبلغ اللي في الإيصال (ولي الأمر ماكتبوش)', status: 400 }
  }
  return null
}
