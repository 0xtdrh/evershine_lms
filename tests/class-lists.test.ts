import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { birthOf, classFromSource, egMobile, findHeader, nameKey, nameMatch, readTables, rowsFromTable, tableFromCsv, tableFromText } from '@/lib/class-lists/rules'
import { ListFileError, readListFile, rowsFromPdfItems, tablesFromDocx } from '@/lib/class-lists/read'

// Schools pack part B (owner 16/12): a school's class list in any shape

describe('cells', () => {
  it('Egyptian mobiles in any writing', () => {
    expect(egMobile('٠١٠٠١٢٣٤٥٦٧')).toBe('01001234567')
    expect(egMobile('+20 100 123 4567')).toBe('01001234567')
    expect(egMobile('1001234567')).toBe('01001234567')
    expect(egMobile('0123')).toBeNull()
  })
  it('birth dates D/M/YYYY, ISO, Arabic digits, an Excel number', () => {
    expect(birthOf('5/3/2018')).toBe('2018-03-05')
    expect(birthOf('٢٠١٨-٠٣-٠٥')).toBe('2018-03-05')
    expect(birthOf('43164')).toBe('2018-03-05')
    expect(birthOf('31/2/2018')).toBeNull()
  })
  it('names compare the Egyptian way', () => {
    expect(nameKey('عبد الرحمن أحمد')).toBe(nameKey('عبدالرحمن احمد'))
    expect(nameKey('مريم محمود')).toBe(nameKey('مريم مَحمود'))
    expect(nameMatch('يوسف أحمد', 'يوسف احمد محمد')).toBe(0.9)
    expect(nameMatch('يوسف أحمد', 'يوسف علي')).toBeLessThan(0.6)
  })
  it('a sheet / file name is a class unless it is a default name', () => {
    expect(classFromSource('KG2-A.xlsx')).toBe('KG2-A')
    expect(classFromSource('Sheet1')).toBeNull()
    expect(classFromSource('ورقة1')).toBeNull()
  })
})

describe('tables in every shape', () => {
  it('one sheet for the whole school with a class column (Arabic headers, a serial column)', () => {
    const r = rowsFromTable({ source: 'Sheet1', rows: [['م', 'اسم الطالب', 'الفصل', 'موبايل ولي الأمر'], ['1', 'يوسف أحمد', 'KG2-A', '01001234567'], ['2', 'مريم علي', 'KG2-B', '']] }, null)
    expect(r.map((x) => [x.name, x.className, x.phone, x.problems.length])).toEqual([['يوسف أحمد', 'KG2-A', '01001234567', 0], ['مريم علي', 'KG2-B', null, 0]])
  })
  it('the header may be under a title row; first + last name columns are joined', () => {
    const h = findHeader([['مدرسة البحر الأحمر — كشف الأسماء'], ['First name', 'Last name', 'Class']])
    expect(h?.at).toBe(1)
    const r = rowsFromTable({ source: 'x', rows: [['School list'], ['First name', 'Last name', 'Class'], ['Omar', 'Hassan', '3B']] }, null)
    expect(r[0]).toMatchObject({ name: 'Omar Hassan', className: '3B' })
  })
  it('a list of names with no header takes the class from the sheet / the screen', () => {
    const r = rowsFromTable({ source: 'KG1', rows: [['1', 'سلمى خالد'], ['2', 'آدم محمد', '01112223334']] }, 'KG1')
    expect(r.map((x) => [x.name, x.className, x.phone])).toEqual([['سلمى خالد', 'KG1', null], ['آدم محمد', 'KG1', '01112223334']])
  })
  it('a class line inside the table moves the rows under it to that class', () => {
    const r = rowsFromTable({ source: 'Sheet1', rows: [['الاسم', 'الموبايل'], ['KG1-A', ''], ['ليلى', ''], ['KG1-B', ''], ['زياد', '']] }, null)
    expect(r.map((x) => [x.name, x.className])).toEqual([['ليلى', 'KG1-A'], ['زياد', 'KG1-B']])
  })
  it('problems: no class, a wrong mobile, the same child twice', () => {
    const res = readTables([{ source: 'Sheet1', rows: [['الاسم', 'الموبايل'], ['هنا', '0123'], ['هنا', '']] }], null)
    expect(res.rows[0].problems).toEqual(['BAD_PHONE', 'NO_CLASS'])
    const res2 = readTables([{ source: 'A1', rows: [['الاسم'], ['هنا'], ['هِنا']] }], null)
    expect(res2.repeats).toHaveLength(1)
    expect(res2.classes).toEqual([{ name: 'A1', count: 1 }])
  })
  it('pasted text and CSV', () => {
    expect(tableFromText('1- يوسف أحمد - 01001234567\n2. مريم\n').rows).toEqual([['يوسف أحمد', '01001234567'], ['مريم']])
    expect(tableFromCsv('Name,Class\n"Ali, Jr",3A\n').rows).toEqual([['Name', 'Class'], ['Ali, Jr', '3A']])
  })
})

