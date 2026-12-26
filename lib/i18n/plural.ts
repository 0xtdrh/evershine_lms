/**
 * Arabic counts (owner 21/11: "6 طالب" must be "6 طلاب"). Egyptian rule: 1 → singular, 2 → dual,
 * 3-10 → plural, 11+ → singular again. Pure; use for any "number + noun" in an Arabic message.
 */

export interface ArNoun { one: string; two: string; few: string }

export const AR_NOUN = {
  student: { one: 'طالب', two: 'طالبين', few: 'طلاب' },
  session: { one: 'حصة', two: 'حصتين', few: 'حصص' },
  day: { one: 'يوم', two: 'يومين', few: 'أيام' },
  month: { one: 'شهر', two: 'شهرين', few: 'شهور' },
  group: { one: 'جروب', two: 'جروبين', few: 'جروبات' },
  item: { one: 'عنصر', two: 'عنصرين', few: 'عناصر' },
  invoice: { one: 'فاتورة', two: 'فاتورتين', few: 'فواتير' },
  room: { one: 'قاعة', two: 'قاعتين', few: 'قاعات' },
  hour: { one: 'ساعة', two: 'ساعتين', few: 'ساعات' },
  year: { one: 'سنة', two: 'سنتين', few: 'سنين' },
  certificate: { one: 'شهادة', two: 'شهادتين', few: 'شهادات' },
  excuse: { one: 'عذر', two: 'عذرين', few: 'أعذار' },
  task: { one: 'مهمة', two: 'مهمتين', few: 'مهام' },
  lesson: { one: 'درس', two: 'درسين', few: 'دروس' },
  level: { one: 'مستوى', two: 'مستويين', few: 'مستويات' },
  photo: { one: 'صورة', two: 'صورتين', few: 'صور' },
  video: { one: 'فيديو', two: 'فيديوهين', few: 'فيديوهات' },
  question: { one: 'سؤال', two: 'سؤالين', few: 'أسئلة' },
  minute: { one: 'دقيقة', two: 'دقيقتين', few: 'دقايق' },
  place: { one: 'مكان', two: 'مكانين', few: 'أماكن' },
  family: { one: 'عيلة', two: 'عيلتين', few: 'عائلات' },
  child: { one: 'طفل', two: 'طفلين', few: 'أطفال' },
  partner: { one: 'شريك', two: 'شريكين', few: 'شركاء' },
  guest: { one: 'ضيف', two: 'ضيفين', few: 'ضيوف' },
  term: { one: 'ترم', two: 'ترمين', few: 'ترمات' },
  classroom: { one: 'فصل', two: 'فصلين', few: 'فصول' },
  piece: { one: 'قطعة', two: 'قطعتين', few: 'قطع' },
  trip: { one: 'مشوار', two: 'مشوارين', few: 'مشاوير' },
  part: { one: 'جزء', two: 'جزئين', few: 'أجزاء' },
  stamp: { one: 'ختم', two: 'ختمين', few: 'أختام' },
  project: { one: 'مشروع', two: 'مشروعين', few: 'مشاريع' },
  staff: { one: 'موظف', two: 'موظفين', few: 'موظفين' },
  star: { one: 'نجمة', two: 'نجمتين', few: 'نجوم' },
  time: { one: 'مرة', two: 'مرتين', few: 'مرات' },
  homework: { one: 'واجب', two: 'واجبين', few: 'واجبات' },
} satisfies Record<string, ArNoun>

/** "6 طلاب", "2 طالبين", "12 طالب", "1 طالب" (the number is part of the text). */
export function arCount(n: number, noun: ArNoun): string {
  return `${n} ${arNounFor(n, noun)}`
}

/** Only the word, when the number is drawn apart (a big number with its word under it). */
export function arNounFor(n: number, noun: ArNoun): string {
  const k = Math.abs(Math.trunc(n))
  return k === 2 ? noun.two : k >= 3 && k <= 10 ? noun.few : noun.one
}
