/** Words shared by the courses page (one place for courses, 13/12). */
import { L } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { ageText } from '@/lib/site/courses'
import type { HubItem } from '@/lib/courses/hub-engine'
import type { HubTab, Missing } from '@/lib/courses/hub-rules'

export const LEVEL_NOUN = { one: 'مستوى', two: 'مستويين', few: 'مستويات' }
export const THING_NOUN = { one: 'حاجة', two: 'حاجتين', few: 'حاجات' }
export const levelsText = (n: number) => L(`${n} levels`, arCount(n, LEVEL_NOUN))
export const money = (n: number) => L(`EGP ${n.toLocaleString('en-US')}`, `${n.toLocaleString('en-US')} ج.م`)
export const perText = (t: 'MONTHLY' | 'FULL_LEVEL') => (t === 'MONTHLY' ? L('a month', 'في الشهر') : L('a level', 'للمستوى'))
export const agesOf = (i: Pick<HubItem, 'minAge' | 'maxAge'>, ar: boolean) => ageText(i.minAge, i.maxAge, ar)

export const tabText = (t: HubTab) => ({
  overview: L('Overview', 'نظرة عامة'), levels: L('Levels & prices', 'المستويات والأسعار'), curriculum: L('Curriculum', 'المنهج'),
  ways: L('Ways to learn', 'طرق التعلّم'), display: L('Course page', 'صفحة العرض'), groups: L('Groups', 'الجروبات'),
})[t]

/** What is missing, in words, and the word on its button. */
export function missingText(m: Missing): { text: string; action: string } {
  const n = m.count ?? 0
  switch (m.key) {
    case 'noLevels': return { text: L('No levels yet', 'لسه مفيش مستويات'), action: L('Add', 'ضيفها') }
    case 'noPrice': return { text: L(`${n} level(s) without a price`, `${arCount(n, LEVEL_NOUN)} من غير سعر`), action: L('Set it', 'حدّده') }
    case 'noAges': return { text: L('No age written', 'السن مش مكتوب'), action: L('Write it', 'اكتبه') }
    case 'firstCurriculum': return { text: L('The first level has no published curriculum', 'أول مستوى منهجه لسه مش منشور'), action: L('Open', 'افتحه') }
    case 'moreCurriculum': return { text: L(`${n} more level(s) without a published curriculum`, `${arCount(n, LEVEL_NOUN)} كمان من غير منهج منشور`), action: L('Open', 'افتحها') }
    case 'noSummary': return { text: L('No short description for families', 'مفيش وصف قصير للأهالي'), action: L('Write it', 'اكتبه') }
    case 'noOutcomes': return { text: L('«What the child will be able to do» is empty', '«ابنك هيقدر يعمل إيه» فاضية'), action: L('Write it', 'اكتبها') }
    case 'noImage': return { text: L('No photos yet', 'مفيش صور لسه'), action: L('Add', 'ضيف صورة') }
    case 'notShown': return { text: L('Not shown on the website yet', 'لسه مش ظاهر على الموقع'), action: L('Show it', 'اظهره') }
  }
}
export const missingCount = (n: number) => L(`${n} missing`, `ناقصه ${n === 1 ? 'حاجة' : n === 2 ? 'حاجتين' : arCount(n, THING_NOUN)}`)
export { AR_NOUN, arCount }
