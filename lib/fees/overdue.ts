/** A late invoice: open, and its due day is before today. ONE rule for the list and for the number above it (S2533). */
export const overdueInvoiceWhere = (today: string) => ({
  status: { in: ['ISSUED' as const, 'PARTIALLY_PAID' as const, 'OVERDUE' as const] },
  dueDate: { lt: new Date(`${today}T00:00:00Z`) },
})
