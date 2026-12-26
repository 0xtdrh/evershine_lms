/** S637 «your child's week» — pure parts (lib/portal/week-calc.ts). 2026-12-11 is a Friday. */
import { describe, expect, it } from 'vitest'
import { dueFriday, lastFriday, weekLine, weekOf, worthSending } from '@/lib/portal/week-calc'

describe('the week', () => {
  it('Saturday → Friday', () => { expect(weekOf('2026-12-11')).toEqual({ from: '2026-12-05', to: '2026-12-11' }) })
  it('due from Friday 10:00 Cairo; Saturday still sends Friday\'s; other days nothing', () => {
    expect(dueFriday('2026-12-11', 9)).toBeNull()
    expect(dueFriday('2026-12-11', 10)).toBe('2026-12-11')
    expect(dueFriday('2026-12-12', 3)).toBe('2026-12-11')
    expect(dueFriday('2026-12-13', 12)).toBeNull()
    expect(dueFriday('2026-12-10', 23)).toBeNull()
  })
  it('the page opens the last Friday', () => {
    expect(lastFriday('2026-12-11')).toBe('2026-12-11')
    expect(lastFriday('2026-12-12')).toBe('2026-12-11')
    expect(lastFriday('2026-12-17')).toBe('2026-12-11')
  })
})

describe('the message', () => {
  it('attendance + homework in Arabic; nothing about money', () => {
    expect(weekLine({ firstName: 'Ali', attended: 2, sessions: 2, homeworkDone: 1, homeworkOpen: 2, learning: true }).ar).toBe('Ali: حضر 2 من 2، سلّم 1 واجب، فاضل 2 واجب.')
  })
  it('learning closed for this parent (X13) → no numbers', () => {
    expect(weekLine({ firstName: 'Ali', attended: 2, sessions: 2, homeworkDone: 1, homeworkOpen: 0, learning: false }).ar).toBe('Ali: شوف أسبوعه في البوابة.')
  })
  it('no sessions for any child → no message', () => {
    expect(worthSending([{ sessions: 0 }, { sessions: 0 }])).toBe(false)
    expect(worthSending([{ sessions: 0 }, { sessions: 1 }])).toBe(true)
  })
})

import { cleanRhythm, GATHER_DEFAULT, MAY_GATHER, moreLine, RHYTHM_DEFAULT, waits } from '@/lib/notifications/rhythm-rules'
import { NOTIFICATION_EVENTS } from '@/lib/notifications/events'
describe('S2764: one message a week', () => {
  it('absence, money, a cancelled session, pick-up and incidents can never wait', () => {
    for (const k of ['ATTENDANCE_ABSENT', 'SESSION_CANCELLED', 'INVOICE_DUE_SOON', 'PICKUP', 'INCIDENT_FAMILY', 'SEAT_OFFER', 'MAKEUP_SESSION']) expect((MAY_GATHER as readonly string[]).includes(k)).toBe(false)
    expect(cleanRhythm({ on: true, week: ['ATTENDANCE_ABSENT'] })).toEqual(RHYTHM_DEFAULT)
    for (const k of MAY_GATHER) expect(NOTIFICATION_EVENTS.some((e) => e.key === k)).toBe(true)
  })
  it('it waits for a parent only, and only while it is on', () => {
    expect(waits(RHYTHM_DEFAULT, 'ASSIGNMENT_NEW', 'PARENT')).toBe(true)
    expect(waits(RHYTHM_DEFAULT, 'ASSIGNMENT_NEW', 'STUDENT')).toBe(false)
    expect(waits({ on: false, week: GATHER_DEFAULT }, 'ASSIGNMENT_NEW', 'PARENT')).toBe(false)
  })
  it('the line of the rest, in Arabic', () => { expect([moreLine(0), moreLine(1)?.ar, moreLine(2)?.ar, moreLine(5)?.ar, moreLine(12)?.ar]).toEqual([null, 'وكمان حاجة في الصفحة.', 'وكمان حاجتين في الصفحة.', 'وكمان 5 حاجات في الصفحة.', 'وكمان 12 حاجة في الصفحة.']) })
  it('the mark is in the line', () => expect(weekLine({ firstName: 'Ali', attended: 1, sessions: 2, homeworkDone: 1, homeworkOpen: 0, mark: 90, learning: true }).ar).toContain('درجة الواجب 90%'))
})
