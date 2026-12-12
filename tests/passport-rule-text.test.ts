import { describe, expect, it } from 'vitest'
import { autoRuleText } from '@/lib/passport/rules'

describe('S40: passport rule sentences use Arabic counts', () => {
  it('fills the number with the right noun form', () => {
    expect(autoRuleText('SESSIONS', 10, true)).toBe('حضر 10 حصص')
    expect(autoRuleText('SESSIONS', 50, true)).toBe('حضر 50 حصة')
    expect(autoRuleText('LEVELS_COUNT', 3, true)).toBe('خلّص 3 مستويات')
    expect(autoRuleText('STARS', 2, true)).toBe('نجم الحصة 2 مرتين')
    expect(autoRuleText('REFERRALS', 3, true)).toBe('جاب 3 صحاب سجّلوا')
    expect(autoRuleText('SESSIONS', 10, false)).toBe('Attended 10 sessions')
  })
})
