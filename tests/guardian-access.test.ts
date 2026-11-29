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
