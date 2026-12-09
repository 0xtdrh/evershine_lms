import { describe, expect, it } from 'vitest'
import { ALL_ON, mayNotify } from '@/lib/family/access'

describe('X13 separated parents — who gets which notification', () => {
  it('by default both parents get everything', () => {
    for (const k of ['INVOICE_NEW', 'ATTENDANCE_ABSENT', 'PROFILE_UPDATE', 'HOLIDAY']) expect(mayNotify(k, ALL_ON, [ALL_ON])).toBe(true)
  })
  it('money off → no money notifications; learning off → no attendance / reports; media off → no album', () => {
    expect(mayNotify('INVOICE_NEW', { ...ALL_ON, money: false }, [ALL_ON])).toBe(false)
    expect(mayNotify('ATTENDANCE_ABSENT', { ...ALL_ON, learning: false }, [ALL_ON])).toBe(false)
    expect(mayNotify('PROFILE_UPDATE', { ...ALL_ON, media: false }, [ALL_ON])).toBe(false)
    expect(mayNotify('HOLIDAY', { ...ALL_ON, money: false, learning: false }, [ALL_ON])).toBe(true)
  })
  it('a named payer gets the money reminders alone', () => {
    const payer = { ...ALL_ON, payer: true }
    expect(mayNotify('LOW_BALANCE', ALL_ON, [payer])).toBe(false)
    expect(mayNotify('LOW_BALANCE', payer, [ALL_ON])).toBe(true)
    expect(mayNotify('ATTENDANCE_ABSENT', ALL_ON, [payer])).toBe(true)
  })
})

describe('9/12 hunt: newer events follow the areas too', () => {
  it('instalments = money, certificates / lessons / excuses = learning, «continuing?» = requests', () => {
    expect(mayNotify('INSTALLMENT_DUE', { ...ALL_ON, money: false }, [ALL_ON])).toBe(false)
    for (const k of ['EXCUSE_DECIDED', 'CERTIFICATE_ISSUED', 'LESSON_OPENED', 'PLATFORM_INACTIVE', 'BUILD_PHOTO_REVIEWED']) expect(mayNotify(k, { ...ALL_ON, learning: false }, [ALL_ON])).toBe(false)
    for (const k of ['RENEWAL_REQUEST', 'STUDENT_REQUEST_DECIDED']) expect(mayNotify(k, { ...ALL_ON, requests: false }, [ALL_ON])).toBe(false)
    // safety + schedule stay with every parent
    for (const k of ['PICKUP', 'PICKUP_LATE', 'HOLIDAY', 'SESSION_CANCELLED']) expect(mayNotify(k, { ...ALL_ON, learning: false, requests: false, money: false }, [ALL_ON])).toBe(true)
  })
})
