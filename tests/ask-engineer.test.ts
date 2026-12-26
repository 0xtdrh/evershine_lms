import { describe, expect, it } from 'vitest'
import { ASK_DEFAULTS, askProblem, fixedProblem, late, mergeAskSettings, repeatedNow, replyNumbers } from '@/lib/ask/rules'

const T = new Date('2026-12-26T10:00:00Z'), h = (n: number) => new Date(T.getTime() + n * 3_600_000)
describe('ask the engineer (S2769)', () => {
  it('bad settings fall back', () => { expect(mergeAskSettings({ replyHours: 0 })).toEqual(ASK_DEFAULTS); expect(mergeAskSettings({ replyHours: 5 }).replyHours).toBe(5) })
  it('a question about the lesson only', () => {
    expect(askProblem('ليه')).toBe('SHORT')
    expect(askProblem('كلمني على 01012345678 لو سمحت')).toBe('CONTACT')
    expect(askProblem('ليه الموتور بيلف بالعكس؟')).toBeNull()
  })
  it('a fixed answer never carries the child’s name', () => {
    expect(fixedProblem('ليه موتور يوسف بيلف بالعكس؟', 'اعكس السلكين', ['يوسف'])).toBe('NAME')
    expect(fixedProblem('ليه الموتور بيلف بالعكس؟', 'اعكس السلكين', ['يوسف'])).toBeNull()
    expect(fixedProblem('ليه', 'ok', [])).toBe('SHORT')
  })
  it('the curriculum team hears once', () => { expect([1, 2, 3, 4].map((n) => repeatedNow(n, 3))).toEqual([false, false, true, false]) })
  it('numbers', () => {
    const row = (o: object) => ({ status: 'ANSWERED', createdAt: T, answeredAt: h(2), dueAt: h(24), helped: true, ...o })
    const n = replyNumbers([row({}), row({ answeredAt: h(30), helped: false }), row({ status: 'OPEN', answeredAt: null, helped: null, dueAt: h(1) })], h(3))
    expect(n).toEqual({ asked: 3, open: 1, late: 1, hours: 16, inTime: 50, helped: 50 })
    expect(late({ status: 'ANSWERED', dueAt: h(1) }, h(3))).toBe(false)
    expect(replyNumbers([], T).hours).toBeNull()
  })
})
