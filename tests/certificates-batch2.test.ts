import { describe, it, expect } from 'vitest'
import { resolvePolicy, cleanRules, decideIssue, afterRelease, isReleased, DEFAULT_POLICY } from '@/lib/certificates/policy'

const place = { campusId: 'c1', trackId: 't1', courseId: 's1', levelId: 'l1' }

describe('9-ب batch 2: when certificates come out', () => {
  it('no rules = the owner defaults (auto, ceremony, hidden until paid)', () => {
    expect(resolvePolicy([], place)).toMatchObject({ ...DEFAULT_POLICY, from: { issue: 'COMPANY', reveal: 'COMPANY', invoice: 'COMPANY' } })
  })
  it('most specific wins, field by field', () => {
    const rules = cleanRules([
      { scope: 'COMPANY', issue: 'APPROVAL', reveal: 'CEREMONY', invoice: 'HOLD' },
      { scope: 'CAMPUS', scopeId: 'c1', reveal: 'AT_ONCE' },
      { scope: 'LEVEL', scopeId: 'l1', issue: 'AUTO' },
      { scope: 'LEVEL', scopeId: 'other', issue: 'MANUAL' },
    ])
    expect(resolvePolicy(rules, place)).toMatchObject({ issue: 'AUTO', reveal: 'AT_ONCE', invoice: 'HOLD', from: { issue: 'LEVEL', reveal: 'CAMPUS', invoice: 'COMPANY' } })
    expect(resolvePolicy(rules, { campusId: 'c2', levelId: 'l2' })).toMatchObject({ issue: 'APPROVAL', reveal: 'CEREMONY' })
  })
  it('cleanRules drops unknown values / scopes without an id, keeps one rule per scope', () => {
    expect(cleanRules([{ scope: 'LEVEL', issue: 'AUTO' }, { scope: 'X', issue: 'AUTO' }, { scope: 'COMPANY', issue: 'NOPE' }])).toEqual([])
    expect(cleanRules([{ scope: 'TRACK', scopeId: 't', issue: 'AUTO' }, { scope: 'TRACK', scopeId: 't', issue: 'MANUAL' }])).toHaveLength(1)
    expect(cleanRules('x')).toEqual([])
  })
  it('decideIssue covers every case', () => {
    const p = (issue: string, reveal: string, invoice: string) => ({ issue, reveal, invoice }) as never
    expect(decideIssue(p('MANUAL', 'CEREMONY', 'HIDE'), { auto: true, unpaid: false })).toEqual({ issue: false, why: 'MANUAL' })
    expect(decideIssue(p('MANUAL', 'AT_ONCE', 'IGNORE'), { auto: false, unpaid: false })).toEqual({ issue: true, hold: null, reveal: true })
    expect(decideIssue(p('AUTO', 'CEREMONY', 'HOLD'), { auto: true, unpaid: true })).toEqual({ issue: false, why: 'UNPAID' })
    expect(decideIssue(p('AUTO', 'AT_ONCE', 'HIDE'), { auto: true, unpaid: true })).toEqual({ issue: true, hold: 'INVOICE', reveal: false })
    expect(decideIssue(p('APPROVAL', 'AT_ONCE', 'HIDE'), { auto: true, unpaid: true })).toEqual({ issue: true, hold: 'APPROVAL', reveal: false })
    expect(decideIssue(p('APPROVAL', 'AT_ONCE', 'IGNORE'), { auto: false, unpaid: true })).toEqual({ issue: true, hold: null, reveal: true })
  })
  it('after approval: still unpaid → hidden for the invoice; paid → revealed if AT_ONCE', () => {
    expect(afterRelease({ reveal: 'AT_ONCE', invoice: 'HIDE' }, { unpaid: true })).toEqual({ hold: 'INVOICE', reveal: false })
    expect(afterRelease({ reveal: 'AT_ONCE', invoice: 'HIDE' }, { unpaid: false })).toEqual({ hold: null, reveal: true })
    expect(afterRelease({ reveal: 'CEREMONY', invoice: 'IGNORE' }, { unpaid: true })).toEqual({ hold: null, reveal: false })
    expect(isReleased({ holdReason: 'INVOICE', status: 'VALID' })).toBe(false)
    expect(isReleased({ holdReason: null, status: 'VALID' })).toBe(true)
  })
})
