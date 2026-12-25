import { describe, expect, it } from 'vitest'
import { bestState, guideState, readWeekCode } from '@/lib/guide-access/rules'
import { cleanMarks, markItems, skillScores, skillsToMark } from '@/lib/skills/calc'
import { resolvePrefs } from '@/lib/partners/settings-rules'

const R = { window: true, before: 2, after: 1, weekFile: false }, D = { date: '2027-01-10', fileOpened: false, emergencyOn: null }
describe('2-د: the guide of a partner’s teacher', () => {
  it('opens two days before the session and closes a day after', () => {
    expect(['2027-01-07', '2027-01-08', '2027-01-10', '2027-01-11', '2027-01-12'].map((t) => guideState(t, R, D).why ?? 'OPEN')).toEqual(['EARLY', 'OPEN', 'OPEN', 'OPEN', 'CLOSED'])
    expect(guideState('2027-01-07', R, D).opensOn).toBe('2027-01-08')
    expect(guideState('2027-01-07', R, { ...D, date: null }).why).toBe('NO_DATE')
    expect(guideState('2020-01-01', { ...R, window: false }, { ...D, date: null }).open).toBe(true)
  })
  it('the printed file is asked for inside the days only; the emergency number opens today and tomorrow whatever the date', () => {
    const F = { ...R, weekFile: true }
    expect(guideState('2027-01-09', F, D).why).toBe('NEEDS_FILE')
    expect(guideState('2027-01-09', F, { ...D, fileOpened: true }).open).toBe(true)
    expect(guideState('2027-01-20', F, { ...D, fileOpened: true }).why).toBe('CLOSED')
    expect(['2027-02-01', '2027-02-02', '2027-02-03'].map((t) => guideState(t, F, { ...D, emergencyOn: '2027-02-01' }).open)).toEqual([true, true, false])
  })
  it('two groups: open when one is; a session of nobody’s group is closed', () => {
    expect(bestState([guideState('2027-01-07', R, D), guideState('2027-01-10', R, D)]).open).toBe(true)
    expect(bestState([]).open).toBe(false)
  })
  it('reads the link, the code and six numbers (Arabic digits too), nothing else', () => {
    expect(readWeekCode('https://x.y/dashboard/week-file?code=WK-ABCDE23456')).toBe('WK-ABCDE23456')
    expect(readWeekCode(' ٠١٢٣٤٥ ')).toBe('012345')
    expect([readWeekCode('TN-KIT-1'), readWeekCode('12345'), readWeekCode("WK-' OR 1=1")]).toEqual([null, null, null])
  })
  it('a nursery starts with the window and one device; others with nothing', () => {
    const c = { company: {}, kinds: {} }
    expect(resolvePrefs(c, 'NURSERY', null).guide).toEqual({ window: true, before: 2, after: 1, weekFile: false, oneDevice: true })
    expect(resolvePrefs(c, 'SCHOOL', null).guide.window).toBe(false)
    expect(resolvePrefs(c, 'NURSERY', { guide: { window: false, before: 99 } }).guide).toMatchObject({ window: false, before: 2 })
  })
  it('the marks after a session feed the skills chart', () => {
    const C = [{ id: 'a', nameEn: 'A', nameAr: '' }, { id: 'b', nameEn: 'B', nameAr: '' }]
    expect(skillScores([{ a: true, b: false }, { a: true }, null, 'x'].flatMap(markItems), C).map((s) => [s.percent, s.items])).toEqual([[100, 2], [0, 1]])
    expect(skillsToMark(C, ['b']).map((s) => s.id)).toEqual(['b'])
    expect(skillsToMark(C, []).length).toBe(2)
    expect(cleanMarks({ a: true, zz: true }, ['a'])).toEqual({ a: true })
    expect(cleanMarks({}, ['a'])).toBeNull()
  })
})
