/**
 * Schools pack part B: a class-list FILE → tables (then rules.ts reads the rows). Excel (every sheet), Word .docx (every
 * table; no table = one line per paragraph), PDF with typed text (lines by height, columns by gaps), CSV, plain text.
 * Old .doc / .xls are refused with a clear message; pictures / scanned PDFs of hand-written lists come after the launch (owner 16/12).
 */
import { unzipSync, strFromU8 } from 'fflate'
import { tableFromCsv, tableFromText, type Table } from './rules'

export const MAX_FILE_BYTES = 3 * 1024 * 1024

export class ListFileError extends Error {
  constructor(message: string, public code: string) { super(message) }
}

const ext = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '')

const xmlText = (s: string) => s.replace(/<w:tab\/>/g, ' ').replace(/<w:br\/>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim()

/** Word .docx: each <w:tbl> = a table (rows <w:tr>, cells <w:tc>); paragraphs outside tables = one table of lines. */
export function tablesFromDocx(buf: Uint8Array, source: string): Table[] {
  let files: Record<string, Uint8Array>
  try { files = unzipSync(buf, { filter: (f) => f.name === 'word/document.xml' }) } catch { throw new ListFileError('This Word file cannot be opened · ملف الـ Word ده مش بيفتح', 'BAD_FILE') }
  const xml = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : ''
  if (!xml) throw new ListFileError('This is not a Word (.docx) file · ده مش ملف Word (.docx)', 'BAD_FILE')
  const tables: Table[] = []
  const tblRe = /<w:tbl>[\s\S]*?<\/w:tbl>/g
  let i = 0
  for (const t of xml.match(tblRe) ?? []) {
    const rows = (t.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []).map((tr) => (tr.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map(xmlText))
    if (rows.length) tables.push({ source: i++ ? `${source} (${i})` : source, rows })
  }
  const outside = xml.replace(tblRe, '')
  const lines = (outside.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map(xmlText).filter(Boolean)
  if (!tables.length && lines.length) tables.push(tableFromText(lines.join('\n'), source))
  return tables
}

/** Excel: every sheet that has something = a table named after the sheet. */
export async function tablesFromXlsx(buf: Uint8Array): Promise<Table[]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(Buffer.from(buf) as never) } catch { throw new ListFileError('This Excel file cannot be opened (save it as .xlsx) · ملف الإكسل ده مش بيفتح (احفظه .xlsx)', 'BAD_FILE') }
  const out: Table[] = []
  wb.eachSheet((ws) => {
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value as unknown
        let s = ''
        if (v instanceof Date) s = v.toISOString().slice(0, 10)
        else if (v && typeof v === 'object' && 'richText' in (v as object)) s = ((v as { richText: { text: string }[] }).richText ?? []).map((x) => x.text).join('')
        else if (v && typeof v === 'object' && 'result' in (v as object)) s = String((v as { result: unknown }).result ?? '')
        else if (v && typeof v === 'object' && 'text' in (v as object)) s = String((v as { text: unknown }).text ?? '')
        else s = v == null ? '' : String(v)
        cells[col - 1] = s.trim()
      })
      rows.push(Array.from(cells, (c) => c ?? ''))
    })
    if (rows.some((r) => r.some(Boolean))) out.push({ source: ws.name, rows })
  })
  return out
}

type PdfItem = { str: string; x: number; y: number; w: number; h: number; rtl: boolean }

/** Text pieces of one PDF page → rows of cells: same height (±40% of the letter size) = one line; a gap wider than ~1.5 letters = a new cell. */
export function rowsFromPdfItems(items: PdfItem[]): string[][] {
  const pieces = items.filter((i) => i.str.trim())
  if (!pieces.length) return []
  const size = pieces.map((i) => i.h || 10).sort((a, b) => a - b)[Math.floor(pieces.length / 2)] || 10
  const lines: PdfItem[][] = []
  for (const it of [...pieces].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l[0].y - it.y) <= size * 0.4)
    if (line) line.push(it); else lines.push([it])
  }
  return lines.map((line) => {
    const rtl = line.filter((i) => i.rtl).length * 2 > line.length
    const sorted = [...line].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x))
    const cells: string[] = []
    let prev: PdfItem | null = null
    for (const it of sorted) {
      const gap = prev ? (rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w)) : 0
      if (!prev || gap > size * 1.5) cells.push(it.str.trim())
      else cells[cells.length - 1] = `${cells[cells.length - 1]}${gap > size * 0.15 ? ' ' : ''}${it.str.trim()}`.trim()
      prev = it
    }
    return cells
  })
}

/** PDF with typed text: every page's lines into ONE table (a list usually runs over pages). No text = a scanned picture. */
export async function tablesFromPdf(buf: Uint8Array, source: string): Promise<Table[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  let doc
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: false, disableFontFace: true }).promise } catch { throw new ListFileError('This PDF cannot be opened · ملف الـ PDF ده مش بيفتح', 'BAD_FILE') }
  const rows: string[][] = []
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const items = (tc.items as { str?: string; transform?: number[]; width?: number; height?: number; dir?: string }[])
      .filter((i) => typeof i.str === 'string' && i.transform)
      .map((i) => ({ str: i.str!, x: i.transform![4], y: i.transform![5], w: i.width ?? 0, h: i.height || Math.abs(i.transform![3]) || 10, rtl: i.dir === 'rtl' || /[\u0600-\u06FF]/.test(i.str!) }))
    rows.push(...rowsFromPdfItems(items))
  }
  await doc.destroy()
  if (!rows.length) throw new ListFileError('This PDF is a picture (scanned) — reading pictures comes after the launch. Send the Excel / Word file, or copy the names and paste them · الـ PDF ده صورة (متصوّر) — قراية الصور بعد الإطلاق. ابعت ملف الإكسل / Word، أو انسخ الأسامي والصقها', 'NOT_YET')
  return [{ source, rows }]
}

/** Any accepted file → its tables. */
export async function readListFile(name: string, buf: Uint8Array): Promise<Table[]> {
  if (buf.byteLength > MAX_FILE_BYTES) throw new ListFileError('The file is bigger than 3 MB · الملف أكبر من 3 ميجا', 'TOO_BIG')
  const e = ext(name)
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b
  if (e === 'xlsx' || (isZip && e !== 'docx' && strFromU8(buf.slice(0, 2000), true).includes('xl/'))) return tablesFromXlsx(buf)
  if (e === 'docx' || (isZip && strFromU8(buf.slice(0, 2000), true).includes('word/'))) return tablesFromDocx(buf, name)
  if (e === 'csv') return [tableFromCsv(strFromU8(buf), name)]
  if (e === 'txt' || e === 'text') return [tableFromText(strFromU8(buf), name)]
  if (e === 'pdf' || strFromU8(buf.slice(0, 5), true) === '%PDF-') return tablesFromPdf(buf, name)
  if (e === 'xls' || e === 'doc') throw new ListFileError('Old Office file: open it and «Save as» .xlsx / .docx · ملف أوفيس قديم: افتحه واعمل «حفظ باسم» .xlsx أو .docx', 'OLD_FORMAT')
  if (/^(png|jpe?g|heic|webp)$/.test(e)) throw new ListFileError('Pictures of lists come after the launch — send Excel, Word or PDF, or copy the names and paste them · صور الكشوف بعد الإطلاق — ابعت إكسل أو Word أو PDF، أو انسخ الأسامي والصقها', 'NOT_YET')
  throw new ListFileError('Send an Excel, Word, PDF or CSV file · ابعت ملف إكسل أو Word أو PDF أو CSV', 'BAD_TYPE')
}
