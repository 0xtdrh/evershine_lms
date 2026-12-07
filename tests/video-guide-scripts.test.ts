import { describe, expect, it } from 'vitest'
import { onScreen, seconds, sentences, spoken } from '../scripts/guide/make-video-scripts'

describe('video guide scripts (owner 7/12)', () => {
  it('a path is clicked in order and read as «and then»', () => {
    const s = 'الإعدادات ← «صلاحيات مؤقتة»: اختار الموظف.'
    expect(onScreen(s).action).toContain('الإعدادات ← صلاحيات مؤقتة')
    expect(spoken(s)).toBe('الإعدادات وبعدين صلاحيات مؤقتة: اختار الموظف.')
  })
  it('quoted buttons are highlighted; plain sentences keep the screen', () => {
    expect(onScreen('دوس «افحص تاني».').text).toBe('افحص تاني')
    expect(onScreen('بتشتغل لوحدها.').text).toBe('')
  })
  it('splits a body into sentences and estimates the length', () => {
    expect(sentences('أول حاجة. تاني حاجة! تالت حاجة؟').length).toBe(3)
    expect(seconds(['واحد اتنين تلاتة أربعة خمسة ستة سبعة'], 1)).toBe(5)
  })
})
