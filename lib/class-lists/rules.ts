/**
 * Schools pack part B (owner 16/12): read a school's class list in ANY shape — one sheet for the whole school (a «class»
 * column), a sheet per class, a file per class, a Word table or a list of names, CSV, or text pasted from anywhere.
 * PURE: no database. The readers (read.ts) turn a file into tables; this file finds the columns and makes the rows.
 *
 * Only the child's name is required (owner: «الاسم والفصل»); the class can come from a column, the sheet name, the file
 * name or the one class chosen on screen. Phone / birth date / gender / parent name are optional.
 */

export interface ListRow {
  /** 1-based line in its table (for «row 7 has no name») */
  line: number
  /** where it came from: sheet / file name */
  source: string
  name: string
  className: string | null
  phone: string | null
  birthDate: string | null // YYYY-MM-DD
  gender: 'MALE' | 'FEMALE' | null
  parentName: string | null
  problems: string[]
}

export interface Table { source: string; rows: string[][] }

export type Field = 'name' | 'first' | 'last' | 'className' | 'phone' | 'birthDate' | 'gender' | 'parentName' | 'number'

/** header words (already normalised by `norm`) → field. Order matters: the first field whose word is IN the header wins. */
const HEADERS: [Field, string[]][] = [
  ['phone', ['موبايل', 'تليفون', 'تلفون', 'هاتف', 'جوال', 'رقم ولي', 'واتساب', 'mobile', 'phone', 'tel', 'whatsapp', 'contact']],
  ['parentName', ['ولي الامر', 'وليالامر', 'اسم الاب', 'اسم الام', 'الاب', 'الام', 'parent', 'guardian', 'father', 'mother']],
  ['birthDate', ['تاريخ الميلاد', 'الميلاد', 'مواليد', 'birth', 'dob', 'born']],
  ['gender', ['النوع', 'الجنس', 'نوع', 'gender', 'sex']],
  ['className', ['الفصل', 'فصل', 'الصف', 'صف', 'السنه', 'المرحله', 'الشعبه', 'class', 'grade', 'section', 'room', 'year']],
  ['first', ['الاسم الاول', 'first name', 'firstname', 'given']],
  ['last', ['اسم العائله', 'اللقب', 'last name', 'lastname', 'surname', 'family name']],
  ['name', ['اسم الطالب', 'اسم الطفل', 'الاسم', 'اسم', 'الطالب', 'الطفل', 'student', 'name', 'child', 'pupil']],
  ['number', ['م', '#', 'no', 'رقم', 'مسلسل', 'serial', 'id', 'كود', 'code']],
]

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
export function latinDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (c) => String(AR_DIGITS.indexOf(c) >= 0 ? AR_DIGITS.indexOf(c) : FA_DIGITS.indexOf(c)))
}

/** Arabic letters made comparable: no tashkeel / tatweel, أ إ آ → ا, ة → ه, ى → ي, ؤ ئ → و ي; lower-case latin; one space. */
export function norm(s: string): string {
  return latinDigits(String(s ?? ''))
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}#]+/gu, ' ')
    .trim().toLowerCase().replace(/\s+/g, ' ')
}

/** A child's name for finding the same child: normalised, «عبد ال…» joined, «بن / ابن» dropped. */
export function nameKey(s: string): string {
  return norm(s).replace(/(^| )عبد /g, '$1عبد').split(' ').filter((w) => w && w !== 'بن' && w !== 'ابن').join(' ')
}

/** How alike two names are (0..1): same words in order count most; the first two words decide. */
export function nameMatch(a: string, b: string): number {
  const x = nameKey(a).split(' '), y = nameKey(b).split(' ')
  if (!x[0] || !y[0]) return 0
  if (x.join(' ') === y.join(' ')) return 1
  const n = Math.min(x.length, y.length)
  let same = 0
  for (let i = 0; i < n; i++) if (x[i] === y[i]) same++; else break
  if (same >= 2 && same === n) return 0.9 // one is the other with more names («يوسف احمد» / «يوسف احمد محمد»)
  if (same >= 2) return 0.75
  return same / Math.max(x.length, y.length) * 0.6
}

/** Egyptian mobile → 01xxxxxxxxx (Arabic digits, +20 / 0020 / lost leading 0 all accepted); anything else → null. */
export function egMobile(raw: unknown): string | null {
  const d = latinDigits(String(raw ?? '')).replace(/\D/g, '')
  const m = d.match(/^(?:0020|20)?0?(1[0125]\d{8})$/)
  return m ? `0${m[1]}` : null
}

