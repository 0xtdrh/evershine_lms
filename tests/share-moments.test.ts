import { describe, expect, it } from 'vitest'
import { MOMENTS, momentText } from '@/lib/referrals/moments'

describe('S1291 send it to a friend', () => {
  it('every moment carries the referral link with the code, the first name only', () => {
    for (const m of MOMENTS) for (const ar of [true, false]) {
      const t = momentText(m, { child: 'Omar Ali Hassan', what: 'Robotics L1', code: 'TN-REF-OMAR12', origin: 'https://x.test' }, ar)
      expect(t).toContain('https://x.test/signup?ref=TN-REF-OMAR12')
      expect(t).toContain('Omar'); expect(t).not.toContain('Hassan')
    }
  })
  it('S1348: the Arabic line has no boy verb with the name (a girl got «خد»)', () => {
    for (const m of MOMENTS) expect(momentText(m, { child: 'مريم', code: null, origin: 'https://x.test' }, true)).not.toMatch(/خد |اتعلّم|ابنك/)
  })
  it('no code (referrals off) → still a plain sign-up link, no «my code»', () => {
    const t = momentText('CERTIFICATE', { child: 'Mona', code: null, origin: 'https://x.test' }, true)
    expect(t).toContain('https://x.test/signup\n'.trim()); expect(t).not.toContain('?ref='); expect(t).not.toContain('بكودي')
  })
})
