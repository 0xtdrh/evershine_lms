import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { isGone, payloadOf, urlFor } from '@/lib/push/rules'
import { exempt, isActive } from '@/lib/maintenance/rules'
import { TOUR, tourFor } from '@/lib/guide/tour'
import { canAnswer, DEFAULT_FIRST_WEEK, firstWeekReport, needsStaff, stepsDue, summaryText } from '@/lib/first-week/rules'
import { ownerSummarySchema, summaryMessage, tileValue, waMeLink } from '@/lib/owner-summary/rules'

const D = (s: string) => new Date(s)

describe('owner 5/12 step 2 — phone notifications', () => {
  it('Arabic first, cut to what a phone shows, tag per item', () => {
    const p = payloadOf({ userId: 'u', title: 'Invoice', message: 'x'.repeat(300), titleAr: 'فاتورة جديدة', messageAr: 'م'.repeat(300), type: 'INVOICE_NEW', relatedId: 'inv1' })
    expect(p.title).toBe('فاتورة جديدة')
    expect(p.body.length).toBe(160)
    expect(p.tag).toBe('INVOICE_NEW:inv1')
    expect(payloadOf({ userId: 'u', title: 'Hi', message: 'there', type: 'X' }).title).toBe('Hi')
  })
  it('a tap opens the right page; gone subscriptions are removed', () => {
    expect(urlFor('SALARY_SLIP_ISSUED')).toBe('/dashboard/my-salary') // S2677: my own slip opens my page
    expect(urlFor('ATTENDANCE_ABSENT')).toBe('/dashboard')
    expect(isGone(410)).toBe(true)
    expect(isGone(404)).toBe(true)
    expect(isGone(500)).toBe(false)
  })
})

describe('owner 5/12 step 2 — maintenance mode', () => {
  it('on until the end time', () => {
    const now = D('2026-12-05T10:00:00Z')
    expect(isActive({ on: false }, now)).toBe(false)
    expect(isActive({ on: true }, now)).toBe(true)
    expect(isActive({ on: true, until: '2026-12-05T09:00:00Z' }, now)).toBe(false)
    expect(isActive({ on: true, until: '2026-12-05T11:00:00Z' }, now)).toBe(true)
  })
  it('the public site, sign-in, health, cron and webhooks keep working', () => {
    for (const p of ['/', '/login', '/app', '/maintenance', '/api/public/maintenance', '/api/auth/session', '/api/health', '/api/cron/daily', '/api/webhooks/paymob', '/api/admin/maintenance']) expect(exempt(p), p).toBe(true)
    for (const p of ['/dashboard', '/dashboard/students', '/api/students', '/api/notifications/counts']) expect(exempt(p), p).toBe(false)
  })
})

describe('owner 5/12 step 2 — staff tour', () => {
  it('every staff role has 3-6 cards, each link opens a real page', () => {
    for (const r of ['SECRETARY', 'TEACHER', 'ACCOUNTANT', 'BRANCH_MANAGER', 'ADMIN']) expect(tourFor(r)?.length ?? 0, r).toBeGreaterThanOrEqual(3)
    expect(tourFor('PARENT')).toBeNull()
    for (const [role, cards] of Object.entries(TOUR)) {
      expect(cards.length, role).toBeLessThanOrEqual(6)
      for (const c of cards) {
        expect(c.ar.length && c.bodyAr.length, `${role} ${c.en}`).toBeTruthy()
        if (c.href) expect(existsSync(`app${c.href.split(/[?#]/)[0]}/page.tsx`), `${role} → ${c.href}`).toBe(true)
      }
    }
  })
})