/** A date written D/M/YYYY, YYYY-M-D, an Excel serial or a Date → YYYY-MM-DD (null when it is not a real date). */
export function birthOf(raw: unknown): string | null {
  if (raw instanceof Date && !isNaN(raw.getTime())) return raw.toISOString().slice(0, 10)
  const s = latinDigits(String(raw ?? '')).trim()
  if (!s) return null
  let y: number, m: number, d: number
  let r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (r) { y = +r[1]; m = +r[2]; d = +r[3] }
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) { d = +r[1]; m = +r[2]; y = +r[3] }
  else if (/^\d{5}$/.test(s)) { const t = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate() }
  else return null
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || y < 1990 || y > 2030) return null
  return t.toISOString().slice(0, 10)
}

export function genderOf(raw: unknown): 'MALE' | 'FEMALE' | null {
  const s = norm(String(raw ?? ''))
  if (!s) return null
  if (/^(ذ|ذكر|ولد|m|male|boy)$/.test(s)) return 'MALE'
  if (/^(ا|انثي|انثى|بنت|f|female|girl)$/.test(s)) return 'FEMALE'
  return null
}

/** Which field a header cell is (null = unknown column). */
export function fieldOf(header: string): Field | null {
  const h = norm(header)
  if (!h) return null
  for (const [f, words] of HEADERS) if (words.some((w) => h === w || (w.length > 2 && h.includes(w)))) return f
  return null
}

/** The header row: the first of the first 8 rows with a name column (or first+last). Returns its index and the columns. */
export function findHeader(rows: string[][]): { at: number; cols: Map<number, Field> } | null {
  for (let i = 0; i < Math.min(8, rows.length); i++) {
    const cols = new Map<number, Field>()
    const filled = rows[i].filter((c) => String(c ?? '').trim())
    if (filled.length === 1 && filled[0].length > 20) continue // a title line («School X — list of names»)
    rows[i].forEach((c, j) => { const f = String(c ?? '').length <= 30 ? fieldOf(c) : null; if (f && ![...cols.values()].includes(f)) cols.set(j, f) })
    const fs = [...cols.values()]
    if (fs.includes('name') || fs.includes('first')) return { at: i, cols }
  }
  return null
}

/** «KG2-A», «فصل 3 ب», «Grade 4», «الصف الأول»: a class title line (names never carry digits or these words) */
const looksLikeClass = (s: string) => s.length <= 30 && (/\d/.test(latinDigits(s)) || /^(فصل|الفصل|صف|الصف|kg|grade|class|year|السنه|المستوي)/i.test(norm(s)))
const looksLikeName = (s: string) => {
  const t = norm(s)
  return t.length >= 2 && /\p{L}/u.test(t) && !/^\d+$/.test(t) && t.split(' ').length <= 8
}

/**
 * A table → rows. With a header row its columns are used; without one, a table of one / two columns is read as names
 * (+ a phone when the second column is one). `fallbackClass` = sheet / file name or the class chosen on screen.
 */
export function rowsFromTable(t: Table, fallbackClass: string | null): ListRow[] {
  const rows = t.rows.map((r) => r.map((c) => String(c ?? '').trim()))
  const h = findHeader(rows)
  const out: ListRow[] = []
  const make = (line: number, get: (f: Field) => string) => {
    const full = [get('first'), get('last')].filter(Boolean).join(' ')
    const name = (get('name') || full).replace(/\s+/g, ' ').trim()
    const phoneRaw = get('phone')
    const birthRaw = get('birthDate')
    const genderRaw = get('gender')
    const row: ListRow = {
      line, source: t.source, name, className: get('className') || fallbackClass, phone: egMobile(phoneRaw),
      birthDate: birthOf(birthRaw), gender: genderOf(genderRaw), parentName: get('parentName') || null, problems: [],
    }
    if (!name) row.problems.push('NO_NAME')
    else if (!looksLikeName(name)) row.problems.push('BAD_NAME')
    if (phoneRaw && !row.phone) row.problems.push('BAD_PHONE')
    if (birthRaw && !row.birthDate) row.problems.push('BAD_BIRTH')
    if (!row.className) row.problems.push('NO_CLASS')
    return row
  }
  if (h) {
    for (let i = h.at + 1; i < rows.length; i++) {
      const r = rows[i]
      if (r.every((c) => !c)) continue
      const get = (f: Field) => { for (const [j, g] of h.cols) if (g === f) return r[j] ?? ''; return '' }
      // a «class» line inside the table (a row with one cell like «KG2-A») changes the class of the rows under it
      const filled = r.filter(Boolean)
      if (filled.length === 1 && h.cols.size >= 2 && looksLikeClass(filled[0])) { fallbackClass = filled[0]; continue }
      out.push(make(i + 1, get))
    }
    return out
  }
  // no header: names (and maybe a phone) per row
  rows.forEach((r, i) => {
    const cells = r.filter(Boolean).filter((c) => !/^\d{1,3}$/.test(latinDigits(c))) // drop a serial number column
    if (!cells.length) return
    const phone = cells.find((c) => egMobile(c))
    const name = cells.find((c) => c !== phone && looksLikeName(c)) ?? ''
    if (!name && !phone) return
    out.push(make(i + 1, (f) => (f === 'name' ? name : f === 'phone' ? phone ?? '' : '')))
  })
  return out
}

