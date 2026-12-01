import { describe, expect, it } from 'vitest'
import { DEFAULT_BODY_STAGES, cleanStages, familyHealth, forecast, quoteExpired, quoteTotals, winBackDue } from '@/lib/crm/bodies'

describe('6-5 bodies + family care', () => {
  it('stages from the manager: cleaned, unique keys, chance 0-100; empty → defaults', () => {
    const s = cleanStages([{ ar: 'زيارة', chance: 140 }, { key: 'v', ar: 'عرض', chance: -5 }, { key: 'V', ar: 'تكرار' }, { ar: '' }])
    expect(s.map((x) => x.key)).toEqual(['S1', 'V', 'V_'])
    expect(s.map((x) => x.chance)).toEqual([100, 0, 0])
    expect(cleanStages([])).toEqual(DEFAULT_BODY_STAGES)
  })

  it('forecast = open deals value × chance', () => {
    expect(forecast([{ value: 10000, chance: 50, status: 'OPEN' }, { value: 4000, chance: 25, status: 'OPEN' }, { value: 9999, chance: 90, status: 'WON' }])).toEqual({ count: 2, total: 14000, expected: 6000 })
  })

  it('offer maths: lines × qty − discount (never below 0); valid through its last day', () => {
    expect(quoteTotals([{ desc: 'a', qty: 30, price: 400 }, { desc: 'kit', qty: 2, price: 1500.5 }], 1000)).toEqual({ subtotal: 15001, discount: 1000, total: 14001 })
    expect(quoteTotals([{ desc: 'a', qty: 1, price: 100 }], 500).total).toBe(0)
    const day = new Date('2026-12-10T00:00:00Z')
    expect(quoteExpired(day, new Date('2026-12-10T20:00:00Z'))).toBe(false)
    expect(quoteExpired(day, new Date('2026-12-11T01:00:00Z'))).toBe(true)
    expect(quoteExpired(null, new Date())).toBe(false)
  })

  it('family health: a healthy family is OK; «won\'t continue» + late money = RISK with the reasons', () => {
    expect(familyHealth({ attendancePct: 95, overdueDays: 0, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 2 }).level).toBe('OK')
    const h = familyHealth({ attendancePct: 60, overdueDays: 20, openComplaints: 0, lowRatings: 0, renewalNo: true, daysSinceAttended: 3 })
    expect(h.level).toBe('RISK')
    expect(h.reasons.map((r) => r.ar)).toEqual(['الحضور 60%', 'الدفع متأخر 20 يوم', 'قالوا مش هيكمّلوا'])
    expect(familyHealth({ attendancePct: 70, overdueDays: 0, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 3 }).level).toBe('OK')
    expect(familyHealth({ attendancePct: 70, overdueDays: 5, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 3 }).level).toBe('WATCH')
  })

  it('win-back: stopped 30-365 days ago with no active group', () => {
    const now = new Date('2026-12-01T00:00:00Z')
    expect(winBackDue(new Date('2026-10-01T00:00:00Z'), false, now)).toBe(true)
    expect(winBackDue(new Date('2026-11-20T00:00:00Z'), false, now)).toBe(false)
    expect(winBackDue(new Date('2026-10-01T00:00:00Z'), true, now)).toBe(false)
    expect(winBackDue(new Date('2025-01-01T00:00:00Z'), false, now)).toBe(false)
  })
})
