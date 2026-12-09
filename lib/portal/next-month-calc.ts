/**
 * S640 «next month's money» (owner 9/12, docs/design-parent-portal-top4.md) — pure maths. The estimate of the invoice the
 * family will get when the child continues: group price − discounts that stay + fees due then; what the wallet covers;
 * what is left to pay. Same numbers the real invoice uses (cyclePrice + computeForInvoice + the fee rules), shown as an
 * estimate. Tested in tests/next-month.test.ts.
 */

const r2 = (n: number) => Math.round(n * 100) / 100

export interface NextMonthLine { name: string; amount: number }
export interface NextMonthMoney {
  price: number
  discounts: NextMonthLine[]
  discount: number
  fees: NextMonthLine[]
  total: number
  /** wallet balance that can pay it (never negative) */
  wallet: number
  covered: number
  toPay: number
}

export function nextMonthMoney(price: number, discounts: NextMonthLine[], fees: NextMonthLine[], walletBalance: number): NextMonthMoney {
  const p = Math.max(0, r2(price))
  const discount = r2(Math.min(p, discounts.reduce((s, d) => s + Math.max(0, d.amount), 0)))
  const feeSum = r2(fees.reduce((s, f) => s + Math.max(0, f.amount), 0))
  const total = r2(p - discount + feeSum)
  const wallet = Math.max(0, r2(walletBalance))
  const covered = r2(Math.min(wallet, total))
  return { price: p, discounts: discounts.filter((d) => d.amount > 0), discount, fees: fees.filter((f) => f.amount > 0), total, wallet, covered, toPay: r2(total - covered) }
}

/** Show it? The child is asked «continuing?» (renewal request) and the answer is not NO; monthly courses only. */
export function showNextMonth(i: { renewal: string | null; pricingType: string; groupActive: boolean }): boolean {
  return i.groupActive && i.pricingType === 'MONTHLY' && !!i.renewal && i.renewal !== 'NO'
}