/** Pasted text / a list of names → one table (one line = one child; tabs, «-», «،» or «,» split a phone off). */
export function tableFromText(text: string, source = 'paste'): Table {
  const rows = latinDigits(text).split(/\r?\n/).map((l) => l.replace(/^\s*(\d{1,3}[).\-\s]+|[-•*·]\s*)/, '').trim()).filter(Boolean)
    .map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s+[-–|،,]\s+|\s*[|،]\s*|,\s*(?=\+?\d)/)).map((c) => c.trim()))
  return { source, rows }
}

/** CSV → table (quotes, commas or semicolons). */
export function tableFromCsv(text: string, source = 'csv'): Table {
  const sep = (text.split('\n')[0] ?? '').split(';').length > (text.split('\n')[0] ?? '').split(',').length ? ';' : ','
  const rows: string[][] = []
  let cur: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c; continue }
    if (c === '"') q = true
    else if (c === sep) { cur.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(cell); rows.push(cur); cur = []; cell = '' }
    else cell += c
  }
  if (cell || cur.length) { cur.push(cell); rows.push(cur) }
  return { source, rows: rows.filter((r) => r.some((c) => c.trim())) }
}

/** A sheet / file name that is a class name («KG2-A.xlsx», «فصل 3 ب») — null for «Sheet1», «ورقة1», «students». */
export function classFromSource(source: string): string | null {
  const base = source.replace(/\.[a-z0-9]{2,5}$/i, '').trim()
  const n = norm(base)
  if (!n || /^(sheet|ورقه|ورقة|page|table|جدول|paste|csv|students?|الطلاب|طلاب|كشف|list|names|اسماء)\s*\d*$/.test(n)) return null
  return base.slice(0, 40)
}

export interface ReadResult {
  rows: ListRow[]
  classes: { name: string; count: number }[]
  /** the same child twice in the list (same class + same name) */
  repeats: { line: number; source: string; name: string }[]
  problems: number
}

/** Every table of the upload → the rows, the classes found, repeats inside the list. `chosenClass` overrides nothing it reads. */
export function readTables(tables: Table[], chosenClass: string | null): ReadResult {
  const rows: ListRow[] = []
  for (const t of tables) rows.push(...rowsFromTable(t, classFromSource(t.source) ?? chosenClass))
  const seen = new Set<string>()
  const repeats: ReadResult['repeats'] = []
  for (const r of rows) {
    if (!r.name) continue
    const k = `${norm(r.className ?? '')}|${nameKey(r.name)}`
    if (seen.has(k)) { repeats.push({ line: r.line, source: r.source, name: r.name }); r.problems.push('REPEAT') } else seen.add(k)
  }
  const cls = new Map<string, number>()
  for (const r of rows) if (r.className && !r.problems.length) cls.set(r.className, (cls.get(r.className) ?? 0) + 1)
  return { rows, classes: [...cls.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'ar')), repeats, problems: rows.filter((r) => r.problems.length).length }
}

export const PROBLEM_TEXT: Record<string, { en: string; ar: string }> = {
  NO_NAME: { en: 'No name', ar: 'مفيش اسم' },
  BAD_NAME: { en: 'Does not look like a name', ar: 'ده مش شكل اسم' },
  BAD_PHONE: { en: 'The mobile is not a correct Egyptian mobile', ar: 'الموبايل مش رقم مصري صح' },
  BAD_BIRTH: { en: 'The birth date cannot be read', ar: 'تاريخ الميلاد مش مفهوم' },
  NO_CLASS: { en: 'No class — choose the class', ar: 'مفيش فصل — اختار الفصل' },
  REPEAT: { en: 'The same child twice in the list', ar: 'نفس الطفل متكرر في الكشف' },
}
