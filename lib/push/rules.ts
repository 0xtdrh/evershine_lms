/**
 * Step 2 (owner 5/12) — phone notifications (Web Push) for the installed app. Pure rules. Tests: tests/push.test.ts.
 * Every in-app notification (Notification row) is also sent to the person's phones that switched notifications on,
 * in Arabic when there is an Arabic text. Morning summaries and long texts are cut to what a phone shows.
 */

import { notificationHref } from '@/lib/notifications/links'
import { daysInWords } from '@/lib/dates/in-words'

export interface PushRow { userId: string; title: string; message: string; titleAr?: string | null; messageAr?: string | null; type: string; relatedId?: string | null }
export interface PushPayload { title: string; body: string; url: string; tag: string }

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Where a tap opens: the thing itself (S591, same rule as the bell), else the home page (the bell there holds it). */
export function urlFor(type: string, relatedId?: string | null, role?: string | null): string {
  return notificationHref(type, relatedId, role) ?? '/dashboard'
}

/** What the phone shows (Arabic first — the families' language). */
export function payloadOf(r: PushRow, role?: string | null): PushPayload {
  return {
    title: cut(daysInWords((r.titleAr || r.title || 'TechNova').trim()), 60),
    body: cut(daysInWords((r.messageAr || r.message || '').trim()), 160),
    url: urlFor(r.type, r.relatedId, role),
    tag: `${r.type}:${r.relatedId ?? ''}`.slice(0, 64),
  }
}

/** Never pushed: things that only make sense on the screen (security alerts stay in the bell and e-mail only). */
export const SILENT_TYPES = new Set<string>([])

/** A subscription that the push service says is gone (404 / 410) is deleted. */
export const isGone = (status: number | undefined) => status === 404 || status === 410

// S659 + S1353: the quiet hours themselves live in lib/quiet (one setting for the whole system).
/** The morning line: «3 new notifications last night». */
export function quietSummaryRow(userId: string, count: number): PushRow {
  return {
    userId, type: 'QUIET_SUMMARY', relatedId: null,
    title: count === 1 ? '1 new notification overnight' : `${count} new notifications overnight`,
    message: 'Open TechNova to see them.',
    titleAr: count === 1 ? 'إشعار جديد من بالليل' : `${count} إشعارات جديدة من بالليل`,
    messageAr: 'افتح TechNova تشوفها.',
  }
}
