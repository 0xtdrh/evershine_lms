import { describe, it, expect } from 'vitest'
import { localizeMessage } from '@/lib/i18n/api-messages'

describe('automatic follow-up notes show in Arabic (owner 4/12)', () => {
  it('old English-only notes get an Arabic version', () => {
    expect(localizeMessage('Absent two sessions in a row (last: E2E Wallet D, 2026-12-02). Please call the parent.', 'ar')).toBe('غاب حصتين ورا بعض (آخر حصة: E2E Wallet D، الأربعاء، 2 ديسمبر). كلّم ولي الأمر.')
    expect(localizeMessage('Did not confirm the announcement "Trip on Friday" — please call.', 'ar')).toBe('ماأكّدش الإعلان «Trip on Friday» — كلّمهم.')
    expect(localizeMessage('Wallet top-up TN-TOPUP-2026-00001: 500 EGP, paid 2 invoice(s) automatically.', 'ar')).toBe('شحن المحفظة TN-TOPUP-2026-00001: 500 ج.م، واتدفع منه 2 فاتورة تلقائي.')
    expect(localizeMessage('Low wallet balance alert sent in the parent portal (20 EGP, next month 800 EGP).', 'ar')).toContain('الرصيد 20 ج.م')
  })
  it('English screens keep English; new pairs pick the screen language', () => {
    expect(localizeMessage('Did not read the announcement "X" — please call.', 'en')).toBe('Did not read the announcement "X" — please call.')
    const pair = 'Absent two sessions in a row (last: G, 2026-12-02). Please call the parent. · غاب حصتين ورا بعض (آخر حصة: G، 2026-12-02). كلّم ولي الأمر.'
    expect(localizeMessage(pair, 'ar')).toBe('غاب حصتين ورا بعض (آخر حصة: G، 2026-12-02). كلّم ولي الأمر.')
    expect(localizeMessage(pair, 'en')).toBe('Absent two sessions in a row (last: G, 2026-12-02). Please call the parent.')
  })
})
