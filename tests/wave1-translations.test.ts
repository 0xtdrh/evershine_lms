import { describe, expect, it } from 'vitest'
import { localizeMessage } from '@/lib/i18n/api-messages'
import { cycleLabel } from '@/lib/i18n/labels'

describe('final test wave 1 (11/12): leftover English', () => {
  it('a system line that starts in English but holds an Arabic reply is still translated (L05)', () => {
    expect(localizeMessage('Reply to the session report 2026-11-11: شكرًا يا مس', 'ar')).toBe('رد على تقرير حصة الأربعاء، 11 نوفمبر: شكرًا يا مس')
  })
  it('a line that is Arabic from the start is left as it is', () => {
    expect(localizeMessage('اتسجل الحضور', 'ar')).toBe('اتسجل الحضور')
  })
  it('the recorded-course invoice name is Arabic (L03)', () => {
    expect(cycleLabel('NovaBuilders — Level 1 (recorded)', 'ar')).toBe('NovaBuilders — المستوى 1 (كورس مسجّل)')
    expect(cycleLabel('NovaBuilders — Level 1 (recorded)', 'en')).toBe('NovaBuilders — Level 1 (recorded)')
  })
})
