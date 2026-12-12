// @vitest-environment node
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { addBrandLogo } from '@/lib/excel/brand-logo'

describe('S49: server-made Excel files get the TechNova logo', () => {
  it('reads the logo from public/ when there is no browser', async () => {
    const wb = new ExcelJS.Workbook()
    const id = await addBrandLogo(wb)
    expect(id).not.toBeNull()
    expect(((wb as unknown as { model: { media: unknown[] } }).model.media).length).toBe(1)
  })
})
