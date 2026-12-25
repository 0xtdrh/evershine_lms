/** 6-4 CRM: shared words for the screens. */
import { L } from '@/lib/i18n/client'
import { HEAT_TEXT, STAGE_TEXT, type Heat, type Stage } from '@/lib/crm/journey'

export const KIND_TEXT: Record<string, [string, string, string]> = {
  FAMILY: ['Family', 'عيلة', '👨‍👩‍👧'], STUDENT: ['Student 18+', 'طالب 18+', '🎓'], SCHOOL: ['School', 'مدرسة', '🏫'], COMPANY: ['Company', 'شركة', '🏢'],
  PARTNER: ['Possible partner', 'شريك محتمل', '🤝'], SPONSOR: ['Sponsor', 'راعي', '⭐'], CUSTOMER: ['Product customer', 'عميل منتجات', '📦'],
}
export const LOST_TEXT: Record<string, [string, string]> = {
  PRICE: ['Price', 'السعر'], TIME: ['Times do not suit', 'المواعيد مش مناسبة'], PLACE: ['Place is far', 'المكان بعيد'], AGE: ['Age does not fit', 'السن مش مناسب'],
  OTHER_PLACE: ['Went elsewhere', 'راحوا مكان تاني'], NO_ANSWER: ['Never answered', 'مابيردوش خالص'], NOT_NOW: ['Not interested now', 'مش مهتمين دلوقتي'], OTHER: ['Other', 'سبب تاني'],
}
export const OUTCOME_TEXT: Record<string, [string, string]> = {
  ANSWERED: ['Answered', 'ردّوا'], NO_ANSWER: ['No answer', 'مردّوش'], CALL_BACK: ['Call back later', 'كلّمونا بعدين'], INTERESTED: ['Interested', 'مهتمين'], NOT_INTERESTED: ['Not interested', 'مش مهتمين'],
}
export const EVENT_TEXT: Record<string, [string, string, string]> = {
  FORM: ['Sent a form', 'بعتوا فورم', '📝'], VISIT: ['Visited', 'زاروا', '👀'], CALL: ['Call', 'مكالمة', '📞'], WHATSAPP: ['WhatsApp', 'واتساب', '💬'], REPLY: ['Showed interest', 'أظهروا اهتمام', '✨'],
  NOTE: ['Note', 'ملاحظة', '🗒️'], NOT_NOW: ['Not now', 'مش دلوقتي', '⏸️'], LOST: ['Not interested', 'مش مهتمين', '✖️'], REOPENED: ['Opened again', 'اتفتح تاني', '↩️'], ASSIGNED: ['Given to someone', 'اتوزّع', '👤'],
  EVENT_CAME: ['Came to an event', 'حضروا فعالية', '🎉'],
  GIFT_START: ['Started the gift course', 'بدأوا الكورس الهدية', '🎁'], GIFT_DONE: ['Finished the gift course', 'خلّصوا الكورس الهدية', '🎁'], TEST_DONE: ['Took the test', 'عملوا الاختبار', '🧩'],
}
export const STATUS_TEXT: Record<string, [string, string]> = { OPEN: ['Open', 'مفتوح'], NOT_NOW: ['Not now', 'مش دلوقتي'], LOST: ['Not interested', 'مش مهتم'], WON: ['Joined', 'انضم'] }

export const t3 = (m: Record<string, [string, string] | [string, string, string]>, k: string | null | undefined) => (k && m[k] ? L(m[k][0], m[k][1]) : k ?? '')
export const stageText = (s: string) => (STAGE_TEXT[s as Stage] ? L(STAGE_TEXT[s as Stage][0], STAGE_TEXT[s as Stage][1]) : s)
export const heatBadge = (h: Heat) => `${HEAT_TEXT[h][2]} ${L(HEAT_TEXT[h][0], HEAT_TEXT[h][1])}`
export const HEAT_CLASS: Record<Heat, string> = { HOT: 'bg-rose-100 text-rose-700', WARM: 'bg-amber-100 text-amber-800', COLD: 'bg-sky-100 text-sky-700' }
export const fmtWhen = (iso: string | null) => (iso ? new Date(iso).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '')

export type Options = { people: { id: string; name: string; role: string }[]; campuses: { id: string; name: string }[]; ads?: { id: string; name: string; code: string }[]; me: string }
