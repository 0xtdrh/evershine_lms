import { describe, expect, it } from 'vitest'
import { boardSummary, changeOf, monthDone, paced, tile, toneOf, topReasons } from '@/lib/owner-board/calc'

describe('S143 owner board — maths', () => {
  it('a running month is compared with the same part of last month', () => {
    expect(monthDone('2026-12-10')).toBeCloseTo(10 / 31)
    expect(paced(31, 10 / 31)).toBe(10)
    expect(paced(null, 0.5)).toBeNull()
  })
  it('change: % for counts and money, points for percentages', () => {
    expect(changeOf(120, 100, 'count')).toBe(20)
    expect(changeOf(80, 100, 'money')).toBe(-20)
    expect(changeOf(85, 90, 'pct')).toBe(-5)
    expect(changeOf(5, 0, 'count')).toBeNull()
    expect(changeOf(0, 0, 'count')).toBe(0)
    expect(changeOf(null, 10, 'count')).toBeNull()
    expect(changeOf(6, 0.71, 'count')).toBeNull()
  })
  it('colour: behind the target = red even if better than last month', () => {
    expect(toneOf({ value: 50, change: 20, unit: 'count', higherIsBetter: true, targetState: 'BEHIND' })).toBe('bad')
    expect(toneOf({ value: 50, change: -20, unit: 'count', higherIsBetter: true, targetState: 'ON_TRACK' })).toBe('good')
  })
  it('colour: a hard floor wins over the direction (continuation under 70 %)', () => {
    expect(toneOf({ value: 65, change: 3, unit: 'pct', higherIsBetter: true, targetState: 'NONE', badBelow: 70 })).toBe('bad')
    expect(toneOf({ value: 75, change: 3, unit: 'pct', higherIsBetter: true, targetState: 'NONE', warnBelow: 80 })).toBe('warn')
  })
  it('colour: direction — 10 % worse (5 points for a %) = watch; lower is better for stopped / late money', () => {
    expect(toneOf({ value: 90, change: -10, unit: 'count', higherIsBetter: true, targetState: 'NONE' })).toBe('warn')
    expect(toneOf({ value: 90, change: -4, unit: 'pct', higherIsBetter: true, targetState: 'NONE' })).toBe('neutral')
    expect(toneOf({ value: 12, change: 50, unit: 'count', higherIsBetter: false, targetState: 'NONE' })).toBe('warn')
    expect(toneOf({ value: 5, change: -50, unit: 'count', higherIsBetter: false, targetState: 'NONE' })).toBe('good')
    expect(toneOf({ value: null, change: null, unit: 'count', higherIsBetter: true, targetState: 'NONE' })).toBe('neutral')
  })
  it('a tile carries its change, points flag and colour', () => {
    const t = tile({ key: 'c', en: 'C', ar: 'C', unit: 'pct', value: 60, prev: 72, higherIsBetter: true, target: null, href: '/x', badBelow: 70 })
    expect(t).toMatchObject({ change: -12, changeIsPoints: true, targetState: 'NONE', tone: 'bad' })
    expect('badBelow' in t).toBe(false)
  })
  it('why they stop: most common reasons first, missing = other', () => {
    expect(topReasons([{ reason: 'PRICE' }, { reason: 'TIME' }, { reason: 'PRICE' }, { reason: null }, { reason: 'LEVEL' }], 2)).toEqual([{ reason: 'PRICE', count: 2 }, { reason: 'TIME', count: 1 }])
  })
  it('summary counts', () => {
    const mk = (tone: 'bad' | 'warn' | 'good') => tile({ key: tone, en: '', ar: '', unit: 'count', value: 1, prev: null, higherIsBetter: true, target: null, href: '/', ...(tone === 'bad' ? { badBelow: 5 } : tone === 'warn' ? { warnBelow: 5 } : { targetState: 'AHEAD' as const }) })
    expect(boardSummary([mk('bad'), mk('warn'), mk('warn'), mk('good')])).toEqual({ bad: 1, warn: 2, good: 1 })
  })
})
