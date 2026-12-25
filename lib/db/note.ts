/**
 * S2723: a line the system adds to a note that is already there. The column takes NOTE_MAX letters: a note that was full made the whole
 * action fail (a child moved between groups a few times could not be moved again). The new line always fits; the old words are cut.
 */
/** S2724 (owner 25/12): FeeInvoice.notes + proofRemarks, FeePayment.remarks, Expense.notes, TeacherAbsence.reason = VarChar(500). */
export const NOTE_MAX = 500
export const cutText = (s: string, n: number) => (s.length <= n ? s : n < 2 ? '' : `${s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '')}…`)
export function addToNote(old: string | null | undefined, line: string, max = NOTE_MAX): string {
  const last = cutText(line, max), before = cutText(old ?? '', max - last.length - 1)
  return before ? `${before}\n${last}` : last
}
