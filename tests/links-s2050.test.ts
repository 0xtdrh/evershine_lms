import { describe, expect, it } from 'vitest'
import { autoAwards, autoRuleText, type Facts } from '@/lib/passport/rules'
import { NOTIFICATION_EVENTS } from '@/lib/notifications/events'
import { notificationHref } from '@/lib/notifications/links'
import { MARKETING_EVENTS } from '@/lib/whatsapp/rules'
import { MERGES } from '@/lib/navigation/sections'
import { SETTING_CARDS } from '@/lib/settings/registry'
import { REPORT_CARDS } from '@/lib/reports/registry'
import { GUIDE } from '@/lib/guide/content'
import { NAV_ITEMS, isNavItemVisible } from '@/app/dashboard/layout-client'
import { DEFAULT_PERMISSION_MATRIX as M } from '@/lib/rbac'
import { challengeSchema, kindStopped, readyList, READY_CHALLENGES } from '@/lib/nova/challenges-rules'

const facts = (x: Partial<Facts> = {}): Facts => ({
  joinedAt: new Date('2026-01-01'), levelsPassed: [], tracksGraduated: [], sessions: 0, perfectMonths: [], stars: 0, galleryProjects: 0,
  homeworkMonths: [], quizzesAbove90: 0, bestSkillPercent: null, referrals: 0, earlyRenewals: 0, hasActiveGroup: true, ...x,
})
const stamp = (rule: string, threshold: number) => ({ rule, threshold, repeatable: false })

describe('S2054 passport stamps from Nova and the brain gym', () => {
  it('NOVA_POINTS: given once the child reaches N points; never with no number', () => {
    expect(autoAwards(stamp('NOVA_POINTS', 500), facts({ novaXp: 499 }), new Date())).toEqual([])
    expect(autoAwards(stamp('NOVA_POINTS', 500), facts({ novaXp: 500 }), new Date())).toHaveLength(1)
    expect(autoAwards(stamp('NOVA_POINTS', 0), facts({ novaXp: 9999 }), new Date())).toEqual([])
    expect(autoAwards(stamp('NOVA_POINTS', 10), facts(), new Date())).toEqual([]) // older facts without the number
  })
  it('DAILY_DAYS: N different days played', () => {
    expect(autoAwards(stamp('DAILY_DAYS', 30), facts({ dailyDays: 29 }), new Date())).toEqual([])
    expect(autoAwards(stamp('DAILY_DAYS', 30), facts({ dailyDays: 30 }), new Date())).toHaveLength(1)
  })
  it('the rule sentence keeps the number (S870) with the right Arabic noun', () => {
    expect(autoRuleText('NOVA_POINTS', 2, true)).toBe('وصل لـ 2 نقطتين نوفا')
    expect(autoRuleText('DAILY_DAYS', 30, true)).toContain('30')
    expect(autoRuleText('DAILY_DAYS', 30, false)).toBe('Played the brain gym on 30 days')
  })
})

describe('S2051 / S2059 notifications and one-system registries', () => {
  const keys = new Set(NOTIFICATION_EVENTS.map((e) => e.key))
  it('the new family events are in the catalog, open a page, and Nova ones stop with «إيقاف» like the rank', () => {
    for (const k of ['NOVA_CHALLENGE', 'NOVA_BADGE', 'NOVA_STORE', 'LIVE_STARTED', 'TEST_RESULT']) {
      expect(keys.has(k as never), k).toBe(true)
      expect(notificationHref(k, 'tok', 'PARENT'), k).toBeTruthy()
    }
    for (const k of ['NOVA_CHALLENGE', 'NOVA_BADGE', 'NOVA_STORE']) expect(MARKETING_EVENTS.has(k)).toBe(true)
    expect(MARKETING_EVENTS.has('LIVE_STARTED')).toBe(false) // a live lesson is service, never «marketing»
    expect(notificationHref('TEST_RESULT', 'abc', 'PARENT')).toBe('/t/r/abc')
  })
  it('S2065 / S2066 / S2068 / S2063: cards, the Nova tab merge and the guide steps exist', () => {
    expect(SETTING_CARDS.some((c) => c.key === 'whatsapp' && c.href.startsWith('/dashboard/whatsapp'))).toBe(true)
    for (const k of ['nova', 'novaDaily', 'trials', 'familyAccounts', 'whatsapp']) expect(REPORT_CARDS.some((c) => c.key === k), k).toBe(true)
    expect(MERGES.some((m) => m.includes('Nova') && m.includes('Nova Daily'))).toBe(true)
    const hrefs = GUIDE.flatMap((s) => s.steps.map((x) => `${s.key}:${x.href ?? ''}`))
    for (const h of ['STUDENT:/dashboard/daily', 'STUDENT:/live', 'PARENT:/dashboard/daily/family', 'PARENT:/dashboard/certificates', 'TEACHER:/dashboard/nova?tab=challenges', 'BRANCH_MANAGER:/dashboard/ratings'])
      expect(hrefs, h).toContain(h)
  })

  it('S2080: the instructor has «Nova Challenges» in the menu, only while gamification is on', () => {
    const n = NAV_ITEMS.find((x) => x.name === 'Nova Challenges')!
    expect(n.href).toBe('/dashboard/nova?tab=challenges')
    expect(n.module).toBe('gamification')
    expect(isNavItemVisible(n, 'TEACHER', M.TEACHER as never)).toBe(true)
    expect(isNavItemVisible(n, 'TEACHER', { ...(M.TEACHER as Record<string, string[]>), gamification: [] } as never)).toBe(false)
    expect(isNavItemVisible(n, 'PARENT', M.PARENT as never)).toBe(false)
  })

  it('S2082: family challenges are stopped — none can be made, none offered as ready; the others keep their numbers', () => {
    const base = { titleAr: 'تحدي', metric: 'CLAIM', target: 1, scope: 'COMPANY', fromDate: '2026-12-20', toDate: '2026-12-26' }
    expect(challengeSchema.safeParse({ ...base, kind: 'FAMILY' }).success).toBe(false)
    expect(challengeSchema.safeParse({ ...base, kind: 'TEACHER' }).success).toBe(true)
    expect(kindStopped('FAMILY')).toBe(true)
    expect(kindStopped('TEACHER')).toBe(false)
    const list = readyList()
    expect(list.some((r) => r.kind === 'FAMILY')).toBe(false)
    expect(list.map((r) => r.i)).toEqual([0, 1, 2, 3, 4, 8, 9])
    expect(READY_CHALLENGES[9].kind).toBe('TEACHER')
  })
})
