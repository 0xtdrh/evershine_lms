// @vitest-environment node
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { sheetRows } from '@/lib/excel-read'

async function file(build: (wb: ExcelJS.Workbook) => void) {
  const wb = new ExcelJS.Workbook(); build(wb)
  const b = await wb.xlsx.writeBuffer()
  return new Uint8Array(b as unknown as ArrayBuffer).slice().buffer as ArrayBuffer
}

describe('phase 3: reading uploads with ExcelJS (instead of xlsx)', () => {
  it('rows like sheet_to_json header:1 — strings, numbers, dates; empty rows skipped; the «Template» sheet preferred', async () => {
    const buf = await file((wb) => {
      wb.addWorksheet('Notes').addRow(['ignore me'])
      const s = wb.addWorksheet('Template')
      s.addRow(['Student ID', 'Date (YYYY-MM-DD)', 'Status'])
      s.addRow(['TN/2026/0001', new Date('2026-07-13T00:00:00Z'), 'PRESENT'])
      s.addRow([])
      s.addRow([42, '2026-07-14', { richText: [{ text: 'LA' }, { text: 'TE' }] }])
    })
    const rows = await sheetRows(buf, 'template')
    expect(rows!.length).toBe(3)
    expect(rows![0]).toEqual(['Student ID', 'Date (YYYY-MM-DD)', 'Status'])
    expect((rows![1][1] as Date).toISOString().slice(0, 10)).toBe('2026-07-13')
    expect(rows![2]).toEqual([42, '2026-07-14', 'LATE'])
  })
  it('falls back to the first sheet; a file that is not .xlsx → null', async () => {
    const buf = await file((wb) => { wb.addWorksheet('Data').addRow(['a', 1]) })
    expect(await sheetRows(buf, 'template')).toEqual([['a', 1]])
    expect(await sheetRows(new TextEncoder().encode('not an excel file').buffer as ArrayBuffer)).toBeNull()
  })
})
