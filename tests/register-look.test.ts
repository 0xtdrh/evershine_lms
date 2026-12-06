import { describe, expect, it } from 'vitest'
import { poseFor } from '@/components/register/StepHeader'
import { DEFAULT_TEXTS, TEXT_KEYS, mergeSettings } from '@/lib/register/settings'
import { existsSync } from 'node:fs'

describe('registration د7 — Nova walks with the family (S424)', () => {
  it('a pose per step; nothing fits in step 2 → «oops»', () => {
    expect([1, 2, 3, 4].map((s) => poseFor(s))).toEqual(['pointing', 'thinking', 'explaining', 'celebrating'])
    expect(poseFor(2, true)).toBe('oops')
    expect(poseFor(1, true)).toBe('pointing')
  })
  it('every pose has its small picture in public/brand/nova', () => {
    for (const p of ['pointing', 'thinking', 'explaining', 'celebrating', 'oops']) expect(existsSync(`public/brand/nova/${p}.webp`)).toBe(true)
  })
  it('what Nova says is an editable sentence in both languages (an empty one falls back)', () => {
    for (const k of ['nova1', 'nova2', 'nova3', 'nova4'] as const) {
      expect(TEXT_KEYS).toContain(k)
      expect(DEFAULT_TEXTS[k].ar.length > 10 && DEFAULT_TEXTS[k].en.length > 10).toBe(true)
    }
    expect(mergeSettings({ texts: { nova1: { en: '', ar: '' } } } as never).texts.nova1).toEqual(DEFAULT_TEXTS.nova1)
  })
})
