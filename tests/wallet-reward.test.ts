import { describe, expect, it } from 'vitest'
import { rewardLeft, rewardPartOf, withdrawable, REWARD_IN_NOTE } from '@/lib/wallet/reward'

const R = (type: string, amount: number, note: string | null = null, topUpId: string | null = null, invoiceId: string | null = null) => ({ type, amount, note, topUpId, invoiceId })

describe('referral reward = courses only (owner 8/12)', () => {
  it('a reward alone cannot be withdrawn; the family money can', () => {
    const rows = [R('REFERRAL', 100, 'Referral reward: x'), R('TOPUP', 300)]
    expect(rewardLeft(rows, 400)).toBe(100)
    expect(withdrawable(400, 0, 100)).toBe(300)
  })
  it('the reward is spent first by invoices paid from the wallet; a cash payment (own top-up) does not touch it', () => {
    const rows = [R('REFERRAL', 100), R('TOPUP', 300, null, 't1'), R('PAYMENT', -300, null, 't1'), R('TOPUP', 200), R('PAYMENT', -60)]
    expect(rewardLeft(rows, 240)).toBe(40)
  })
  it('taken back / fully spent → nothing locked; never more than the balance', () => {
    expect(rewardLeft([R('REFERRAL', 100), R('ADJUSTMENT', -100, 'Referral reward taken back: x')], 0)).toBe(0)
    expect(rewardLeft([R('REFERRAL', 100), R('PAYMENT', -150), R('TOPUP', 500)], 450)).toBe(0)
    expect(rewardLeft([R('REFERRAL', 100)], 30)).toBe(30)
  })
  it('money spent before the reward came does not free it (500 in, 500 invoice, then a 200 reward)', () => {
    expect(rewardLeft([R('TOPUP', 500), R('PAYMENT', -500), R('REFERRAL', 200)], 200)).toBe(200)
  })
  it('a reward that paid an invoice comes back from its refund as reward, not cash', () => {
    const paid = [R('REFERRAL', 200), R('TOPUP', 300), R('PAYMENT', -500, null, null, 'i1')]
    expect(rewardLeft([...paid, R('REFUND', 500, null, null, 'i1')], 500)).toBe(200)
    expect(rewardLeft([...paid, R('REFUND', 150, null, null, 'i1')], 150)).toBe(150)
    // another invoice's refund is the family's own money; the same reward never comes back twice
    expect(rewardLeft([...paid, R('REFUND', 100, null, null, 'i2')], 100)).toBe(0)
    expect(rewardLeft([...paid, R('REFUND', 200, null, null, 'i1'), R('REFUND', 300, null, null, 'i1')], 500)).toBe(200)
  })
  it('a transfer to a sibling carries the reward first and it stays reward there', () => {
    expect(rewardPartOf(70, 100)).toBe(70)
    expect(rewardPartOf(150, 100)).toBe(100)
    const sender = [R('REFERRAL', 100), R('TOPUP', 100), R('TRANSFER_OUT', -150)]
    expect(rewardLeft(sender, 50)).toBe(0)
    const receiver = [R('TRANSFER_IN', 100, `${REWARD_IN_NOTE} (x)`), R('TRANSFER_IN', 50, 'Transfer from a sibling')]
    expect(rewardLeft(receiver, 150)).toBe(100)
    expect(withdrawable(150, 0, 100)).toBe(50)
  })
})
