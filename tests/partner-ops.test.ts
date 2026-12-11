import { describe, expect, it } from 'vitest'
import {
  arrivalFlag, arrivalMargin, cancelVerdict, cleanOps, collectProblem, daysIn, daysOffProblem, DEFAULT_OPS, hoursUntil, issueProblem, sessionForScan, topicsFor, type CancelAsk,
} from '@/lib/partner-portal/ops-rules'

const ask = (over: Partial<CancelAsk> = {}): CancelAsk => ({ rule: 'ASK', today: '2026-12-11', nowTime: '10:00', day: '2026-12-14', sessionTime: '16:00', alreadyOff: false, recorded: false, openSame: false, approvedThisMonth: 0, text: 'The hall is booked for an exam', ...over })

describe('partners B2-b: day-to-day rules', () => {
  it('settings: defaults and limits', () => {
    expect(cleanOps(undefined)).toEqual(DEFAULT_OPS)
    expect(cleanOps({ cancelPerMonth: 0, noticeHours: 500, arrivalWindowMinutes: 5 })).toEqual({ cancelPerMonth: 0, noticeHours: 24, arrivalWindowMinutes: 90 })
  })
  it('hours until a session, across days', () => {
    expect(hoursUntil('2026-12-11', '10:00', '2026-12-11', '16:30')).toBe(6.5)
    expect(hoursUntil('2026-12-11', '22:00', '2026-12-12', '09:00')).toBe(11)
    expect(hoursUntil('2026-12-11', '17:00', '2026-12-11', '16:00')).toBe(-1)
  })
  it('«this session cannot be held»: a normal request waits for us', () => {
    expect(cancelVerdict(ask(), DEFAULT_OPS)).toEqual({ ok: true, urgent: false, overLimit: false, direct: false })
  })
  it('less than a day before = urgent; a third one this month = over the number', () => {
    expect(cancelVerdict(ask({ day: '2026-12-11' }), DEFAULT_OPS)).toMatchObject({ ok: true, urgent: true })
    expect(cancelVerdict(ask({ approvedThisMonth: 2 }), DEFAULT_OPS)).toMatchObject({ ok: true, overLimit: true })
  })
  it('the DIRECT rule cancels at once only with notice and inside the monthly number', () => {
    expect(cancelVerdict(ask({ rule: 'DIRECT' }), DEFAULT_OPS)).toMatchObject({ direct: true })
    expect(cancelVerdict(ask({ rule: 'DIRECT', day: '2026-12-11' }), DEFAULT_OPS)).toMatchObject({ direct: false, urgent: true })
    expect(cancelVerdict(ask({ rule: 'DIRECT', approvedThisMonth: 2 }), DEFAULT_OPS)).toMatchObject({ direct: false, overLimit: true })
  })
  it('refused: closed rule, a passed day, no session that day, already held / off / asked, no reason, already started', () => {
    const no = (o: Partial<CancelAsk>) => { const v = cancelVerdict(ask(o), DEFAULT_OPS); return 'message' in v ? v.message : 'OK' }
    expect(no({ rule: 'CLOSED' })).toMatch(/TechNova directly/)
    expect(no({ day: '2026-12-10' })).toMatch(/passed/)
    expect(no({ day: '2027-03-01' })).toMatch(/far ahead/)
    expect(no({ day: 'soon' })).toMatch(/Choose the day/)
    expect(no({ sessionTime: null })).toMatch(/no session/)
    expect(no({ recorded: true })).toMatch(/already held/)
    expect(no({ alreadyOff: true })).toMatch(/already cancelled/)
    expect(no({ openSame: true })).toMatch(/already asked/)
    expect(no({ text: 'no' })).toMatch(/reason/)
    expect(no({ day: '2026-12-11', sessionTime: '09:00' })).toMatch(/started/)
  })
  it('the body\'s days off', () => {
    expect(daysOffProblem('2026-12-11', '2026-12-20', '2026-12-24', 'Mid-year exams')).toBeNull()
    expect(daysOffProblem('2026-12-11', '2026-12-24', '2026-12-20', 'Mid-year exams')).toMatch(/before/)
    expect(daysOffProblem('2026-12-11', '2026-12-01', '2026-12-02', 'Mid-year exams')).toMatch(/passed/)
    expect(daysOffProblem('2026-12-11', '2026-12-20', '2027-02-20', 'Mid-year exams')).toMatch(/31 days/)
    expect(daysOffProblem('2026-12-11', '2026-12-20', '2026-12-24', 'x')).toMatch(/Write/)
    expect(daysOffProblem('2026-12-11', '20/12/2026', '2026-12-24', 'Mid-year exams')).toMatch(/Choose/)
    expect(daysIn('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
  it('problems: the place answers for the hall, we answer for the curriculum', () => {
    expect(topicsFor('STAFF')).toContain('PROJECTOR')
    expect(topicsFor('STAFF')).not.toContain('CURRICULUM')
    expect(issueProblem('STAFF', 'AC', 'The air conditioning is off')).toBeNull()
    expect(issueProblem('PARTNER', 'AC', 'The air conditioning is off')).toMatch(/Choose/)
    expect(issueProblem('PARTNER', 'CURRICULUM', 'Lesson 4 has no slides')).toBeNull()
    expect(issueProblem('STAFF', 'INTERNET', 'no')).toMatch(/Describe/)
    expect(issueProblem('STAFF', '<script>', 'something long enough')).toMatch(/Choose/)
  })
  it('arrival: the scan belongs to the nearest session inside the window; no scan is only a flag', () => {
    const s = [{ time: '14:00', id: 'a' }, { time: '16:00', id: 'b' }]
    expect(sessionForScan(s, '15:45', DEFAULT_OPS)?.id).toBe('b')
    expect(sessionForScan(s, '14:20', DEFAULT_OPS)?.id).toBe('a')
    expect(sessionForScan(s, '10:00', DEFAULT_OPS)).toBeNull()
    expect(arrivalMargin('16:00', '15:45')).toBe(15)
    expect(arrivalFlag('16:00', '15:45')).toBe('ON_TIME')
    expect(arrivalFlag('16:00', '16:00')).toBe('ON_TIME')
    expect(arrivalFlag('16:00', '16:12')).toBe('LATE')
    expect(arrivalFlag('16:00', null)).toBe('NO_SCAN')
  })
  it('family money the body noted: never above what is due (with what is waiting), a real recent day', () => {
    const ok = { amount: 300, method: 'Cash', paidOn: '2026-12-11' }
    expect(collectProblem(500, 0, ok, '2026-12-11')).toBeNull()
    expect(collectProblem(500, 300, ok, '2026-12-11')).toMatch(/More than what is due \(200\)/)
    expect(collectProblem(0, 0, ok, '2026-12-11')).toMatch(/Nothing is due/)
    expect(collectProblem(500, 0, { ...ok, amount: 0 }, '2026-12-11')).toMatch(/amount/)
    expect(collectProblem(500, 0, { ...ok, amount: '1e9' }, '2026-12-11')).toMatch(/More than/)
    expect(collectProblem(500, 0, { ...ok, paidOn: '2026-12-12' }, '2026-12-11')).toMatch(/future/)
    expect(collectProblem(500, 0, { ...ok, paidOn: '2026-10-01' }, '2026-12-11')).toMatch(/old/)
    expect(collectProblem(500, 0, { ...ok, method: '' }, '2026-12-11')).toMatch(/how/)
  })
})
