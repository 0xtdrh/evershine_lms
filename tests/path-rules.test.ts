// Registration د3 «discover your path» (owner 5/12): the result is kept on the child — pure rules.
import { describe, it, expect } from 'vitest'
import { PATH_MIN_AGE, latestPath, levelDiffers, personKeysOf } from '@/lib/tests/rules'

describe('discover your path', () => {
  it('offered from 8', () => { expect(PATH_MIN_AGE).toBe(8) })
  it('a child keeps the result after becoming a student (member key + student key)', () => {
    expect(personKeysOf({ key: 's:S1', memberId: 'M1', studentId: 'S1' }).sort()).toEqual(['m:M1', 's:S1'])
    expect(personKeysOf({ key: 'm:M2', memberId: 'M2', studentId: null })).toEqual(['m:M2'])
  })
  it('the newest finished try of each kind; unfinished and other children ignored', () => {
    const t = (kind: string, personKey: string | null, at: string | null, id: string) => ({ kind, personKey, finishedAt: at, id })
    const r = latestPath([
      t('TRACK', 'm:M1', '2026-12-01T10:00:00Z', 'old'), t('TRACK', 's:S1', '2026-12-05T10:00:00Z', 'new'),
      t('TRACK', 's:S1', null, 'open'), t('TRACK', 's:S9', '2026-12-06T10:00:00Z', 'other'), t('LEVEL', 'm:M1', '2026-12-02T10:00:00Z', 'lvl'),
    ], ['m:M1', 's:S1'])
    expect(r.TRACK?.id).toBe('new')
    expect(r.LEVEL?.id).toBe('lvl')
  })
  it('a level result only alerts when the child learns at another level', () => {
    expect(levelDiffers('L2', ['L1'])).toBe(true)
    expect(levelDiffers('L1', ['L1'])).toBe(false)
    expect(levelDiffers('L2', [])).toBe(false) // not learning yet: nothing to compare
    expect(levelDiffers(null, ['L1'])).toBe(false)
  })
})
