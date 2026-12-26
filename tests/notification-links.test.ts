import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/settings/app-settings', () => ({ getSetting: vi.fn(), setSetting: vi.fn() }))
import { notificationHref } from '@/lib/notifications/links'
import { NOTIFICATION_EVENTS } from '@/lib/notifications/events'
import { urlFor } from '@/lib/push/rules'

// S591: parent notifications that deliberately keep no page of their own (the bell text says it all / it lives on the home)
const NO_PAGE = new Set(['BIRTHDAY', 'FAMILY_PARENT_LINKED', 'OPEN_COURSE', 'STUDENT_REQUEST_DECIDED', 'RECORDED_ENDING', 'REFERRAL_UPDATE',
  'FORM_MESSAGE', 'FIRST_WEEK_WELCOME', 'FIRST_WEEK_ASK', 'FIRST_WEEK_SUMMARY', 'GUARANTEE_ASK', 'GIFT_COURSE', 'BOOKING_UPDATE',
  'SCHEDULE_WISH', 'REGISTER_WELCOME', 'REGISTER_RESUME', 'SEAT_OFFER', 'COMMUNITY_UPDATE', 'COMMUNITY_WIN'])

describe('S591 a notification opens the thing itself', () => {
  it('parent: money → money page, renewal / rating → the question, receipt → the receipt, report → the report', () => {
    expect(notificationHref('INVOICE_NEW', 'inv1', 'PARENT')).toBe('/dashboard/fees')
    expect(notificationHref('RENEWAL_REQUEST', 's1', 'GUARDIAN')).toBe('/dashboard/parent-home?sheet=renewal')
    expect(notificationHref('FEEDBACK_REQUEST', 'g1', 'PARENT')).toBe('/dashboard/parent-home?sheet=rating')
    expect(notificationHref('WALLET_PAYMENT', 'p1', 'PARENT')).toBe('/receipts/p1')
    expect(notificationHref('SESSION_REPORT', 'r1', 'PARENT')).toBe('/reports/session/r1')
    expect(notificationHref('ATTENDANCE_ABSENT', 'g1', 'PARENT')).toBe('/dashboard/my-children?tab=sessions')
    expect(notificationHref('ASSIGNMENT_GRADED', null, 'PARENT')).toBe('/dashboard/my-children?tab=level')
    expect(notificationHref('PICKUP_LATE', 'l1', 'PARENT')).toBe('/dashboard/my-children?tab=profile')
  })
  it('a student never gets a parent page; staff keep the bell', () => {
    expect(notificationHref('INVOICE_NEW', 'inv1', 'STUDENT')).toBeNull()
    expect(notificationHref('ASSIGNMENT_NEW', null, 'STUDENT')).toBe('/dashboard/my-lessons')
    expect(notificationHref('ATTENDANCE_ABSENT', 'g1', 'ADMIN')).toBeNull()
    // S2117: «new tasks for you today» / a late task opens the tasks page
    expect(notificationHref('WORK_TASK', 't1', 'SECRETARY')).toBe('/dashboard/work')
    expect(notificationHref('WORK_TASK_LATE', null, 'ADMIN')).toBe('/dashboard/work')
  })
  it('the phone notification follows the same rule (home when there is no page)', () => {
    expect(urlFor('RENEWAL_REQUEST', 's1', 'PARENT')).toBe('/dashboard/parent-home?sheet=renewal')
    expect(urlFor('BIRTHDAY', null, 'PARENT')).toBe('/dashboard')
  })
  it('every parent notification has a page, or is listed on purpose as having none', () => {
    const missing = NOTIFICATION_EVENTS.filter((e) => e.audience === 'PARENT' && !NO_PAGE.has(e.key) && !notificationHref(e.key, 'x', 'PARENT')).map((e) => e.key)
    expect(missing).toEqual([])
  })
})