const docx = (body: string) => zipSync({ 'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`) })
const tc = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`

describe('files', () => {
  it('a Word table', () => {
    const t = tablesFromDocx(docx(`<w:p><w:r><w:t>كشف فصل KG2</w:t></w:r></w:p><w:tbl><w:tr>${tc('الاسم')}${tc('الفصل')}</w:tr><w:tr>${tc('يوسف')}${tc('KG2')}</w:tr></w:tbl>`), 'list.docx')
    expect(t).toEqual([{ source: 'list.docx', rows: [['الاسم', 'الفصل'], ['يوسف', 'KG2']] }])
  })
  it('a Word list of names (no table): one line = one child', async () => {
    const t = await readListFile('فصل 3 ب.docx', docx('<w:p><w:r><w:t>1- سلمى</w:t></w:r></w:p><w:p><w:r><w:t>2- آدم</w:t></w:r></w:p>'))
    const res = readTables(t, null)
    expect(res.rows.map((r) => [r.name, r.className])).toEqual([['سلمى', 'فصل 3 ب'], ['آدم', 'فصل 3 ب']])
  })
  it('an Excel file: a sheet per class', async () => {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('KG1-A').addRows([['الاسم'], ['ليلى'], ['زياد']])
    wb.addWorksheet('KG1-B').addRows([['الاسم', 'تاريخ الميلاد'], ['نور', new Date(Date.UTC(2020, 4, 1))]])
    const buf = new Uint8Array(await wb.xlsx.writeBuffer())
    const res = readTables(await readListFile('school.xlsx', buf), null)
    expect(res.classes).toEqual([{ name: 'KG1-A', count: 2 }, { name: 'KG1-B', count: 1 }])
    expect(res.rows[2].birthDate).toBe('2020-05-01')
  })
  it('a PDF with typed text: columns by the gaps, a list over two pages', async () => {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF()
    doc.text('Name', 20, 20); doc.text('Class', 110, 20); doc.text('Mobile', 160, 20)
    doc.text('Omar Hassan', 20, 30); doc.text('KG2-A', 110, 30); doc.text('01001234567', 160, 30)
    doc.addPage(); doc.text('Salma Adel', 20, 20); doc.text('KG2-B', 110, 20)
    const res = readTables(await readListFile('list.pdf', new Uint8Array(doc.output('arraybuffer'))), null)
    expect(res.rows.map((r) => [r.name, r.className, r.phone])).toEqual([['Omar Hassan', 'KG2-A', '01001234567'], ['Salma Adel', 'KG2-B', null]])
  })
  it('a scanned PDF (no text) says pictures come after the launch', async () => {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF(); doc.rect(10, 10, 50, 50)
    await expect(readListFile('scan.pdf', new Uint8Array(doc.output('arraybuffer')))).rejects.toMatchObject({ code: 'NOT_YET' })
  })
  it('Arabic PDF pieces are read right to left', () => {
    const it = (str: string, x: number, y: number, w: number) => ({ str, x, y, w, h: 10, rtl: true })
    expect(rowsFromPdfItems([it('الاسم', 400, 700, 30), it('الفصل', 200, 700, 30), it('يوسف', 420, 680, 25), it('أحمد', 390, 680, 25), it('KG2', 200, 680, 20)]))
      .toEqual([['الاسم', 'الفصل'], ['يوسف أحمد', 'KG2']])
  })
  it('pictures / old Office are refused with a clear message', async () => {
    await expect(readListFile('a.png', new Uint8Array([1]))).rejects.toBeInstanceOf(ListFileError)
    await expect(readListFile('a.doc', new Uint8Array([1]))).rejects.toMatchObject({ code: 'OLD_FORMAT' })
  })
})

describe('family codes (piece 2)', async () => {
  const { claimDecision, cleanCode, newCode } = await import('@/lib/class-lists/invites')
  it('a code is easy to read off a paper and typed any way', () => {
    const c = newCode()
    expect(c).toMatch(/^TN-[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/)
    expect(cleanCode(c.toLowerCase().replace(/-/g, ' '))).toBe(c)
    expect(cleanCode(c.slice(3).replace('-', ''))).toBe(c)
    expect(cleanCode('TN-AAAA-AAA')).toBeNull()
    expect(cleanCode('TN-AAAA-AAA1')).toBeNull() // 1 is never used (looks like I / L)
  })
  it('with the code: linked unless the school list gave ANOTHER mobile (then it waits for approval)', () => {
    expect(claimDecision({ listPhone: null, phone: '01001234567', withCode: true, accountOlderThanList: false })).toBe('LINK')
    expect(claimDecision({ listPhone: '01001234567', phone: '01001234567', withCode: true, accountOlderThanList: false })).toBe('LINK')
    expect(claimDecision({ listPhone: '01001234567', phone: '01111111111', withCode: true, accountOlderThanList: true })).toBe('HOLD')
  })
  it('without the code («is this your child?»): only a family that existed BEFORE the list, with the list mobile', () => {
    expect(claimDecision({ listPhone: '01001234567', phone: '01001234567', withCode: false, accountOlderThanList: true })).toBe('LINK')
    expect(claimDecision({ listPhone: '01001234567', phone: '01001234567', withCode: false, accountOlderThanList: false })).toBe('HOLD')
  })
})
