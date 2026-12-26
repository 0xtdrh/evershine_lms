/**
 * 2-هـ (S2785): attendance with no internet. The sheet pressed «save» on is kept on this phone (one copy per group + day, per
 * person) and sent by itself when the internet is back. Pure parts + a small store; the screen: components/attendance/OfflineAttendance.
 */
export interface KeptSheet { uid: string; classSectionId: string; date: string; label: string; at: number; body: string; /** the server refused it: why */ refused?: string; newer?: boolean }
export const KEPT = 'tn_att_pending:'
export const KEPT_EVENT = 'tn-att-kept'
/** Kept no longer than this (a phone found in a drawer never sends a month-old sheet). */
export const KEPT_DAYS = 7
export const keptKey = (uid: string, classSectionId: string, date: string) => `${KEPT}${uid}:${classSectionId}:${date}`

export function readKept(raw: string | null, uid: string, now: number): KeptSheet | null {
  try {
    const k = JSON.parse(raw ?? 'null') as KeptSheet | null
    return k && k.uid === uid && typeof k.body === 'string' && now - k.at < KEPT_DAYS * 86_400_000 ? k : null
  } catch { return null }
}
/** What to do with the server's answer to a kept sheet. */
export type AfterSend = 'WAIT' | 'NEWER' | 'REFUSED'
export function afterFailure(status: number, code: string): AfterSend {
  if (status === 0 || status === 401 || status === 429 || status >= 500) return 'WAIT'
  return code === 'ATT_NEWER' ? 'NEWER' : 'REFUSED'
}
/** The same sheet, sent although somebody changed it meanwhile («send mine»). */
export const withoutSeen = (body: string) => { const { seen: _seen, ...b } = JSON.parse(body) as Record<string, unknown>; return JSON.stringify(b) }

const say = () => window.dispatchEvent(new Event(KEPT_EVENT))
export function allKept(uid: string): KeptSheet[] {
  const out: KeptSheet[] = []
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(`${KEPT}${uid}:`)) { const s = readKept(localStorage.getItem(k), uid, Date.now()); if (s) out.push(s) } } } catch { /* private window */ }
  return out.sort((a, b) => a.at - b.at)
}
/** false = this phone cannot keep it (private window / full): say so instead of «saved». */
export function keep(s: KeptSheet): boolean { try { localStorage.setItem(keptKey(s.uid, s.classSectionId, s.date), JSON.stringify(s)); say(); return true } catch { return false } }
export function drop(s: Pick<KeptSheet, 'uid' | 'classSectionId' | 'date'>, onlyBody?: string) {
  try {
    const k = keptKey(s.uid, s.classSectionId, s.date)
    if (onlyBody && (JSON.parse(localStorage.getItem(k) ?? 'null') as KeptSheet | null)?.body !== onlyBody) return
    localStorage.removeItem(k); say()
  } catch { /* nothing kept */ }
}
