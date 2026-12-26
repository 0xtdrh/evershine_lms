import { describe, expect, it } from 'vitest'
import { isStopManager, mayRecordStop, noWinBack, stopMutes } from '@/lib/students/stop-rules'
import { NOTIFICATION_EVENTS } from '@/lib/notifications/events'

describe('S2665 why a child stopped', () => {
  it('passed away: every kind of message about him is held', () => {
    for (const e of NOTIFICATION_EVENTS) expect(stopMutes('DECEASED', e.key)).toBe(true)
  })
  it('no contact: offers stop, money / absence / times / safety still arrive', () => {
    for (const k of ['EVENT_INVITE', 'GIFT_COURSE', 'RENEWAL_REQUEST', 'PLATFORM_INACTIVE', 'BIRTHDAY']) expect(stopMutes('NO_CONTACT', k)).toBe(true)
    for (const k of ['INVOICE_NEW', 'INVOICE_DUE_SOON', 'REFUND_DONE', 'ATTENDANCE_ABSENT', 'SESSION_CANCELLED', 'HOLIDAY', 'PICKUP', 'INCIDENT_FAMILY', 'NEXT_MONTH_MONEY', 'ANNOUNCEMENT']) expect(stopMutes('NO_CONTACT', k)).toBe(false)
  })
  it('moved / paused / nothing written: nothing is held', () => {
    for (const s of ['MOVED', 'PAUSED', null, undefined]) for (const k of ['EVENT_INVITE', 'INVOICE_NEW']) expect(stopMutes(s, k)).toBe(false)
  })
  it('nobody asks «come back» of a family that left, asked for no contact, or lost the child; a paused one is asked', () => {
    expect(['MOVED', 'NO_CONTACT', 'DECEASED', 'PAUSED', null].map(noWinBack)).toEqual([true, true, true, false, false])
  })
  it('managers decide; the front desk may write; nobody else', () => {
    expect(['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER', 'ACCOUNTANT', 'PARENT'].map(mayRecordStop)).toEqual([true, true, true, true, false, false, false])
    expect(isStopManager('SECRETARY')).toBe(false)
  })
})
