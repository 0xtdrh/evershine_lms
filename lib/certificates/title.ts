/**
 * S890 (owner 13/12) — the certificate title in the language of the certificate / the screen. Pure (tests:
 * tests/certificates-language.test.ts).
 *
 * The stored title never changes (it is part of an issued certificate): the titles the SYSTEM writes are known patterns,
 * so they are translated when they are drawn. A title somebody typed (a workshop name) stays exactly as it was written.
 */

export type TitleLang = 'ar' | 'en'

const MONTHS: Record<TitleLang, string[]> = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}
const monthText = (ym: string, lang: TitleLang) => {
  const m = ym.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  return m ? `${MONTHS[lang][Number(m[2]) - 1]} ${m[1]}` : ym
}

/** «Level 2» ↔ «المستوى 2»; any other level name stays as it is. */
export function levelNameIn(name: string, lang: TitleLang): string {
  const m = name.trim().match(/^(?:Level|المستوى)\s+(\d+)$/i)
  return m ? `${lang === 'ar' ? 'المستوى' : 'Level'} ${m[1]}` : name
}

/** [what the system writes, its Arabic, its English] — {1} = the captured name, {m} = the captured month, {n} = a number. */
const KNOWN: [RegExp, (m: RegExpMatchArray, lang: TitleLang) => string][] = [
  // students
  [/^(?:(.+) — )?Level Completion$/, (m, l) => withName(l === 'ar' ? 'إتمام المستوى' : 'Level Completion', m[1], l)],
  [/^(.+) — Track Graduation$/, (m, l) => withName(l === 'ar' ? 'تخرّج من المسار' : 'Track Graduation', m[1], l)],
  [/^Star of the Month — (.+) — (\d{4}-\d{2})$/, (m, l) => `${l === 'ar' ? 'نجم الشهر' : 'Star of the Month'} — ${m[1]} — ${monthText(m[2], l)}`],
  // instructors (lib/certificates/staff-certs.ts staffTitle writes Arabic)
  [/^مدرّب معتمد من TechNova(?: — (.+))?$/, (m, l) => `${l === 'ar' ? 'مدرّب معتمد من TechNova' : 'TechNova Certified Instructor'}${m[1] ? ` — ${m[1]}` : ''}`],
  [/^شهادة حضور تدريب$/, (_m, l) => (l === 'ar' ? 'شهادة حضور تدريب' : 'Training Attendance')],
  [/^مدرّب الشهر(?: — (\d{4}-\d{2}))?$/, (m, l) => `${l === 'ar' ? 'مدرّب الشهر' : 'Instructor of the Month'}${m[1] ? ` — ${monthText(m[1], l)}` : ''}`],
  [/^شكر وتقدير — (\d+) (?:سنة|سنتين|سنين) مع TechNova$/, (m, l) => (l === 'ar' ? m[0] : `Appreciation — ${m[1]} ${m[1] === '1' ? 'year' : 'years'} with TechNova`)],
  [/^إتمام فترة التعيين بنجاح$/, (_m, l) => (l === 'ar' ? 'إتمام فترة التعيين بنجاح' : 'Onboarding Completed')],
  // a recorded course: «Course — Level 1»
  [/^(.+) — (Level \d+)$/, (m, l) => `${m[1]} — ${levelNameIn(m[2], l)}`],
]

/** Arabic reads «إتمام المستوى — Robotics», English keeps the order it was issued with («Robotics — Level Completion»). */
function withName(words: string, name: string | undefined, lang: TitleLang) {
  if (!name) return words
  return lang === 'ar' ? `${words} — ${name}` : `${name} — ${words}`
}

export function certTitleIn(title: string, lang: TitleLang): string {
  const t = String(title ?? '').trim()
  for (const [re, f] of KNOWN) {
    const m = t.match(re)
    if (m) return f(m, lang)
  }
  return t
}
