import { describe, expect, it } from 'vitest'
import { DEFAULT_TEXTS } from '@/lib/register/settings'
import { feedbackNeedsCall, feedbackSchema, feedbackSummary, time12, welcomeIcs, welcomeMessage, type WelcomeCard } from '@/lib/register/welcome'

const card = (p: Partial<WelcomeCard> = {}): WelcomeCard => ({
  bookingId: 'bk_123456', childName: 'Omar', course: { en: 'Robotics', ar: 'روبوتيكس' }, groupName: 'R1', online: false,
  firstSession: { date: '2026-12-12', time: '18:30' }, place: { name: 'Hurghada', address: 'Sheraton St.', mapUrl: 'https://maps.example/x' },
  onlineUrl: null, bring: DEFAULT_TEXTS.welcomeBring, confirmed: true, ...p,
})

describe('registration د5 — welcome card (S420)', () => {
  it('12-hour times in both languages', () => {
    expect(time12('18:30', 'en')).toBe('6:30 pm')
    expect(time12('09:05', 'ar')).toBe('9:05 ص')
    expect(time12('00:00', 'en')).toBe('12:00 am')
  })

  it('the WhatsApp text: first session, place + map, what to bring, the link; no time → «we will call you»', () => {
    const t = welcomeMessage(card(), 'ar', 'السبت 12/12', 'https://x/w')
    expect(t).toContain('أول حصة: السبت 12/12 الساعة 6:30 م')
    expect(t).toContain('Hurghada — Sheraton St.')
    expect(t).toContain('https://maps.example/x')
    expect(t).toContain('تجيب معاك')
    expect(t.endsWith('https://x/w')).toBe(true)
    expect(welcomeMessage(card({ firstSession: null }), 'ar', null, 'l')).toContain('هنكلّمك')
    const online = welcomeMessage(card({ online: true }), 'en', 'Sat', 'l')
    expect(online).toContain('Online')
    expect(online).not.toContain('Hurghada')
  })

  it('the calendar file is in UTC (Cairo 18:30 in December = 16:30Z), lasts the session, reminds 2 h before', () => {
    const ics = welcomeIcs(card(), { minutes: 90, now: new Date('2026-12-06T10:00:00Z'), description: 'hi, there; ok' })!
    expect(ics).toContain('DTSTART:20261212T163000Z')
    expect(ics).toContain('DTEND:20261212T180000Z')
    expect(ics).toContain('TRIGGER:-PT2H')
    expect(ics).toContain('DESCRIPTION:hi\\, there\\; ok')
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true)
    expect(welcomeIcs(card({ firstSession: null }), { minutes: 60, now: new Date(), description: '' })).toBeNull()
  })
})

describe('registration د5 — «was registering easy?» (S434)', () => {
  it('only 1–2 need a call (owner: 3 is fine)', () => {
    expect([1, 2, 3, 4, 5].map(feedbackNeedsCall)).toEqual([true, true, false, false, false])
  })
  it('the summary: average, low answers, spread', () => {
    expect(feedbackSummary([5, 4, 1, 5])).toEqual({ count: 4, average: 3.8, low: 1, byScore: [1, 0, 0, 1, 2] })
    expect(feedbackSummary([]).average).toBeNull()
  })
  it('a score outside 1–5 is refused', () => {
    expect(feedbackSchema.safeParse({ bookingId: 'bk_123456', score: 6 }).success).toBe(false)
    expect(feedbackSchema.safeParse({ bookingId: 'bk_123456', score: 4, note: 'سهل' }).success).toBe(true)
  })
})

describe('C03 (11/12): recorded course welcome', () => {
  it('no first session / bring / calendar — the lessons are open', () => {
    const t = welcomeMessage(card({ recorded: true, firstSession: null }), 'ar', null, 'l')
    expect(t).toContain('الدروس مفتوحة')
    expect(t).not.toMatch(/هنكلّمك|تجيب معاك|لينك الحصة/)
    expect(welcomeIcs(card({ recorded: true }), { minutes: 60, now: new Date(), description: 'x' })).toBeNull()
  })
})
