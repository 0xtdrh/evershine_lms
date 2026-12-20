import { describe, it, expect } from 'vitest'
import { pickNumbers, cleanSetting, cleanKeys, changePct, attentionFor, NUMBERS, COMPANY_DEFAULT, SCREENS, ATTENTION } from '@/lib/screens/numbers'
import { TASK_KEYS } from '@/lib/today/catalog'

const all = () => true
const noMoney = (n: string) => n !== 'money'

describe('screens batch 1 — key numbers (S366)', () => {
  it('role default, then the title’s own pick wins', () => {
    expect(pickNumbers('students', { role: 'SECRETARY' }, { titles: {} }, all)).toEqual(['NEW_MONTH', 'OVERDUE', 'NO_GROUP', 'ACTIVE'])
    expect(pickNumbers('students', { role: 'SECRETARY', jobTitleId: 't1' }, { titles: { t1: { students: ['AT_RISK', 'ACTIVE'] } } }, all)).toEqual(['AT_RISK', 'ACTIVE'])
    // a title with no choice for this screen = the role's numbers
    expect(pickNumbers('groups', { role: 'SECRETARY', jobTitleId: 't1' }, { titles: { t1: { students: ['ACTIVE'] } } }, all)).toEqual(['RUNNING', 'SOON', 'FULL', 'NO_TEACHER'])
  })
  it('a number the person may not see is dropped and the catalog fills the gap', () => {
    const got = pickNumbers('students', { role: 'SECRETARY' }, { titles: {} }, noMoney)
    expect(got).not.toContain('OVERDUE')
    expect(got).toHaveLength(4)
    expect(pickNumbers('collection', { role: 'SECRETARY' }, { titles: {} }, noMoney)).toEqual([])
  })
  it('unknown roles get the company default; never more than 4', () => {
    for (const s of SCREENS) {
      const got = pickNumbers(s, { role: 'MARKETING' }, { titles: {} }, all)
      expect(got.slice(0, COMPANY_DEFAULT[s].length)).toEqual(COMPANY_DEFAULT[s])
      expect(got.length).toBeLessThanOrEqual(4)
    }
  })
  it('cleans the stored setting', () => {
    expect(cleanKeys('students', ['ACTIVE', 'ACTIVE', 'NOPE', 3, 'OVERDUE', 'PARTIAL', 'AT_RISK', 'NO_GROUP'])).toEqual(['ACTIVE', 'OVERDUE', 'PARTIAL', 'AT_RISK'])
    expect(cleanSetting({ titles: { a: { students: ['X'], groups: ['FULL'] }, b: { students: [] }, '': { tasks: ['LATE'] } } })).toEqual({ titles: { a: { groups: ['FULL'] } } })
    expect(cleanSetting(null)).toEqual({ titles: {} })
  })
  it('change % and the attention line', () => {
    expect(changePct(12, 10)).toBe(20)
    expect(changePct(5, 0)).toBeNull()
    expect(attentionFor('students', [{ key: 'deskFixList', count: 3 }, { key: 'followUps', count: 0 }])?.key).toBe('deskFixList')
    expect(attentionFor('tasks', [{ key: 'proofs', count: 9 }])).toBeNull()
  })
  it('every default key exists in the catalog', () => {
    for (const s of SCREENS) for (const k of COMPANY_DEFAULT[s]) expect(NUMBERS[s].some((n) => n.key === k)).toBe(true)
  })
  it('batch 3: the five new screens have numbers, defaults and a real «waiting for you» line', () => {
    for (const s of ['attendance', 'invoices', 'waiting', 'crm', 'complaints'] as const) {
      expect(SCREENS).toContain(s)
      expect(NUMBERS[s].length).toBeGreaterThanOrEqual(4)
      expect(COMPANY_DEFAULT[s].length).toBeGreaterThan(0)
    }
    for (const s of SCREENS) for (const k of ATTENTION[s]) expect((TASK_KEYS as readonly string[]).includes(k), `${s}: ${k}`).toBe(true)
    // invoice numbers are money: a person without money rights gets none
    expect(pickNumbers('invoices', { role: 'SECRETARY' }, { titles: {} }, noMoney)).toEqual([])
    expect(pickNumbers('crm', { role: 'SECRETARY' }, { titles: {} }, noMoney).length).toBeGreaterThan(0)
  })
  it('3-ج: ten more screens, every key unique on its screen, and the screen permission covers its money', () => {
    const ten = ['renewals', 'wallet', 'refunds', 'expenses', 'treasury', 'staff', 'leaves', 'announcements', 'sessionReports', 'levelResults'] as const
    for (const s of ten) {
      expect(SCREENS).toContain(s)
      expect(NUMBERS[s].length).toBeGreaterThanOrEqual(3)
      expect(new Set(NUMBERS[s].map((n) => n.key)).size).toBe(NUMBERS[s].length)
      expect(COMPANY_DEFAULT[s].length).toBeGreaterThan(0)
      // no extra money gate here: the screen's own permission (wallet / refunds / expenses / treasury) already allows it
      expect(pickNumbers(s, { role: 'SECRETARY' }, { titles: {} }, noMoney).length).toBeGreaterThan(0)
    }
    expect(SCREENS.length).toBe(20) // S1126: + partners
  })
})

describe('S1039 count instead of a big percent', () => {
  it('a small period before gives the count; 10 or more keeps the percent', async () => {
    const { changeByCount } = await import('@/lib/screens/numbers')
    expect(changeByCount(13, 2)).toBe(11)
    expect(changeByCount(1, 3)).toBe(-2)
    expect(changeByCount(30, 10)).toBeNull()
    expect(changeByCount(5, 0)).toBeNull()
  })
})
