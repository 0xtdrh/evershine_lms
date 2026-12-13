/**
 * Batch B (owner 5/12) — one invoice for the family, pure rules. Tests: tests/family-invoice.test.ts.
 * The children's invoices STAY separate (instructor pay and each group's money depend on them); the family sees and
 * pays them on one sheet. A family payment is split over the invoices: the oldest due date first; an invoice of a group
 * that does not allow instalments is paid in full or skipped (it is never left half paid).
 */
export interface OpenInvoice { id: string; remaining: number; dueDate: string; partialOk: boolean }

const r2 = (n: number) => Math.round(n * 100) / 100

export function allocate(invoices: OpenInvoice[], amount: number): { id: string; amount: number }[] {
  let left = r2(amount)
  const out: { id: string; amount: number }[] = []
  for (const inv of [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))) {
    if (left <= 0.009) break
    if (inv.remaining <= 0.009) continue
    const take = r2(Math.min(left, inv.remaining))
    if (take < inv.remaining - 0.009 && !inv.partialOk) continue
    out.push({ id: inv.id, amount: take })
    left = r2(left - take)
  }
  return out
}

/** The sheet's totals: everything open, what is late today, and what is due within a week. */
export function familyTotals(rows: { remaining: number; dueDate: string; lateAmount?: number; parts?: { left: number; dueDate: string }[] | null }[], today: string) {
  const week = new Date(new Date(`${today}T00:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10)
  const sum = (xs: number[]) => r2(xs.reduce((a, x) => a + x, 0))
  return {
    open: sum(rows.map((r) => r.remaining)),
    late: sum(rows.map((r) => (r.lateAmount != null ? r.lateAmount : r.dueDate < today ? r.remaining : 0))),
    // final test SB05 (14/12): an invoice in parts asks this week only for the parts due this week, not all of it
    thisWeek: sum(rows.flatMap((r) => (r.parts?.length ? r.parts.map((p) => ({ dueDate: p.dueDate, amount: p.left })) : [{ dueDate: r.dueDate, amount: r.remaining }]))
      .filter((x) => x.dueDate >= today && x.dueDate <= week).map((x) => x.amount)),
  }
}