describe('owner 5/12 — first week of a new family', () => {
  const none = { welcomedAt: null, askedAt: null, answeredAt: null, summaryAt: null }
  const joined = D('2026-12-01T08:00:00Z'), first = D('2026-12-02T00:00:00Z')
  it('welcome at once; ask the day after the first session; summary after 7 days', () => {
    expect(stepsDue(none, { joinedAt: joined, firstSessionAt: null, guaranteeOn: false }, D('2026-12-01T09:00:00Z'), DEFAULT_FIRST_WEEK)).toEqual(['WELCOME'])
    expect(stepsDue({ ...none, welcomedAt: joined }, { joinedAt: joined, firstSessionAt: first, guaranteeOn: false }, D('2026-12-03T07:00:00Z'), DEFAULT_FIRST_WEEK)).toEqual(['ASK'])
    expect(stepsDue({ ...none, welcomedAt: joined, askedAt: joined }, { joinedAt: joined, firstSessionAt: first, guaranteeOn: false }, D('2026-12-09T07:00:00Z'), DEFAULT_FIRST_WEEK)).toEqual(['SUMMARY'])
  })
  it('the guarantee asks its own question; late steps are skipped; off = nothing', () => {
    expect(stepsDue({ ...none, welcomedAt: joined }, { joinedAt: joined, firstSessionAt: first, guaranteeOn: true }, D('2026-12-03T07:00:00Z'), DEFAULT_FIRST_WEEK)).toEqual([])
    expect(stepsDue(none, { joinedAt: joined, firstSessionAt: first, guaranteeOn: false }, D('2026-12-20T07:00:00Z'), DEFAULT_FIRST_WEEK)).toEqual([])
    expect(stepsDue(none, { joinedAt: joined, firstSessionAt: first, guaranteeOn: false }, D('2026-12-03T07:00:00Z'), { ...DEFAULT_FIRST_WEEK, enabled: false })).toEqual([])
  })
  it('answer window, who is told, summary, report', () => {
    expect(canAnswer({ askedAt: D('2026-12-03T07:00:00Z'), answeredAt: null }, D('2026-12-05T07:00:00Z'))).toBe(true)
    expect(canAnswer({ askedAt: D('2026-12-03T07:00:00Z'), answeredAt: null }, D('2026-12-10T07:00:00Z'))).toBe(false)
    expect(canAnswer({ askedAt: D('2026-12-03T07:00:00Z'), answeredAt: D('2026-12-03T08:00:00Z') }, D('2026-12-04T07:00:00Z'))).toBe(false)
    expect(needsStaff('HAPPY')).toBe(false)
    expect(needsStaff('TALK') && needsStaff('UNHAPPY')).toBe(true)
    expect(summaryText('Ali', 2, 2).ar).toContain('حضور كامل')
    expect(summaryText('Ali', 1, 2).ar).toBe('أول أسبوع لـ Ali: حضر 1 من 2 حصتين.')
    expect(firstWeekReport([{ askedAt: joined, answer: 'HAPPY' }, { askedAt: joined, answer: null }, { askedAt: null, answer: null }])).toMatchObject({ families: 3, asked: 2, answered: 1, happy: 1, answerPct: 50 })
  })
})

describe('owner 5/12 — owner morning WhatsApp summary', () => {
  it('Arabic lines with a mark per tone, change arrows, attention, link', () => {
    const t = summaryMessage({
      today: '2026-12-05', sessionsToday: 12, waiting: 3, link: 'https://x/dashboard/owner-board',
      tiles: [
        { ar: 'الطلاب النشطين', value: 120, unit: 'count', tone: 'good', change: 5, changeIsPoints: false },
        { ar: 'التحصيل من المستحق', value: 72, unit: 'pct', tone: 'warn', change: -4, changeIsPoints: true },
        { ar: 'الفلوس المتأخرة', value: 15500, unit: 'money', tone: 'bad', change: null, changeIsPoints: false },
      ],
      attention: [{ ar: 'التجديد قليل', level: 'bad' }],
    })
    expect(t).toContain('📅 حصص النهارده: 12 · مستنياك: 3')
    expect(t).toContain('✅ الطلاب النشطين: 120 (↑ 5%)')
    expect(t).toContain('⚠️ التحصيل من المستحق: 72% (↓ 4 نقطة)')
    expect(t).toContain('🔴 الفلوس المتأخرة: 15,500 ج.م')
    expect(t).toContain('محتاج انتباهك:')
    expect(t.endsWith('https://x/dashboard/owner-board')).toBe(true)
  })
  it('values, mobiles and the wa.me link', () => {
    expect(tileValue({ value: null, unit: 'count' })).toBe('—')
    expect(ownerSummarySchema.safeParse({ phones: ['01012345678', '+201012345678'] }).success).toBe(true)
    expect(ownerSummarySchema.safeParse({ phones: ['abc'] }).success).toBe(false)
    expect(ownerSummarySchema.safeParse({ phones: ['01012345678', '01012345679', '01012345670', '01012345671'] }).success).toBe(false)
    expect(waMeLink('01012345678', 'أهلا')).toBe(`https://wa.me/201012345678?text=${encodeURIComponent('أهلا')}`)
  })
})
