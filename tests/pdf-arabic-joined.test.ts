// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

vi.mock('html2canvas', () => ({ default: vi.fn() }))
vi.mock('jspdf', () => ({ jsPDF: vi.fn() }))

import { keepArabicJoined } from '@/lib/pdf'

/** Owner 15/12: «شهادة قيد» came out as separate letters in the PDF (letter-spacing / monospace on Arabic text). */
describe('keepArabicJoined', () => {
  it('drops letter-spacing and the monospace font on Arabic text only', () => {
    const ar = document.createElement('h1'); ar.textContent = 'شهادة قيد'
    ar.style.letterSpacing = '0.18em'; ar.style.fontFamily = 'ui-monospace, monospace'
    const en = document.createElement('h1'); en.textContent = 'ENROLMENT CERTIFICATE'
    en.style.letterSpacing = '0.18em'; en.style.fontFamily = 'ui-monospace, monospace'
    document.body.append(ar, en)
    keepArabicJoined(ar); keepArabicJoined(en)
    expect(ar.style.letterSpacing).toBe('normal')
    expect(ar.style.fontFamily).not.toMatch(/mono/)
    expect(en.style.letterSpacing).toBe('0.18em')
    expect(en.style.fontFamily).toMatch(/mono/)
  })
  it('a wrapper with no Arabic text of its own is left alone', () => {
    const box = document.createElement('div'); box.style.letterSpacing = '2px'
    const child = document.createElement('span'); child.textContent = 'اسم الطالب'; box.append(child)
    keepArabicJoined(box)
    expect(box.style.letterSpacing).toBe('2px')
  })
})
