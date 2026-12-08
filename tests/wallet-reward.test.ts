import { describe, expect, it } from 'vitest'
import { rewardLeft, rewardPartOf, withdrawable, REWARD_IN_NOTE } from '@/lib/wallet/reward'

const R = (type: string, amount: number, note: string | null = null, topUpId: string | null = null) => ({ type, amount, note, topUpId })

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
