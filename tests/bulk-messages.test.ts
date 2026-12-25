import { describe, expect, it } from 'vitest'
import { bulkLine, unreachedLine, notYetTold, fillText, keepPicked, oneRowPerFamily, textProblems, sendSchema } from '@/lib/bulk-messages/rules'

const row = (studentId: string, child: string, guardianId: string | null, phone = '01000000001') => ({ studentId, child, guardianId, parent: 'منى', phone })

describe('bulk messages (batch B 5/12)', () => {
  it('fills {parent} and {child}', () => {
    expect(fillText('أهلاً {parent}، {child} عنده حصة بكرة', { parent: 'منى', child: 'ياسين' })).toBe('أهلاً منى، ياسين عنده حصة بكرة')
    expect(fillText('أهلاً {parent}', { parent: null })).toBe('أهلاً')
    expect(fillText('{child} في {group} عليه {amount} — {staff}', { child: 'علي', group: 'Robo A', amount: '500', staff: 'نورهان' })).toBe('علي في Robo A عليه 500 — نورهان')
  })
  it('never carries a password or a password link; unknown placeholders refused', () => {
    expect(textProblems('كلمة السر 1234')).toContain('NO_PASSWORD')
    expect(textProblems('https://x/account/setup/abc')).toContain('NO_PASSWORD_LINK')
    expect(textProblems('Hi {name}')).toContain('UNKNOWN_PLACEHOLDER')
    expect(textProblems('أهلاً {parent}، {child} {group} {amount} {staff}')).toEqual([])
  })
  it('one message per family (brothers folded), only the ticked ones, at most 300', () => {
    const fam = oneRowPerFamily([row('s1', 'ياسين', 'g1'), row('s2', 'مريم', 'g1'), row('s3', 'علي', 'g2')])
    expect(fam).toHaveLength(2)
    expect(fam[0].child).toBe('ياسين ومريم')
    expect(keepPicked(fam, ['s3', 'zzz']).map((r) => r.studentId)).toEqual(['s3'])
    const many = Array.from({ length: 400 }, (_, i) => row(`s${i}`, `c${i}`, `g${i}`))
    expect(keepPicked(many, many.map((r) => r.studentId))).toHaveLength(300)
  })
  it('a family with two late invoices is told the whole amount (14/12)', () => {
    const fam = oneRowPerFamily([{ ...row('s1', 'ليلى', 'g1'), amount: '800' }, { ...row('s2', 'يوسف', 'g1'), amount: '800.5' }, { ...row('s3', 'علي', 'g2'), amount: '100' }])
    expect(fam.map((r) => r.amount)).toEqual(['1600.5', '100'])
  })
  it('S2516: a send pressed again goes only to who did not get this very message', () => {
    const rows = [{ studentId: 'a', line: bulkLine('GROUP', 'hi') }, { studentId: 'b', line: bulkLine('GROUP', 'hi') }]
    expect(notYetTold(rows, [{ studentId: 'a', summary: bulkLine('GROUP', 'hi') }, { studentId: 'b', summary: bulkLine('GROUP', 'other') }]).map((r) => r.studentId)).toEqual(['b'])
    expect(notYetTold(rows, [{ studentId: 'a', summary: unreachedLine(bulkLine('GROUP', 'hi')) }]).map((r) => r.studentId)).toEqual(['a', 'b']) // written but not delivered: tried again
  })
  it('the send body: text 5+ letters, 1..300 families', () => {
    expect(sendSchema.safeParse({ kind: 'GROUP', text: 'hi', studentIds: ['a'] }).success).toBe(false)
    expect(sendSchema.safeParse({ kind: 'GROUP', text: 'hello all', studentIds: [] }).success).toBe(false)
    expect(sendSchema.safeParse({ kind: 'LATE_INVOICES', text: 'hello all', studentIds: ['a'] }).success).toBe(true)
  })
})
