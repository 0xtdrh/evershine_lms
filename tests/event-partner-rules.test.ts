import { describe, expect, it } from 'vitest'
import {
  calculate, clashes, cleanPartnerSettings, DEFAULT_PACKS, eventPartnerSchema, eventShare, heldSeats, inPartnerSeats, logoMime, openSeats, partnerOfChannel, partnerScore, placeIsFree, rolesOf, signUpSchema,
} from '@/lib/events/partner-rules'

const f = { income: 1000, came: 10, brought: 4 }
describe('the money between us', () => {
  it('we collect: the share goes to the partner', () => {
    const r = eventShare([{ kind: 'PERCENT', value: 30 }, { kind: 'PER_BROUGHT', value: 25 }], f, false)
    expect(r.lines.map((l) => [l.amount, l.payer])).toEqual([[300, 'TECHNOVA'], [100, 'TECHNOVA']])
    expect(r.balance).toBe(-400)
  })
  it('the partner collects: the share is ours, the rent is still his', () => {
    const r = eventShare([{ kind: 'PERCENT', value: 60 }, { kind: 'RENT', value: 200 }], f, true)
    expect(r.balance).toBe(400)
  })
  it('a sponsor pays whoever collects; a negative income gives no share', () => {
    expect(eventShare([{ kind: 'SPONSOR', value: 5000 }], f, false).balance).toBe(5000)
    expect(eventShare([{ kind: 'PERCENT', value: 50 }], { ...f, income: -10 }, false).balance).toBe(0)
  })
  it('refuses the same kind twice, more than 100% and no role', () => {
    const ok = { partnerId: 'p1', roles: ['VENUE'], pieces: [{ kind: 'PERCENT', value: 20 }] }
    expect(eventPartnerSchema.safeParse(ok).success).toBe(true)
    expect(eventPartnerSchema.safeParse({ ...ok, pieces: [...ok.pieces, ...ok.pieces] }).success).toBe(false)
    expect(eventPartnerSchema.safeParse({ ...ok, pieces: [{ kind: 'PERCENT', value: 120 }] }).success).toBe(false)
    expect(eventPartnerSchema.safeParse({ ...ok, roles: [] }).success).toBe(false)
  })
})
describe('the calculator', () => {
  it('break-even and both sides', () => {
    const r = calculate({ children: 20, price: 100, fixed: 500, perChild: 20, pieces: [{ kind: 'PERCENT', value: 30 }], partnerCollects: false })
    expect(r).toMatchObject({ income: 2000, partner: 600, ours: 500, even: 10 })
  })
  it('never breaks even when each child loses', () => {
    expect(calculate({ children: 5, price: 10, fixed: 100, perChild: 20, pieces: [], partnerCollects: false }).even).toBeNull()
  })
  it('the partner collects', () => {
    expect(calculate({ children: 10, price: 100, fixed: 0, perChild: 0, pieces: [{ kind: 'PER_CHILD', value: 40 }], partnerCollects: true })).toMatchObject({ ours: 400, partner: 600 })
  })
})
describe('the kept seats', () => {
  const list = [{ partnerId: 'a', seats: 5, holdUntil: '2026-12-25', used: 2 }, { partnerId: 'b', seats: 4, holdUntil: null, used: 0 }, { partnerId: 'c', seats: null, holdUntil: null, used: 3 }]
  it('others wait, the owner does not, and the date frees them', () => {
    expect(heldSeats(list, '2026-12-20')).toBe(7)
    expect(heldSeats(list, '2026-12-20', 'a')).toBe(4)
    expect(heldSeats(list, '2026-12-26')).toBe(4)
    expect(openSeats(20, list, '2026-12-20')).toBe(13)
    expect(openSeats(3, list, '2026-12-20')).toBe(0)
    expect(openSeats(null, list, '2026-12-20')).toBeNull()
  })
  it('its price only while the whole family fits', () => {
    expect(inPartnerSeats(list[0], 3, '2026-12-25')).toBe(true)
    expect(inPartnerSeats(list[0], 4, '2026-12-25')).toBe(false)
    expect(inPartnerSeats(list[0], 1, '2026-12-26')).toBe(false)
    expect(inPartnerSeats(undefined, 1, '2026-12-20')).toBe(false)
  })
  it('reads the channel', () => {
    expect(partnerOfChannel('PARTNER:cmabc1234567')).toBe('cmabc1234567')
    expect(partnerOfChannel('PARTNER:cmabc1234567.B')).toBe('cmabc1234567')
    expect(partnerOfChannel('FB')).toBeNull()
  })
})
describe('score, places, settings, files', () => {
  it('score', () => {
    expect(partnerScore({ events: 0, cancelled: 0, ratings: [], lateStatements: 0, brought: 0 })).toBeNull()
    expect(partnerScore({ events: 2, cancelled: 1, ratings: [5, 4], lateStatements: 1, brought: 9 })).toBe(70)
  })
  it('free times and clashes', () => {
    const t = [{ day: 5, from: '10:00', to: '14:00' }]
    expect(placeIsFree([], 5, '11:00', '12:00')).toBeNull()
    expect(placeIsFree(t, 5, '11:00', '14:00')).toBe(true)
    expect(placeIsFree(t, 5, '13:00', '15:00')).toBe(false)
    expect(clashes([{ name: 'A', time: '16:00' }, { name: 'B', time: '18:00' }], '17:00', '18:00').map((x) => x.name)).toEqual(['A'])
  })
  it('settings fall back, roles are cleaned', () => {
    expect(cleanPartnerSettings({ packs: 'x' }).packs).toEqual(DEFAULT_PACKS)
    expect(rolesOf(['SPONSOR', 'BOSS', 'VENUE'])).toEqual(['VENUE', 'SPONSOR'])
  })
  it('logo by its bytes, sign-up', () => {
    expect(logoMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png')
    expect(logoMime(new TextEncoder().encode('<svg onload=x>'))).toBeNull()
    expect(signUpSchema.safeParse({ name: 'مكتبة', contactName: 'سارة', phone: '01000000000', email: '' }).success).toBe(true)
  })
})

describe('S1401: why the score is what it is', () => {
  it('says the rating, the late statements, the cancelled events and who came', async () => {
    const { scoreWhy } = await import('@/lib/events/partner-rules')
    expect(scoreWhy({ events: 0, cancelled: 0, ratings: [], lateStatements: 0, brought: 0 })).toEqual([])
    const w = scoreWhy({ events: 3, cancelled: 1, ratings: [5, 4], lateStatements: 2, brought: 12 })
    expect(w.map((x) => x.sign)).toEqual(['+', '-', '-', '+'])
    expect(w[0].ar).toContain('4.5')
    expect(w[3].ar).toContain('12')
    expect(scoreWhy({ events: 1, cancelled: 0, ratings: [], lateStatements: 0, brought: 0 })[0].ar).toContain('70')
  })
})

describe('S1398: the times worth trying', () => {
  it('uses the place\'s free times, else the usual times; never past midnight', async () => {
    const { candidateStarts } = await import('@/lib/events/partner-rules')
    expect(candidateStarts([], 3, 120).map((x) => x.start)).toEqual(['10:00', '13:00', '16:00', '18:00'])
    expect(candidateStarts([], 3, 120)[0].end).toBe('12:00')
    const free = [{ day: 5, from: '09:00', to: '14:00' }, { day: 6, from: '10:00', to: '12:00' }]
    expect(candidateStarts(free, 5, 120).map((x) => x.start)).toEqual(['09:00', '11:00'])
    expect(candidateStarts(free, 6, 180)).toEqual([])
    expect(candidateStarts(free, 1, 60)).toEqual([])
    expect(candidateStarts([], 3, 8 * 60).map((x) => x.start)).toEqual(['10:00', '13:00'])
  })
})
