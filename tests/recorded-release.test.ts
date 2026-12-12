import { describe, expect, it } from 'vitest'
import { activeNews, cairoMoment, cairoParts, editionDiff, isReleased, moveSummaryText, releaseLock } from '@/lib/recorded/release'

describe('S905 release moment (Cairo time)', () => {
  it('turns a Cairo day + time into the right moment, winter and summer', () => {
    expect(cairoMoment('2026-12-15', '18:00')!.toISOString()).toBe('2026-12-15T16:00:00.000Z') // winter UTC+2
    expect(cairoMoment('2026-07-14', '18:00')!.toISOString()).toBe('2026-07-14T15:00:00.000Z') // summer UTC+3
    expect(cairoParts(new Date('2026-12-15T16:00:00Z'))).toEqual({ day: '2026-12-15', time: '18:00' })
  })
  it('refuses a broken day or time', () => {
    expect(cairoMoment('2026-13-40', '18:00')).toBeNull()
    expect(cairoMoment('2026-12-15', '25:00')).toBeNull()
  })
  it('locks until the moment and says when', () => {
    const at = new Date('2026-12-15T16:00:00Z')
    expect(isReleased(null, new Date())).toBe(true)
    expect(isReleased(at, new Date('2026-12-15T15:59:00Z'))).toBe(false)
    expect(isReleased(at, new Date('2026-12-15T16:00:00Z'))).toBe(true)
    const l = releaseLock(at, new Date('2026-12-12T10:00:00Z'))!
    expect(l.ar).toContain('هينزل يوم')
    expect(l.ar).toContain('15/12'); expect(l.ar).not.toMatch(/\u200f/)
    expect(releaseLock(at, new Date('2026-12-16T00:00:00Z'))).toBeNull()
  })
})

describe('S906 / S910 moving to a newer version', () => {
  const a = { number: 1, titleEn: 'One', titleAr: 'واحد' }, b = { number: 2, titleEn: 'Two', titleAr: 'اتنين' }, c = { number: 3, titleEn: 'Three', titleAr: 'تلاتة' }
  it('finds added and removed lessons by number', () => {
    expect(editionDiff([a, b], [a, b, c])).toEqual({ added: [c], removed: [] })
    expect(editionDiff([a, b, c], [a, c])).toEqual({ added: [], removed: [b] })
  })
  it('shows «what is new» for 14 days, only when something was added', () => {
    const now = new Date('2026-12-20T00:00:00Z')
    expect(activeNews({ at: '2026-12-12T00:00:00Z', from: 1, to: 2, added: [c] }, now)?.added).toEqual([c])
    expect(activeNews({ at: '2026-12-01T00:00:00Z', from: 1, to: 2, added: [c] }, now)).toBeNull()
    expect(activeNews({ at: '2026-12-12T00:00:00Z', from: 1, to: 2, added: [] }, now)).toBeNull()
    expect(activeNews(null, now)).toBeNull()
  })
  it('the summary sentence uses Arabic counts', () => {
    const t = moveSummaryText({ groups: 3, students: 3, ticksMoved: 2, added: 1, removed: 1, removedWithProgress: 2 })
    expect(t.ar).toContain('3 طلاب')
    expect(t.ar).toContain('2 جزئين')
    expect(t.ar).toContain('1 درس جديد')
    expect(t.ar).toContain('هيفضل في السجل')
  })
})
