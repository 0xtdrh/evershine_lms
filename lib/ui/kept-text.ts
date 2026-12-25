/**
 * 2-هـ (S2513): words typed and not saved. When the screen leaves by itself (idle sign-out, session ended, the tab closed), what was
 * typed since the last save is kept on this device for the SAME person for 12 hours and offered on the same page. Never a password,
 * a number field, or a field marked data-private.
 */
export interface KeptField { label: string; text: string }
export interface KeptText { uid: string; path: string; at: number; fields: KeptField[] }
export const TEXT_KEY = 'tn_unsaved_text'
export const TEXT_HOURS = 12
export const MIN_CHARS = 12

export const worthKeeping = (text: string) => text.trim().length >= MIN_CHARS
export function keptFor(raw: string | null, uid: string, path: string, now: number): KeptText | null {
  try {
    const k = JSON.parse(raw ?? 'null') as KeptText | null
    return k && k.uid === uid && k.path === path && now - k.at < TEXT_HOURS * 3_600_000 && k.fields?.length ? k : null
  } catch { return null }
}
/** Somebody else signed in on this computer, or it is old: it goes away. */
export function staleFor(raw: string | null, uid: string, now: number): boolean {
  try { const k = JSON.parse(raw ?? 'null') as KeptText | null; return !!k && (k.uid !== uid || now - k.at >= TEXT_HOURS * 3_600_000) } catch { return true }
}
