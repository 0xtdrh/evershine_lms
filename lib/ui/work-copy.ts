/** 2-هـ (S2658): a child's homework / quiz answers as they are typed, on this device, until the server has them. The server's copy wins once it is newer. */
const PRE = 'tn_work:'
export const WORK_DAYS = 14
export interface WorkCopy<T> { at: number; value: T }
/** The copy is used only when it is newer than what the server saved last (3 s for the two clocks) and not old. */
export function usableCopy<T>(raw: string | null, serverAt: string | null | undefined, now: number): T | null {
  try {
    const c = JSON.parse(raw ?? 'null') as WorkCopy<T> | null
    if (!c || now - c.at > WORK_DAYS * 86_400_000) return null
    return !serverAt || c.at > Date.parse(serverAt) + 3000 ? c.value : null
  } catch { return null }
}
export const readWork = <T,>(key: string, serverAt?: string | null) => { try { return usableCopy<T>(localStorage.getItem(PRE + key), serverAt, Date.now()) } catch { return null } }
export const keepWork = (key: string, value: unknown) => { try { localStorage.setItem(PRE + key, JSON.stringify({ at: Date.now(), value })) } catch { /* full / private window */ } }
export const dropWork = (key: string) => { try { localStorage.removeItem(PRE + key) } catch { /* nothing */ } }
