import { describe, expect, it } from 'vitest'
import { monthCard, type CardInput } from '@/lib/reports/month-card'

const base: CardInput = { stats: { sessions: 8, present: 7, late: 1, absent: 0, excused: 0, pct: 100 }, perfect: true, result: null, lms: null }
const sk = (id: string, percent: number | null, items: number) => ({ id, nameEn: id, nameAr: `م-${id}`, percent, items })

describe('S1285 month card', () => {
  it('attendance counts late as attended', () => {
    const c = monthCard(base, true)
    expect([c.attended, c.held, c.pct, c.perfect]).toEqual([8, 8, 100, true])
  })
  it('top 3 skills ≥ 60% with their evidence, in the screen language', () => {
    const c = monthCard({ ...base, lms: { skills: { scores: [sk('a', 90, 4), sk('b', 55, 3), sk('c', 70, 2), sk('d', 80, 1), sk('e', 95, 0), sk('f', 61, 5)] } } }, true)
    expect(c.skills).toEqual([{ name: 'م-a', percent: 90, evidence: 4 }, { name: 'م-d', percent: 80, evidence: 1 }, { name: 'م-c', percent: 70, evidence: 2 }])
  })
  it('next step: passed > attendance > homework > practise > keep going; never «weak»', () => {
    expect(monthCard({ ...base, result: { passed: true } }, true).next.key).toBe('NEXT_LEVEL')
    expect(monthCard({ ...base, stats: { ...base.stats, present: 4, late: 0, absent: 4, pct: 50 } }, true).next.key).toBe('ATTENDANCE')
    expect(monthCard({ ...base, lms: { homework: { due: 4, handedInPct: 25 } } }, true).next.key).toBe('HOMEWORK')
    const pr = monthCard({ ...base, lms: { skills: { scores: [sk('loops', 30, 3), sk('x', 90, 2)] } } }, false)
    expect(pr.next.key).toBe('PRACTISE'); expect(pr.next.text).toContain('loops')
    expect(monthCard(base, true).next.key).toBe('KEEP_GOING')
    for (const ar of [true, false]) for (const r of [base, { ...base, result: { passed: true } }]) expect(monthCard(r, ar).next.text).not.toMatch(/ضعيف|weak/i)
  })
  it('the instructor words: the comment first, else the top phrase; first project', () => {
    expect(monthCard({ ...base, lms: { quote: { text: 'Great builder' }, topPhrase: { en: 'focused', ar: 'مركّز' }, projects: [{ titleEn: 'Car', titleAr: 'عربية' }] } }, true)).toMatchObject({ words: 'Great builder', project: 'عربية' })
    expect(monthCard({ ...base, lms: { topPhrase: { en: 'focused', ar: 'مركّز' } } }, true).words).toBe('مركّز')
  })
})
