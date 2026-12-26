/**
 * Owner 8/12: a referral reward in the wallet is for courses only — it can pay invoices but is never withdrawn as cash.
 * Pure maths (no database). The reward is counted as spent FIRST: invoices paid from the wallet and transfers to a
 * brother / sister take the reward part before the family's own money. A transfer carries its reward part with it
 * (the receiver's row says so), so moving it to a sibling never turns it into cash.
 */

export type RewardRow = { type: string; amount: number; note: string | null; topUpId?: string | null; /** the invoice a wallet payment paid, or a refund to the wallet came from */ invoiceId?: string | null }

/** Notes that mark reward money (written by lib/referrals/engine.ts and the sibling transfer). */
export const REWARD_IN_NOTE = 'Referral reward from a sibling'
export const isRewardIn = (r: RewardRow) =>
  (r.type === 'REFERRAL' && r.amount > 0) ||
  (r.type === 'TRANSFER_IN' && (r.note ?? '').startsWith(REWARD_IN_NOTE))
export const isRewardBack = (r: RewardRow) => r.type === 'ADJUSTMENT' && (r.note ?? '').startsWith('Referral reward taken back')
/** Money that left the wallet to be used (not a withdrawal): an invoice paid FROM the wallet, or a transfer out.
 *  A cash / online payment also writes a PAYMENT row, but with its own TOPUP (topUpId) — that one is not wallet money. */
export const isSpend = (r: RewardRow) => r.amount < 0 && ((r.type === 'PAYMENT' && !r.topUpId) || r.type === 'TRANSFER_OUT')

const round2 = (n: number) => Math.round(n * 100) / 100

/** The part of the balance that is still reward money (0 … balance). */
export function rewardLeft(rows: RewardRow[], balance: number): number {
  let reward = 0
  const onInvoice = new Map<string, number>() // reward money that paid an invoice: it comes back as reward, never as cash
  for (const r of rows) {
    if (isRewardIn(r) || isRewardBack(r)) reward += r.amount
    else if (isSpend(r)) {
      const part = Math.min(reward, -r.amount) // spent first
      reward -= part
      if (r.invoiceId) onInvoice.set(r.invoiceId, (onInvoice.get(r.invoiceId) ?? 0) + part)
    } else if (r.type === 'REFUND' && r.invoiceId) {
      const back = Math.min(onInvoice.get(r.invoiceId) ?? 0, r.amount)
      reward += back
      onInvoice.set(r.invoiceId, (onInvoice.get(r.invoiceId) ?? 0) - back)
    }
    // money spent BEFORE a reward came was the family's own: it never makes a later reward free to withdraw
    reward = Math.max(0, reward)
  }
  return round2(Math.max(0, Math.min(Math.max(0, balance), reward)))
}

/** How much the family may withdraw: the balance minus what already waits, minus the reward part. */
export const withdrawable = (balance: number, pending: number, reward: number) => round2(Math.max(0, balance - pending - reward))

/** A transfer of `amount` carries this much reward to the sibling (reward goes first). */
export const rewardPartOf = (amount: number, reward: number) => round2(Math.max(0, Math.min(amount, reward)))
