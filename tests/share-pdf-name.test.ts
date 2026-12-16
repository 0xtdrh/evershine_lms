import { describe, expect, it } from 'vitest'
import { pdfFileName } from '@/components/ui/share-pdf-button'

// S1050 (test 16/12): the shared file name must be one a phone accepts
describe('shared PDF file name', () => {
  it('slashes of a registration number become dashes', () => {
    expect(pdfFileName('TN/2026/0035-bonafide')).toBe('TN-2026-0035-bonafide.pdf')
  })
  it('keeps .pdf once and never leaves an empty name', () => {
    expect(pdfFileName('Challan_TN-INV-2026-00120.pdf')).toBe('Challan_TN-INV-2026-00120.pdf')
    expect(pdfFileName('a\\b:c*?"<>|d')).toBe('a-b-c-d.pdf')
    expect(pdfFileName('///')).toBe('-.pdf')
  })
})
