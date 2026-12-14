import { describe, expect, it } from 'vitest'
import { daysInWords } from '@/lib/dates/in-words'

describe('a day inside an Arabic sentence', () => {
  it('is written in words', () => {
    expect(daysInWords('سلمى غابت عن حصة Builders 1 يوم 2026-11-15. لو فيه عذر')).toBe('سلمى غابت عن حصة Builders 1 يوم 15 نوفمبر 2026. لو فيه عذر')
    expect(daysInWords('تقرير حصة رقم 2 (2026-03-03) جاهز')).toBe('تقرير حصة رقم 2 (3 مارس 2026) جاهز')
    expect(daysInWords('قسيمة مرتبك عن 2026-11 اتعملت')).toBe('قسيمة مرتبك عن نوفمبر 2026 اتعملت')
    expect(daysInWords('نور: 2026-12-24 ← 2026-12-26 17:00')).toBe('نور: 24 ديسمبر 2026 ← 26 ديسمبر 2026 17:00')
  })
  it('leaves document numbers, links and wrong dates alone', () => {
    for (const t of ['فاتورة TN-INV-2026-00120', 'TN/2026/0026', 'http://x.com/a?d=2026-11-15', 'كود TN-RFND-2026-11', '2026-13-40'])
      expect(daysInWords(t)).toBe(t)
  })
})
