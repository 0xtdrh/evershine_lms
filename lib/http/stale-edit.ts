/**
 * Q06 / S900 (owner 15/12): the same file open in two tabs (or by two people). A full edit form sends the time the record
 * had when it was opened (header `x-tn-seen`); if the record changed since, the save is refused (409 STALE_EDIT) instead
 * of silently wiping the other change. No header = old clients / small one-field saves: never refused.
 */
export const SEEN_HEADER = 'x-tn-seen'

/** pure: true when the record changed after the time the form was opened (1 s grace for rounding) */
export function changedSince(seen: string | null | undefined, updatedAt: Date | string | null | undefined): boolean {
  if (!seen || !updatedAt) return false
  const s = Date.parse(seen)
  const u = updatedAt instanceof Date ? updatedAt.getTime() : Date.parse(updatedAt)
  if (!Number.isFinite(s) || !Number.isFinite(u)) return false
  return u - s > 1000
}

export const STALE_EDIT_MESSAGE = 'Changed from another place since you opened it — reload the page and edit again · اتعدّل من مكان تاني من ساعة ما فتحته — حدّث الصفحة وعدّل تاني'

/** headers for a save from a form that was opened when the record had `updatedAt` */
export function seenHeaders(updatedAt: string | Date | null | undefined): Record<string, string> {
  if (!updatedAt) return {}
  return { [SEEN_HEADER]: updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt) }
}
