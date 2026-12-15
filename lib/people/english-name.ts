/**
 * S1008 (owner 15/12): English names (a child's full name for certificates, a staff member's name). Pure, tests in
 * tests/english-name.test.ts. Latin letters only, at least two words, each word starts with a capital letter.
 */

export interface EnglishNameResult { ok: boolean; value?: string; message?: string }

export function cleanEnglishName(raw: unknown): EnglishNameResult {
  const v = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  if (!v) return { ok: false, message: 'Write the name in English · اكتب الاسم بالإنجليزي' }
  if (v.length > 120) return { ok: false, message: 'The name is too long · الاسم طويل أوي' }
  if (!/^[A-Za-z][A-Za-z.'\- ]*$/.test(v)) return { ok: false, message: 'English letters only · حروف إنجليزي بس' }
  const words = v.split(' ').filter((w) => /[A-Za-z]/.test(w))
  if (words.length < 2) return { ok: false, message: 'Write at least two names · اكتب اسمين على الأقل' }
  const value = words.map((w) => w.split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p)).join('-')).join(' ')
  return { ok: true, value }
}
