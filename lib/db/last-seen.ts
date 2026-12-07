/**
 * S336: the last «today's sessions» this device saw (home page), kept in localStorage so the «system not available» page
 * (app/error.tsx) can still show an instructor what they teach today. Only the time + group name, never students or money;
 * yesterday's list is never shown.
 */
import { cairoToday } from '@/lib/dates/cairo'

const KEY = 'tn_last_sessions'
export type LastSessions = { day: string; savedAt: string; sessions: { time: string; label: string }[] }

export function saveLastSessions(sessions: { time: string; label: string }[]) {
  try {
    const savedAt = new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
    localStorage.setItem(KEY, JSON.stringify({ day: cairoToday(), savedAt, sessions: sessions.slice(0, 12) }))
  } catch { /* private mode / full storage: nothing to keep */ }
}

export function readLastSessions(): LastSessions | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LastSessions | null
    return v && v.day === cairoToday() && Array.isArray(v.sessions) ? v : null
  } catch { return null }
}
