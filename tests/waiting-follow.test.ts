import { describe, expect, it } from 'vitest'
import { ageOut, callDue, resultsOf, workshopSchema } from '@/lib/waiting/follow-rules'

const at = (d: string) => new Date(`${d}T10:00:00Z`)
const now = at('2026-12-14')

describe('waiting list batch 5: the monthly call', () => {
  it('counts from the last talk, else from joining; two missed offers = now', () => {
    expect(callDue({ createdAt: at('2026-11-14'), missedOffers: 0, talkedAt: null }, 30, now)).toBe(true)
    expect(callDue({ createdAt: at('2026-11-15'), missedOffers: 0, talkedAt: null }, 30, now)).toBe(false)
    expect(callDue({ createdAt: at('2026-01-01'), missedOffers: 0, talkedAt: at('2026-12-01') }, 30, now)).toBe(false)
    expect(callDue({ createdAt: at('2026-12-13'), missedOffers: 2, talkedAt: at('2026-12-13') }, 30, now)).toBe(true)
  })
  it('a talk before he joined does not bring the call forward', () => {
    expect(callDue({ createdAt: at('2026-12-01'), missedOffers: 0, talkedAt: at('2026-06-01') }, 30, now)).toBe(false)
  })
})

describe('a child who outgrows the course', () => {
  it('max 12 = until the 13th birthday', () => {
    expect(ageOut(at('2013-12-14'), 12, now)).toBe('NOW')
    expect(ageOut(at('2014-01-20'), 12, now)).toBe('SOON')
    expect(ageOut(at('2014-06-01'), 12, now)).toBeNull()
    expect(ageOut(null, 12, now)).toBeNull()
    expect(ageOut(at('2000-01-01'), null, now)).toBeNull()
  })
})

describe('results of a period', () => {
  const row = (r: Partial<Parameters<typeof resultsOf>[0][number]>) => ({ createdAt: at('2026-11-20'), status: 'WAITING', placedAt: null, leftAt: null, leftReason: null, ...r })
  it('seats, the average wait, why they left; a closed double row is not «left»', () => {
    const r = resultsOf([
      row({}), row({ status: 'PLACED', placedAt: at('2026-11-30') }), row({ createdAt: at('2026-10-01'), status: 'PLACED', placedAt: at('2026-11-20') }),
      row({ status: 'CANCELLED', leftAt: at('2026-12-01'), leftReason: 'PRICE' }), row({ status: 'CANCELLED', leftAt: at('2026-12-01'), leftReason: 'SAME_WAIT' }),
      row({ createdAt: at('2026-01-01'), status: 'PLACED', placedAt: at('2026-02-01') }),
    ], at('2026-11-14'))
    expect(r).toEqual({ joined: 3, placed: 2, avgDays: 30, left: 1, reasons: [{ reason: 'PRICE', count: 1 }], placedPct: 67 })
  })
  it('nothing ended = no percentage and no average', () => {
    expect(resultsOf([row({})], at('2026-11-14'))).toMatchObject({ placed: 0, avgDays: null, placedPct: null })
  })
})

it('the workshop form refuses a wrong time or length', () => {
  const ok = { key: 'a.b.c', title: 'Robot', date: '2026-12-20', time: '17:00', minutes: 90 }
  expect(workshopSchema.safeParse(ok).success).toBe(true)
  for (const bad of [{ time: '25:00' }, { minutes: 5 }, { title: 'x' }, { date: '20/12/2026' }, { maxKids: 0 }]) expect(workshopSchema.safeParse({ ...ok, ...bad }).success).toBe(false)
})
