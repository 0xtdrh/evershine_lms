import { describe, expect, it } from 'vitest'
import { blockStops, cleanFollowUpSettings, decide, dueStage, DEFAULT_FOLLOWUP, lessonFunnel, videoRetention } from '@/lib/followup/rules'

describe('item 10 S82 — quiet students', () => {
  it('settings keep the days in order and within 1–120', () => {
    expect(cleanFollowUpSettings({})).toEqual(DEFAULT_FOLLOWUP)
    expect(cleanFollowUpSettings({ days: [5, 4, 0, 500], on: false })).toEqual({ on: false, days: [5, 6, 10, 21] })
  })
  it('the step due after N quiet days', () => {
    expect([0, 2, 3, 7, 9, 10, 20, 21, 90].map((d) => dueStage(d, DEFAULT_FOLLOWUP))).toEqual([0, 0, 1, 2, 2, 3, 3, 4, 4])
  })
  it('first look remembers only; later sends each step once; a new activity starts again', () => {
    const t0 = new Date('2026-12-01T10:00:00Z'), t1 = new Date('2026-12-05T10:00:00Z')
    expect(decide(null, t0, 3)).toEqual({ stage: 3, send: [], reset: false })
    expect(decide({ lastActiveAt: t0, stage: 0 }, t0, 2)).toEqual({ stage: 2, send: [1, 2], reset: false })
    expect(decide({ lastActiveAt: t0, stage: 2 }, t0, 2)).toEqual({ stage: 2, send: [], reset: false })
    expect(decide({ lastActiveAt: t0, stage: 4 }, t1, 0)).toEqual({ stage: 0, send: [], reset: true })
  })
})

describe('item 10 S81 — where students stop', () => {
  it('lesson funnel: % of the first lesson and the drop from the one before', () => {
    const s = (n: number) => new Set(Array.from({ length: n }, (_, i) => `s${i}`))
    const rows = lessonFunnel([{ id: 'b', number: 2, title: 'B' }, { id: 'a', number: 1, title: 'A' }, { id: 'c', number: 3, title: 'C' }],
      new Map([['a', s(10)], ['b', s(8)], ['c', s(4)]]), new Map([['a', s(9)]]))
    expect(rows.map((r) => [r.id, r.opened, r.done, r.pctOfStart, r.dropFromPrev])).toEqual([['a', 10, 9, 100, null], ['b', 8, 0, 80, 20], ['c', 4, 0, 40, 50]])
  })
  it('parts of a lesson: who reached each part and stopped there; flags ≥ 40% with 5+ students', () => {
    const s = (n: number) => new Set(Array.from({ length: n }, (_, i) => `s${i}`))
    const rows = blockStops([{ id: 'v', order: 1, type: 'VIDEO', title: 'V' }, { id: 'q', order: 2, type: 'QUIZ', title: 'Q' }], 10, new Map([['v', s(9)], ['q', s(4)]]))
    expect(rows.map((r) => [r.reached, r.done, r.stopPct, r.flag])).toEqual([[10, 9, 10, false], [9, 4, 56, true]])
    expect(blockStops([{ id: 'v', order: 1, type: 'VIDEO', title: 'V' }], 3, new Map())[0].flag).toBe(false)
  })
  it('video retention by minute and where the ones who left stopped', () => {
    const r = videoRetention([
      { durationSec: 180, ranges: [[0, 180]], lastPosition: 180, completed: true },
      { durationSec: 180, ranges: [[0, 70]], lastPosition: 70, completed: false },
      { durationSec: 180, ranges: [[0, 30], [130, 150]], lastPosition: 150, completed: false },
    ])
    expect(r).toEqual({ minutes: 3, watched: [3, 2, 2], stopped: [0, 1, 1], students: 3, finished: 1 })
  })
})
