/** S2764 (server): which family events wait for the Friday message. Setting `notifications.rhythm`, card on /dashboard/admin/notifications. */
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanRhythm, RHYTHM_DEFAULT, type Rhythm } from './rhythm-rules'

const KEY = 'notifications.rhythm'
let cache: { at: number; v: Rhythm } | null = null
export async function rhythm(): Promise<Rhythm> {
  if (cache && Date.now() - cache.at < 30_000) return cache.v
  const v = cleanRhythm(await getSetting<unknown>(KEY, RHYTHM_DEFAULT).catch(() => RHYTHM_DEFAULT))
  cache = { at: Date.now(), v }
  return v
}
export async function saveRhythm(v: Rhythm, userId: string) { const c = cleanRhythm(v); await setSetting(KEY, c, userId); cache = null; return c }
/** True = no WhatsApp now for a parent. */
export const familyWaits = async (key: string) => { const r = await rhythm(); return r.on && (r.week as string[]).includes(key) }
