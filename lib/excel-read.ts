/**
 * Phase 3 (owner 4/12): read an uploaded Excel file with ExcelJS instead of `xlsx` (SheetJS has a known advisory with no fix
 * for READING untrusted files). Gives the same shape the import routes used: the rows of one sheet as arrays of plain cells
 * (like `sheet_to_json(ws, { header: 1 })`). Dates come as Date, numbers as numbers, rich text / formulas as their text / result.
 * Only .xlsx (the old binary .xls is not read).
 */
import ExcelJS from 'exceljs'

export type SheetCell = string | number | boolean | Date | null

function plain(v: ExcelJS.CellValue): SheetCell {
  if (v === null || v === undefined) return null
  if (v instanceof Date || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v
  const o = v as { text?: string; result?: unknown; richText?: { text: string }[]; error?: string }
  if (o.richText) return o.richText.map((x) => x.text).join('')
  if (o.text !== undefined) return String(o.text)
  if (o.result !== undefined) return (o.result instanceof Date || ['string', 'number', 'boolean'].includes(typeof o.result) ? o.result : String(o.result)) as SheetCell
  if (o.error !== undefined) return null
  return String(v)
}

/** Rows of the sheet named `prefer` (case ignored), else the first visible sheet. null = not a readable .xlsx file. */
export async function sheetRows(buf: ArrayBuffer, prefer?: string): Promise<SheetCell[][] | null> {
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(buf) } catch { return null }
  const sheets = wb.worksheets.filter((s) => s.state === 'visible')
  const sheet = (prefer && sheets.find((s) => s.name.toLowerCase() === prefer.toLowerCase())) || sheets[0]
  if (!sheet) return []
  const rows: SheetCell[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: SheetCell[] = []
    for (let c = 1; c <= row.cellCount; c++) cells.push(plain(row.getCell(c).value))
    while (cells.length && (cells[cells.length - 1] === null || cells[cells.length - 1] === '')) cells.pop()
    rows.push(cells)
  })
  return rows
}
