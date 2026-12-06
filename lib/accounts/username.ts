/**
 * Registration د2 (owner 5/12): a child with no mobile signs in with a USERNAME the system makes — the first name in
 * Latin letters + «.tn» + 2 digits (e.g. «ahmed.tn24»); more digits only when the short ones are taken. The parent sees
 * it in the family account. Pure: no database. Tests: tests/username.test.ts.
 */

/** Common Egyptian first names → the usual Latin spelling (else letter by letter). */
const KNOWN: Record<string, string> = {
  'احمد': 'ahmed', 'محمد': 'mohamed', 'محمود': 'mahmoud', 'مصطفى': 'mostafa', 'مصطفي': 'mostafa', 'عمر': 'omar', 'علي': 'ali', 'على': 'ali',
  'يوسف': 'youssef', 'يس': 'yassin', 'ياسين': 'yassin', 'حسن': 'hassan', 'حسين': 'hussein', 'ابراهيم': 'ibrahim', 'اسماعيل': 'ismail',
  'خالد': 'khaled', 'كريم': 'karim', 'ادم': 'adam', 'آدم': 'adam', 'زياد': 'ziad', 'مازن': 'mazen', 'سيف': 'seif', 'عبدالله': 'abdallah',
  'عبد الله': 'abdallah', 'عبدالرحمن': 'abdelrahman', 'عبد الرحمن': 'abdelrahman', 'مالك': 'malek', 'تميم': 'tamim', 'حمزة': 'hamza',
  'فارس': 'fares', 'نور': 'nour', 'مريم': 'mariam', 'ملك': 'malak', 'جنى': 'jana', 'جنا': 'jana', 'فريدة': 'farida', 'فرح': 'farah',
  'سلمى': 'salma', 'سلمي': 'salma', 'هنا': 'hana', 'حنين': 'haneen', 'لجين': 'logain', 'رقية': 'rokaya', 'فاطمة': 'fatma', 'سارة': 'sara',
  'ساره': 'sara', 'روان': 'rawan', 'ليلى': 'laila', 'ليلي': 'laila', 'تالية': 'talia', 'كنزي': 'kenzy', 'كنزى': 'kenzy', 'جودي': 'jody',
  'جودى': 'jody', 'بيشوي': 'beshoy', 'بيشوى': 'beshoy', 'مينا': 'mina', 'كيرلس': 'kirollos', 'مارك': 'mark', 'بيتر': 'peter', 'جورج': 'george',
  'ماريا': 'maria', 'مارينا': 'marina', 'كاترين': 'katrin', 'ايرين': 'irene', 'يوستينا': 'yostina', 'ابانوب': 'abanoub', 'مارتن': 'martin',
}

const LETTERS: Record<string, string> = {
  'ا': 'a', 'أ': 'a', 'إ': 'e', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r',
  'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l',
  'م': 'm', 'ن': 'n', 'ه': 'h', 'ة': 'a', 'و': 'o', 'ي': 'y', 'ى': 'a', 'ئ': 'e', 'ؤ': 'o', 'ء': '',
}

/** The first name in Latin letters (a-z only, 2–12 letters); «student» when nothing usable is left. */
export function latinName(firstName: string): string {
  const raw = String(firstName ?? '').trim().replace(/[ً-ْـ]/g, '') // harakat + tatweel
  const first = raw.split(/\s+/)[0] ?? ''
  const two = raw.split(/\s+/).slice(0, 2).join(' ')
  const key = (x: string) => x.replace(/[أإآ]/g, 'ا') // «أحمد» = «احمد»
  let out = KNOWN[two] ?? KNOWN[key(two)] ?? KNOWN[first] ?? KNOWN[key(first)] ?? KNOWN[key(first).replace(/^ال/, '')]
  if (!out) {
    out = [...first.toLowerCase()].map((ch) => (/[a-z]/.test(ch) ? ch : LETTERS[ch] ?? '')).join('')
  }
  out = out.replace(/[^a-z]/g, '').slice(0, 12)
  return out.length >= 2 ? out : 'student'
}

export const USERNAME_RE = /^[a-z]{2,12}\.tn\d{2,6}$/

/** Looks like one of our usernames (the login box: mobile, e-mail, registration number or this). */
export const isUsername = (v: string) => USERNAME_RE.test(String(v ?? '').trim().toLowerCase())

/**
 * The username for a first name: 2 digits while some are free, then 3, then 4… `taken` = the usernames already used
 * with this name. `rand` (0 ≤ r < 1) is injectable for tests.
 */
export function makeUsername(firstName: string, taken: Iterable<string>, rand: () => number = Math.random): string {
  const name = latinName(firstName)
  const used = new Set([...taken].map((x) => x.toLowerCase()))
  for (let digits = 2; digits <= 6; digits++) {
    const lo = 10 ** (digits - 1), span = 9 * lo
    const free = span - [...used].filter((u) => new RegExp(`^${name}\\.tn\\d{${digits}}$`).test(u)).length
    if (free <= 0) continue
    for (let i = 0; i < 50; i++) {
      const u = `${name}.tn${lo + Math.floor(rand() * span)}`
      if (!used.has(u)) return u
    }
    for (let n = lo; n < lo + span; n++) if (!used.has(`${name}.tn${n}`)) return `${name}.tn${n}`
  }
  throw new Error('No free username')
}
