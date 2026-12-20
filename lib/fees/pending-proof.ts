/**
 * A transfer receipt somebody still has to check: ONE rule for the list and for every number that counts it (20/12: the number
 * said 1 and the list was empty, the invoice had been paid another way after the receipt was sent).
 */
export const PENDING_PROOF = { proofStatus: 'PENDING' as const, status: { notIn: ['PAID' as const, 'CANCELLED' as const] } }
