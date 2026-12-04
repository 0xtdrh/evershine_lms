/**
 * Step 2 (owner 5/12) — maintenance mode. Pure (used by the edge middleware too: no Node modules here).
 * While it is on, everyone except the Super Admin sees «we are updating, back at HH:MM» instead of the system, and API
 * writes / reads answer 503. The public site, sign-in, health, cron jobs and payment webhooks keep working.
 * `until` (optional) switches it off by itself.
 */
export interface MaintenanceState { on: boolean; messageAr?: string | null; messageEn?: string | null; until?: string | null; startedAt?: string | null }

export const OFF: MaintenanceState = { on: false }

export function isActive(s: MaintenanceState | null | undefined, now = new Date()): boolean {
  if (!s?.on) return false
  if (s.until && new Date(s.until).getTime() <= now.getTime()) return false
  return true
}

/** Paths that keep working during maintenance (everything outside /dashboard and /api is the public site). */
export function exempt(path: string): boolean {
  if (!path.startsWith('/dashboard') && !path.startsWith('/api/')) return true
  return /^\/api\/(public\/|auth\/|health|cron\/|webhooks\/|security\/csp-report|admin\/maintenance|version)/.test(path)
}

export const DEFAULT_AR = 'بنحدّث السيستم دلوقتي علشان يبقى أحسن. راجعين قريب — شكرًا لصبرك 🙏'
export const DEFAULT_EN = 'We are updating the system to make it better. Back soon — thank you for your patience.'
