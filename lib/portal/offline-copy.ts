/**
 * S592 (owner 9/12, parent piece 4): the parent home keeps its last good copy ON THE PHONE (localStorage, per account),
 * so a weak signal still shows the children's day with «no internet — last update 14:05», and the page appears at once
 * while the fresh copy loads. Older than 7 days = not shown. Removed on sign-out (clearOfflineCopies).
 */
const PREFIX = 'tn_home_copy:'
const MAX_AGE = 7 * 24 * 3_600_000

export function saveOfflineCopy<T>(userId: string | undefined, data: T) {
  if (!userId) return
  try { localStorage.setItem(PREFIX + userId, JSON.stringify({ at: Date.now(), data })) } catch { /* full / private window */ }
}

export function loadOfflineCopy<T>(userId: string | undefined, now = Date.now()): { at: number; data: T } | null {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(PREFIX + userId)
    if (!raw) return null
    const v = JSON.parse(raw) as { at?: number; data?: T }
    return v?.at && v.data && now - v.at < MAX_AGE ? { at: v.at, data: v.data } : null
  } catch { return null }
}

export function clearOfflineCopies() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k) } catch { /* ignore */ }
}
