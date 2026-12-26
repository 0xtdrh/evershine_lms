/** S2670 (owner 25/12): a discount typed by hand above the limit (10%, a setting) waits for a manager. Pure. */
const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
export const HAND_LIMIT = 10
export const handPercent = (subtotal: number, discount: number) => (subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0)
/** `before` = what is already on the invoice: keeping or lowering it is never asked again. */
export function needsManager(role: string, limit: number, now: { subtotal: number; discount: number }, before?: { subtotal: number; discount: number }): boolean {
  if (MANAGERS.includes(role) || !(now.discount > 0)) return false
  if (now.discount * 100 <= limit * now.subtotal + 1e-6) return false
  return !(before && now.discount <= before.discount && now.discount * before.subtotal <= before.discount * now.subtotal + 1e-6)
}

/** The same request typed twice? The database gives a JSON back with its keys in another order. */
const flat = (v: unknown): string => Array.isArray(v) ? `[${v.map(flat).join()}]`
  : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${flat(x)}`).join()}}` : JSON.stringify(v) ?? ''
export const sameBody = (a: unknown, b: unknown) => flat(a) === flat(JSON.parse(JSON.stringify(b ?? null)))
