/**
 * Step 2 (owner 5/12) — phone notifications (Web Push) for the installed app. Pure rules. Tests: tests/push.test.ts.
 * Every in-app notification (Notification row) is also sent to the person's phones that switched notifications on,
 * in Arabic when there is an Arabic text. Morning summaries and long texts are cut to what a phone shows.
 */

export interface PushRow { userId: string; title: string; message: string; titleAr?: string | null; messageAr?: string | null; type: string; relatedId?: string | null }
export interface PushPayload { title: string; body: string; url: string; tag: string }

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Where a tap opens: the home page (the bell there holds the notification). */
export function urlFor(type: string): string {
  if (type.startsWith('SALARY')) return '/dashboard/accountant/salary-slips'
  return '/dashboard'
}

/** What the phone shows (Arabic first — the families' language). */
export function payloadOf(r: PushRow): PushPayload {
  return {
    title: cut((r.titleAr || r.title || 'TechNova').trim(), 60),
    body: cut((r.messageAr || r.message || '').trim(), 160),
    url: urlFor(r.type),
    tag: `${r.type}:${r.relatedId ?? ''}`.slice(0, 64),
  }
}

/** Never pushed: things that only make sense on the screen (security alerts stay in the bell and e-mail only). */
export const SILENT_TYPES = new Set<string>([])

/** A subscription that the push service says is gone (404 / 410) is deleted. */
export const isGone = (status: number | undefined) => status === 404 || status === 410
