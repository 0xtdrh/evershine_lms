import { describe, expect, it } from 'vitest'
import {
  ageOn, askProblem, birthOf, cleanGrowth, countsForIncentive, DEFAULT_GROWTH, incentiveDue, leadOf, maskMobile, mobileOf, monthRange, monthsBack, noticeProblem, openGroupSuggested, readClassList, reportMonth,
} from '@/lib/partner-portal/growth-rules'

const T = '2026-12-11'
describe('partners B3: registration + reports rules', () => {
  it('settings: defaults and limits', () => {
    expect(cleanGrowth(null)).toEqual(DEFAULT_GROWTH)
    expect(cleanGrowth({ incentivePerStudent: 50, monthsToCount: 0, waitingForGroup: 1 })).toEqual({ incentivePerStudent: 50, monthsToCount: 2, waitingForGroup: 8 })
    expect(cleanGrowth({ incentivePerStudent: -5 }).incentivePerStudent).toBe(0)
  })
  it('a mobile in any shape people type it (and Excel loses the first 0)', () => {
    expect(mobileOf('01012345678')).toBe('01012345678')
    expect(mobileOf('+20 101 234 5678')).toBe('01012345678')
    expect(mobileOf('00201012345678')).toBe('01012345678')
    expect(mobileOf(1012345678)).toBe('01012345678')
    expect(mobileOf('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678')
    expect(mobileOf('0131234567')).toBeNull()
    expect(mobileOf('01312345678')).toBeNull()
    expect(mobileOf('')).toBeNull()
  })
  it('birth dates: both shapes, real days only', () => {
    expect(birthOf('2016-03-09')).toBe('2016-03-09')
    expect(birthOf('9/3/2016')).toBe('2016-03-09')
    expect(birthOf('31/02/2016')).toBeNull()
    expect(birthOf('2016')).toBeNull()
    expect(ageOn('2016-12-12', T)).toBe(9)
    expect(ageOn('2016-12-11', T)).toBe(10)
  })
  it('one child: cleaned, or what is wrong', () => {
    expect(leadOf({ childName: '  Omar   Adel ', phone: '1012345678', birthDate: '9/3/2016', parentName: 'Adel', className: '3B' }, T)).toEqual({ ok: true, lead: { childName: 'Omar Adel', birthDate: '2016-03-09', parentName: 'Adel', phone: '01012345678', className: '3B', note: null } })
    const no = (v: Parameters<typeof leadOf>[0]) => { const r = leadOf(v, T); return 'message' in r ? r.message : 'OK' }
    expect(no({ childName: 'O', phone: '01012345678' })).toMatch(/child/)
    expect(no({ childName: '01012345678', phone: '01012345678' })).toMatch(/child/)
    expect(no({ childName: 'Omar', phone: '123' })).toMatch(/mobile/)
    expect(no({ childName: 'Omar', phone: '01012345678', birthDate: 'soon' })).toMatch(/birth/)
    expect(no({ childName: 'Omar', phone: '01012345678', birthDate: '2025-01-01' })).toMatch(/between 3 and 25/)
    expect(no({ childName: 'Omar', phone: '01012345678' })).toBe('OK')
    const x = leadOf({ childName: '<b>Omar</b>', phone: '01012345678' }, T)
    expect('lead' in x && x.lead.childName).toBe('b Omar /b')
  })
  it('a class list: Arabic or English headers, bad rows listed with their row number, the same child once', () => {
    const r = readClassList([
      ['اسم الطالب', 'الفصل', 'موبايل ولي الأمر', 'تاريخ الميلاد'],
      ['سارة أحمد', '2أ', '01012345678', '5/6/2017'],
      ['', '', '', ''],
      ['عمر', '2أ', '123', ''],
      ['سارة أحمد', '2أ', '1012345678', ''],
      ['يوسف علي', '2ب', 1112345678, ''],
    ], T)
    expect(r.good.map((g) => [g.childName, g.phone, g.className, g.birthDate])).toEqual([['سارة أحمد', '01012345678', '2أ', '2017-06-05'], ['يوسف علي', '01112345678', '2ب', null]])
    expect(r.bad.map((b) => b.row)).toEqual([4, 5])
    expect(readClassList([['Name', 'Class']], T).problem).toMatch(/first row/)
    expect(readClassList([], T).problem).toMatch(/empty/)
    expect(readClassList([['name', 'mobile'], ...Array.from({ length: 301 }, (_, i) => [`Kid ${i}`, '01012345678'])], T).problem).toMatch(/300/)
  })
  it('the body sees only the end of a mobile it typed', () => {
    expect(maskMobile('01012345678')).not.toContain('0101234')
    expect(maskMobile('01012345678').endsWith('678')).toBe(true)
  })
  it('«open a new group?» and the incentive', () => {
    expect(openGroupSuggested(7, DEFAULT_GROWTH)).toBe(false)
    expect(openGroupSuggested(8, DEFAULT_GROWTH)).toBe(true)
    expect(countsForIncentive('2026-10-01', true, T, DEFAULT_GROWTH)).toBe(true)
    expect(countsForIncentive('2026-11-01', true, T, DEFAULT_GROWTH)).toBe(false)
    expect(countsForIncentive('2026-06-01', false, T, DEFAULT_GROWTH)).toBe(false)
    expect(countsForIncentive(null, true, T, DEFAULT_GROWTH)).toBe(false)
    expect(incentiveDue(3, { ...DEFAULT_GROWTH, incentivePerStudent: 100 })).toBe(300)
  })
  it('requests and notices need real text', () => {
    expect(askProblem('COMPLAINT', 'The invoice of last month is wrong')).toBeNull()
    expect(askProblem('PRAISE', 'The invoice of last month is wrong')).toMatch(/Choose/)
    expect(askProblem('ADMIN', 'short')).toMatch(/more/)
    expect(noticeProblem('Hi', 'New term dates')).toMatch(/title/)
    expect(noticeProblem('New term', 'Starts on the 1st of February')).toBeNull()
  })
  it('report months: real, not in the future, at most two years back', () => {
    expect(reportMonth('2026-11', T)).toBe('2026-11')
    expect(reportMonth('2026-12', T)).toBe('2026-12')
    expect(reportMonth('2027-01', T)).toBeNull()
    expect(reportMonth('2024-11', T)).toBeNull()
    expect(reportMonth('2026-13', T)).toBeNull()
    expect(reportMonth(undefined, T)).toBeNull()
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthsBack('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
})

describe('odd input', () => {
  it('an object sent as the name is not a name', async () => {
    const { leadOf } = await import('@/lib/partner-portal/growth-rules')
    expect(leadOf({ childName: { x: 1 } as unknown as string, phone: '01077713898' }, '2026-12-11').ok).toBe(false)
  })
})
