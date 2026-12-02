import { describe, expect, it } from 'vitest'
import { DEFAULT_GUARANTEE, flowFor, guaranteeOn, guaranteeReport, guaranteeSettingsSchema, inWindow, refundMethod } from '@/lib/guarantee/rules'

describe('6-7-ب first-session guarantee', () => {
  it('OFF by default; the most specific switch wins (group > course > branch > company)', () => {
    expect(DEFAULT_GUARANTEE.enabled).toBe(false)
    const s = guaranteeSettingsSchema.parse({ enabled: true, rules: [{ scope: 'CAMPUS', id: 'c1', enabled: false }, { scope: 'COURSE', id: 'k1', enabled: true }, { scope: 'GROUP', id: 'g9', enabled: false }] })
    expect(guaranteeOn(s, { groupId: 'g1', courseId: null, campusId: null })).toBe(true)
    expect(guaranteeOn(s, { groupId: 'g1', courseId: null, campusId: 'c1' })).toBe(false)
    expect(guaranteeOn(s, { groupId: 'g1', courseId: 'k1', campusId: 'c1' })).toBe(true)
    expect(guaranteeOn(s, { groupId: 'g9', courseId: 'k1', campusId: 'c1' })).toBe(false)
  })
  it('within N hours of the first session only', () => {
    const first = new Date('2026-12-01T15:00:00Z')
    expect(inWindow(first, new Date('2026-12-03T14:00:00Z'), 48)).toBe(true)
    expect(inWindow(first, new Date('2026-12-03T16:00:00Z'), 48)).toBe(false)
    expect(inWindow(first, new Date('2026-12-01T10:00:00Z'), 48)).toBe(false)
  })
  it('happy = done, change = a change request, not happy = staff decide (or refund at once)', () => {
    expect(flowFor('HAPPY', DEFAULT_GUARANTEE)).toBe('DONE')
    expect(flowFor('CHANGE', DEFAULT_GUARANTEE)).toBe('CHANGE_REQUEST')
    expect(flowFor('UNHAPPY', DEFAULT_GUARANTEE)).toBe('PENDING')
    expect(flowFor('UNHAPPY', { ...DEFAULT_GUARANTEE, staffDecides: false })).toBe('REFUND')
  })
  it('refund to the family choice unless the setting fixes it', () => {
    expect(refundMethod(DEFAULT_GUARANTEE, 'CASH')).toBe('CASH')
    expect(refundMethod(DEFAULT_GUARANTEE, null)).toBe('WALLET')
    expect(refundMethod({ ...DEFAULT_GUARANTEE, refundTo: 'WALLET' }, 'CASH')).toBe('WALLET')
  })
  it('report', () => {
    expect(guaranteeReport([{ answer: 'HAPPY', status: 'DONE' }, { answer: 'UNHAPPY', status: 'REFUNDED' }, { answer: 'CHANGE', status: 'DONE' }, { answer: 'HAPPY', status: 'DONE' }])).toEqual({ total: 4, happy: 2, change: 1, unhappy: 1, refunded: 1, unhappyPct: 25 })
  })
})
