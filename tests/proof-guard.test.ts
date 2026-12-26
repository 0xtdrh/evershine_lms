import { describe, expect, it } from 'vitest'
import { proofApprovalProblem } from '@/lib/fees/proof-guard'

describe('S1314 receipt approval guard', () => {
  const cur = 'https://res.cloudinary.com/x/new.png'
  it('refuses a receipt that changed or was not named', () => {
    expect(proofApprovalProblem({ seenProofUrl: 'https://res.cloudinary.com/x/old.png', currentProofUrl: cur, paidAmount: 100, declaredAmount: null })?.code).toBe('PROOF_CHANGED')
    expect(proofApprovalProblem({ currentProofUrl: cur, paidAmount: 100, declaredAmount: null })?.code).toBe('PROOF_CHANGED')
  })
  it('needs an amount when the parent wrote none', () => {
    expect(proofApprovalProblem({ seenProofUrl: cur, currentProofUrl: cur, declaredAmount: null })?.code).toBe('AMOUNT_NEEDED')
    expect(proofApprovalProblem({ seenProofUrl: cur, currentProofUrl: cur, declaredAmount: 250 })).toBeNull()
    expect(proofApprovalProblem({ seenProofUrl: cur, currentProofUrl: cur, paidAmount: 90, declaredAmount: null })).toBeNull()
  })
})

describe('S1393 a receipt on an invoice that needs no more money', () => {
  it('a paid or cancelled invoice asks «paid twice?», any other waits for approve / reject', async () => {
    const { isDoubleProof, PENDING_PROOF } = await import('@/lib/fees/pending-proof')
    expect(['PAID', 'CANCELLED', 'PARTIAL', 'UNPAID', 'OVERDUE'].map(isDoubleProof)).toEqual([true, true, false, false, false])
    expect(PENDING_PROOF).toEqual({ proofStatus: 'PENDING' })
  })
})
