import { describe, expect, it } from 'vitest'
import { allTimes, askSchema, dayPatterns, firstInvited, inviteFit, nextSection, openSchema, perWeek, pollResult, rankTimes, suits, type Candidate, type Teacher, type TimeSlot } from '@/lib/waiting/times-rules'

const at = (time: string, ...days: number[]): TimeSlot[] => days.map((dayOfWeek) => ({ dayOfWeek, time }))
const T: Teacher[] = [{ id: 't1', name: 'أ' }]
const c = (slots: TimeSlot[], teachers = T, busy?: string): Candidate => ({ slots, teachers, block: busy === undefined ? null : { kind: 'ROOM', with: busy } })
const days = (s: { slots: TimeSlot[] }) => s.slots.map((x) => x.dayOfWeek)

describe('the best times of a queue (docs/design-waiting-list.md, batch 2 piece 2)', () => {
  it('never Friday, and a free day between two sessions', () => {
    for (const n of [1, 2, 3]) for (const p of dayPatterns(n)) {
      expect(p).toHaveLength(n)
      expect(p).not.toContain(5)
    }
    expect(dayPatterns(2)).toContainEqual([6, 2])
    expect(dayPatterns(2)).not.toContainEqual([6, 0])
    expect(allTimes(1)).toHaveLength(54)
  })
  it('sessions a week come from the level', () => {
    expect([perWeek({ numberOfSessions: 8, numberOfMonths: 1 }), perWeek({ numberOfSessions: 12, numberOfMonths: 3 }), perWeek({ numberOfSessions: 2, numberOfMonths: 1 }), perWeek({ numberOfSessions: 40, numberOfMonths: 1 })]).toEqual([2, 1, 1, 3])
  })
  it('WQ17: a child who has only Saturday does not suit a Sunday group', () => {
    expect(suits({ days: [6], band: 'EVENING' }, at('18:00', 0))).toBe(false)
    expect(suits({ days: [6], band: 'EVENING' }, at('18:00', 6))).toBe(true)
    expect(suits({ days: [6, 2], band: 'EVENING' }, at('18:00', 6, 1))).toBe(false)
  })
  it('the time that suits the most children wins; a time with no instructor comes last', () => {
    const want = [{ studentId: '1', days: [0, 2], band: 'EVENING' }, { studentId: '2', days: [0, 2], band: 'EVENING' }, { studentId: '3', days: [6, 1], band: 'EVENING' }]
    expect(rankTimes([c(at('18:00', 6, 1)), c(at('18:00', 0, 2))], want).best.map(days)).toEqual([[0, 2], [6, 1]])
    expect(rankTimes([c(at('18:00', 0, 2), []), c(at('18:00', 6, 1))], want).best.map(days)).toEqual([[6, 1], [0, 2]])
  })
  it('WQ38: the best time has no free room → the next one, and the reason is said', () => {
    const r = rankTimes([c(at('17:00', 6), T, 'Builders 1'), c(at('17:00', 0))], [])
    expect([r.best.map(days), r.skipped]).toEqual([[[0]], { slots: at('17:00', 6), with: 'Builders 1' }])
  })
  it('WQ39: nobody free → still suggested, with no instructor', () => expect(rankTimes([c(at('17:00', 6), [])], []).best[0].teachers).toEqual([]))
  it('three suggestions on three different days', () => expect(new Set(rankTimes(allTimes(2).map((s) => c(s)), []).best.map((b) => days(b).join())).size).toBe(3))
})

describe('the answers', () => {
  const options = [{ id: 'A', slots: at('17:00', 6) }, { id: 'B', slots: at('17:00', 0) }]
  it('WQ47 + WQ48: only who said yes is counted, for the best time; who left the queue is not', () => {
    const r = pollResult(options, ['1', '2', '3', '4'], [{ studentId: '1', picks: ['A', 'B'] }, { studentId: '2', picks: ['B'] }, { studentId: '3', picks: [] }, { studentId: 'gone', picks: ['A'] }])
    expect([r.counts, r.best?.id, r.confirmed, r.answered]).toEqual([{ A: 1, B: 2 }, 'B', 2, 3])
    expect(pollResult(options, ['1'], []).confirmed).toBe(0)
  })
  it('one to three times, with real hours', () => {
    const ok = (options: unknown) => askSchema.safeParse({ key: 'a.b.c', options }).success
    expect([ok([at('17:00', 6)]), ok([]), ok([at('25:00', 6)]), ok(Array(4).fill(at('17:00', 6)))]).toEqual([true, false, false, false])
  })
})

describe('whom to invite (batch 2 piece 3)', () => {
  const sat = at('17:00', 6)
  const who = (o: Partial<Parameters<typeof inviteFit>[0]>) => inviteFit({ offered: false, times: null, answer: null, ...o }, sat, 'A')
  it('his answer wins over his old wish; a child with an offer is left alone', () => {
    expect([who({}), who({ answer: ['A'] }), who({ answer: [] }), who({ answer: ['B'] }), who({ offered: true, answer: ['A'] })]).toEqual(['MAYBE', 'YES', 'NO', 'NO', 'OFFERED'])
    expect([who({ times: { days: [0], band: 'EVENING' }, answer: ['A'] }), who({ times: { days: [0], band: 'EVENING' } })]).toEqual(['YES', 'NO'])
  })
  it('WQ04 + WQ48: as many as the seats, who confirmed first, then in turn; who the time does not suit is not ticked', () => {
    const list = (['MAYBE', 'NO', 'YES', 'MAYBE', 'OFFERED', 'YES'] as const).map((fit, i) => ({ studentId: String(i + 1), fit }))
    expect([firstInvited(list, 3), firstInvited(list, null), firstInvited(list, 0)]).toEqual([['3', '6', '1'], ['3', '6', '1', '4'], []])
  })
  it('the next free letter', () => expect([nextSection([]), nextSection(['A', 'b']), nextSection(['B'])]).toEqual(['A', 'C', 'A']))
  it('WQ44: taking a child off needs a reason', () => {
    const ok = (skipped: unknown) => openSchema.safeParse({ key: 'a.b.c', slots: sat, className: 'X', sectionName: 'A', maxStudents: 8, invite: [], skipped }).success
    expect([ok(null), ok({ ids: ['student-1'], reason: 'sick this month' }), ok({ ids: ['student-1'], reason: ' ' })]).toEqual([true, true, false])
  })
})
