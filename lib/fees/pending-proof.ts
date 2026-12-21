/**
 * A transfer receipt somebody still has to look at: ONE rule for the list and for every number that counts it.
 * S1393 (owner 20/12): a receipt whose invoice was paid another way (or cancelled) meanwhile stays in the list too, with a
 * question instead of «approve»: did the family pay twice? (lib/fees/double-proof.ts)
 */
export const PENDING_PROOF = { proofStatus: 'PENDING' as const }

/** The invoice needs no more money: the receipt is either the same payment again, or a second one. */
export const isDoubleProof = (status: string) => status === 'PAID' || status === 'CANCELLED'
