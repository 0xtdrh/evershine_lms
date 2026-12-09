/**
 * S663 (owner 9/12): what the parent's pay sheet offers for one invoice. Pure (tests/pay-invoice.test.ts).
 * The wallet holds enough → pay from it in one tap. Otherwise → a top-up of exactly what is missing (never under the
 * wallet's minimum top-up; the extra stays in the wallet).
 */
const r2 = (n: number) => Math.round(n * 100) / 100

export function payPlan(remaining: number, balance: number, minimumTopUp: number) {
  const usable = Math.max(0, r2(balance))
  if (usable + 0.001 >= remaining) return { kind: 'WALLET' as const, fromWallet: r2(remaining), missing: 0, topUp: 0 }
  const missing = r2(remaining - usable)
  return { kind: 'TOPUP' as const, fromWallet: usable, missing, topUp: Math.max(missing, minimumTopUp) }
}
