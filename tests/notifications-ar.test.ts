/** Owner 9/12: the notification settings page is read in Arabic — every event needs an Arabic name + description. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/settings/app-settings', () => ({ getSetting: vi.fn(), setSetting: vi.fn() }))

describe('notification events in Arabic', () => {
  it('every event has an Arabic label and description', async () => {
    const { NOTIFICATION_EVENTS } = await import('@/lib/notifications/events')
    const { EVENT_AR } = await import('@/lib/notifications/events-ar')
    const missing = NOTIFICATION_EVENTS.filter((e) => !EVENT_AR[e.key]?.[0] || !EVENT_AR[e.key]?.[1]).map((e) => e.key)
    expect(missing).toEqual([])
    const extra = Object.keys(EVENT_AR).filter((k) => !NOTIFICATION_EVENTS.some((e) => e.key === k))
    expect(extra).toEqual([])
  })
})
