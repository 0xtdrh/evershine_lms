/**
 * A stored day inside an Arabic sentence, in words (final test 14/12: «سلمى غابت عن حصة … يوم 2026-11-15»). One place for
 * everything a person reads: the bell, the phone push and WhatsApp. Numbers of documents (TN-INV-2026-00120) are never touched.
 * Pure: tests/dates-in-words.test.ts.
 */
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

export function daysInWords(text: string): string {
  return text
    .replace(/(^|[^\d\w/=-])(\d{4})-(\d{2})-(\d{2})(?![\d\w-])/g, (all, before: string, y: string, m: string, d: string) =>
      (MONTHS[Number(m) - 1] && Number(d) >= 1 && Number(d) <= 31 ? `${before}${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : all))
    .replace(/(^|[^\d\w/=-])(20\d{2})-(0[1-9]|1[0-2])(?![\d\w-])/g, (_all, before: string, y: string, m: string) => `${before}${MONTHS[Number(m) - 1]} ${y}`)
}
