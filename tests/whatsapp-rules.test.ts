import { describe, it, expect } from 'vitest'
import { afterFailure, crossesAlert, decide, nextStatus, phoneKey, replyCommand, cleanSettings } from '@/lib/whatsapp/rules'

const base = { kind: 'SERVICE' as const, optedOut: false, usedThisMonth: 0, monthLimit: 0, quiet: false, now: false, bulk: false }
describe('WhatsApp outbox rules', () => {
  it('stop list blocks marketing only', () => {
    expect(decide({ ...base, kind: 'MARKETING', optedOut: true })).toBe('SKIPPED')
    expect(decide({ ...base, optedOut: true })).toBe('SEND')
  })
  it('month limit → by hand; quiet → held unless now; bulk → queue', () => {
    expect(decide({ ...base, monthLimit: 10, usedThisMonth: 10 })).toBe('MANUAL')
    expect(decide({ ...base, quiet: true })).toBe('HELD')
    expect(decide({ ...base, quiet: true, now: true })).toBe('SEND')
    expect(decide({ ...base, bulk: true })).toBe('QUEUED')
  })
  it('retries 3 times then fails', () => {
    const t = new Date('2026-12-22T10:00:00Z')
    expect(afterFailure(1, t).nextAt?.toISOString()).toBe('2026-12-22T10:02:00.000Z')
    expect(afterFailure(4, t)).toEqual({ status: 'FAILED', nextAt: null })
  })
  it('80% alert once', () => {
    expect(crossesAlert(79, 100, 80)).toBe(true)
    expect(crossesAlert(80, 100, 80)).toBe(false)
    expect(crossesAlert(5, 0, 80)).toBe(false)
  })
  it('replies and statuses', () => {
    expect(replyCommand(' إيقاف ')).toBe('STOP')
    expect(replyCommand('STOP!')).toBe('STOP')
    expect(replyCommand('تشغيل')).toBe('START')
    expect(replyCommand('ايقاف الحصة بكرة؟ ')).toBe(null)
    expect(nextStatus('READ', 'delivered')).toBe(null)
    expect(nextStatus('SENT', 'read')).toBe('READ')
    expect(nextStatus('DELIVERED', 'failed')).toBe(null)
    expect(phoneKey('+20 100 123 4567')).toBe(phoneKey('01001234567'))
  })
  it('bad settings fall back', () => {
    expect(cleanSettings({ perMinute: -3 }).perMinute).toBe(30)
  })
})
