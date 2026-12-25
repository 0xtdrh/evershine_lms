/**
 * Final test 14/11: server error messages shown in the screen language.
 *
 * 1. Many routes answer "English sentence · جملة عربي" — keep only the side of the screen language.
 * 2. The most common English-only messages (permission, not found, rate limit…) get an Arabic version.
 * Pure (no React): used by lib/api-client.ts when it builds an ApiError, so every screen gets it at once.
 */

import { sessionDay } from '../dates/session-day'

export type Lang = 'en' | 'ar'

const ARABIC = /[؀-ۿ]/

/** Exact English messages → Arabic (server defaults + the ones the final test met). */
const KNOWN: Record<string, string> = {
  'This branch is not yours': 'الفرع ده مش ضمن فروعك.',
  'You do not have permission to perform this action': 'العملية دي مش ضمن صلاحياتك. كلّم المدير لو محتاجها.',
  'Authentication required': 'لازم تسجّل دخول الأول.',
  'Resource already exists': 'ده موجود قبل كده.',
  'Too many requests. Please try again later.': 'محاولات كتير ورا بعض. استنى شوية وجرّب تاني.',
  'An unexpected error occurred. Please try again.': 'حصلت مشكلة. جرّب تاني بعد شوية.',
  'You are not assigned to this section': 'الجروب ده مش من جروباتك.',
  'Not your group': 'الدرس ده مش من جروبك.',
  'This lesson is not open yet': 'الدرس ده لسه ما اتفتحش.',
  'Academic year is locked': 'الفترة دي مقفولة، مينفعش تعديل فيها.',
  'Invalid JSON': 'البيانات اللي اتبعتت مش مظبوطة.',
  'Payment proof too large. Maximum allowed size is 4 MB.': 'الملف كبير. أقصى حجم 4 ميجا.',
  'Invalid payment proof format. Only JPG, PNG, and PDF are accepted.': 'نوع الملف مش مقبول. ابعت صورة JPG أو PNG أو ملف PDF بس.',
  'The proof must be uploaded through the system': 'ارفع الإيصال من هنا (مش لينك من مكان تاني).',
  'Cannot upload proof for a paid invoice': 'الفاتورة دي مدفوعة خلاص.',
  'You can only open your own branch': 'تقدر تفتح فروعك بس.',
  'Validation failed': 'البيانات فيها حاجة ناقصة أو غلط.',
}

/**
 * Owner 4/12 («انجليزى ؟» on the follow-ups page): automatic contact-log notes that older code saved in English only.
 * New ones are saved «English · عربي»; these patterns show the old rows in Arabic too.
 */
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Absent two sessions in a row \(last: (.+), (\d{4}-\d{2}-\d{2})\)\. Please call the parent\.$/, (m) => `غاب حصتين ورا بعض (آخر حصة: ${m[1]}، ${sessionDay(m[2], true)}). كلّم ولي الأمر.`],
  [/^Did not (confirm|read) the announcement "([\s\S]+)" — please call\.$/, (m) => `${m[1] === 'confirm' ? 'ماأكّدش' : 'ماقراش'} الإعلان «${m[2]}» — كلّمهم.`],
  [/^Wallet top-up ?(\S*): ([\d.,]+) EGP(?:, paid (\d+) invoice\(s\) automatically)?\.$/, (m) => `شحن المحفظة ${m[1]}: ${m[2]} ج.م${m[3] ? `، واتدفع منه ${m[3]} فاتورة تلقائي` : ''}.`],
  [/^Low wallet balance alert sent in the parent portal \(([\d.,-]+) EGP, next month ([\d.,]+) EGP\)\.$/, (m) => `اتبعت تنبيه «رصيد المحفظة قليل» في بوابة ولي الأمر (الرصيد ${m[1]} ج.م، الشهر الجاي ${m[2]} ج.م).`],
  [/^Reply to the session report (\S+): ([\s\S]*)$/, (m) => `رد على تقرير حصة ${sessionDay(m[1], true)}: ${m[2]}`],
]

function fromPattern(msg: string): string | null {
  for (const [re, ar] of PATTERNS) { const m = msg.match(re); if (m) return ar(m) }
  return null
}

/** "<Entity> not found" → Arabic. */
function notFound(msg: string): string | null {
  const m = msg.match(/^(.{1,60}) not found$/)
  return m ? 'مش لاقيين المطلوب (ممكن يكون اتمسح أو مش من صلاحياتك).' : null
}

/** "English · عربي" (either order) → the side in `lang`. Null when the text is not such a pair. */
function pickSide(msg: string, lang: Lang): string | null {
  const parts = msg.split(' · ')
  if (parts.length < 2) return null
  // ZG03 test (18/12): a name between «» (an Arabic programme name inside the English side) does not decide the side's language
  const isAr = (p: string) => { const bare = p.replace(/«[^»]*»/g, ''); return /[A-Za-z\u0600-\u06FF]/.test(bare) ? ARABIC.test(bare) : ARABIC.test(p) }
  const ar = parts.filter((p) => isAr(p))
  const en = parts.filter((p) => !isAr(p))
  // show of S2671 (25/12): an Arabic group or child name inside the English half («… at this time: روبوتكس 1, Mon 17:00») made both halves look Arabic
  if (!en.length && parts.length === 2) {
    const count = (p: string, re: RegExp) => (p.match(re) ?? []).length, AR = /[\u0600-\u06FF]+/g
    if (count(parts[0], /\b[a-z]{2,}\b/g) >= 3 && count(parts[1], AR) > count(parts[0], AR)) return parts[lang === 'ar' ? 1 : 0].trim()
  }
  // a real pair: both languages present and the English side is a sentence, not a label like "Explorer 1 A"
  // final test 12/12 (WK14): a short server pair «Write why · اكتب السبب» (English FIRST, 2–3 plain words, no digits) is a message too
  const shortPair = parts.length === 2 && !ARABIC.test(parts[0]) && /^[A-Za-z][A-Za-z' ,.!?-]*$/.test(parts[0].trim()) && parts[0].trim().split(/\s+/).length >= 2
  if (!ar.length || !en.length || (!shortPair && !en.some((p) => p.trim().split(/\s+/).length >= 4))) return null
  return (lang === 'ar' ? ar : en).join(' · ').trim()
}

/**
 * S327 (screens, owner 5/12): the default form-check messages (zod) say WHAT TO DO, in Arabic.
 */
const FIELD_RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Required$/i, () => 'مطلوبة — اكتبها'],
  [/^String must contain at least (\d+) character\(s\)$/, (m) => `اكتب ${m[1]} حروف على الأقل`],
  [/^String must contain at most (\d+) character\(s\)$/, (m) => `أقصى حاجة ${m[1]} حرف — اختصر`],
  [/^String must contain exactly (\d+) character\(s\)$/, (m) => `لازم ${m[1]} حرف بالظبط`],
  [/^Invalid email$/i, () => 'الإيميل مش مظبوط (زي name@mail.com)'],
  [/^Invalid url$/i, () => 'اللينك مش مظبوط (لازم يبدأ بـ https://)'],
  [/^Invalid date$/i, () => 'التاريخ مش مظبوط — اختاره من النتيجة'],
  [/^Expected number, received \w+$/, () => 'اكتب رقم'],
  [/^Expected string, received null$/, () => 'مطلوبة — اكتبها'],
  [/^Number must be greater than or equal to ([\d.-]+)$/, (m) => `أقل رقم مسموح ${m[1]}`],
  [/^Number must be greater than ([\d.-]+)$/, (m) => `لازم يكون أكبر من ${m[1]}`],
  [/^Number must be less than or equal to ([\d.-]+)$/, (m) => `أكبر رقم مسموح ${m[1]}`],
  [/^Number must be less than ([\d.-]+)$/, (m) => `لازم يكون أصغر من ${m[1]}`],
  [/^Expected integer, received float$/, () => 'اكتب رقم صحيح من غير كسور'],
  [/^Invalid enum value\./, () => 'اختار واحدة من القايمة'],
  [/^Invalid input$/i, () => 'القيمة دي مش مظبوطة'],
  [/^Array must contain at least (\d+) element\(s\)$/, (m) => `اختار ${m[1]} على الأقل`],
]

/** S327: field names → what the person sees on the screen */
const FIELD_NAMES: Record<string, [string, string]> = {
  firstName: ['First name', 'الاسم الأول'], lastName: ['Last name', 'اسم العيلة'], name: ['Name', 'الاسم'], fullName: ['Full name', 'الاسم بالكامل'],
  title: ['Title', 'العنوان'], phone: ['Phone', 'التليفون'], phoneNumber: ['Phone', 'التليفون'], mobile: ['Mobile', 'الموبايل'],
  fatherPhone: ["Father's phone", 'تليفون الأب'], motherPhone: ["Mother's phone", 'تليفون الأم'], email: ['E-mail', 'الإيميل'],
  password: ['Password', 'الباسورد'], newPassword: ['New password', 'الباسورد الجديد'], amount: ['Amount', 'المبلغ'], price: ['Price', 'السعر'],
  date: ['Date', 'التاريخ'], dueDate: ['Due date', 'الميعاد'], startDate: ['Start date', 'تاريخ البداية'], endDate: ['End date', 'تاريخ النهاية'],
  dateOfBirth: ['Date of birth', 'تاريخ الميلاد'], gender: ['Gender', 'النوع'], address: ['Address', 'العنوان'], notes: ['Notes', 'الملاحظات'],
  reason: ['Reason', 'السبب'], description: ['Description', 'الوصف'], message: ['Message', 'الرسالة'], campusId: ['Branch', 'الفرع'],
  levelId: ['Level', 'المستوى'], subjectId: ['Course', 'الكورس'], classSectionId: ['Group', 'الجروب'], teacherId: ['Instructor', 'المدرب'],
  cnic: ['National ID', 'الرقم القومي'], nationalId: ['National ID', 'الرقم القومي'], method: ['Payment method', 'طريقة الدفع'],
  maxStudents: ['Group size', 'عدد الطلاب'], time: ['Time', 'الميعاد'], category: ['Category', 'النوع'], categoryId: ['Category', 'النوع'],
}

export function fieldLabel(field: string, lang: Lang): string {
  const last = field.split('.').filter((p) => !/^\d+$/.test(p)).pop() ?? field
  const known = FIELD_NAMES[last]
  if (known) return lang === 'ar' ? known[1] : known[0]
  return last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/Id$/, '').trim() || field
}

/** a form-check message in the screen language, with what to do */
export function localizeFieldMessage(msg: string, lang: Lang): string {
  const text = String(msg ?? '').trim()
  if (lang !== 'ar' || ARABIC.test(text)) return localizeMessage(text, lang)
  for (const [re, ar] of FIELD_RULES) { const m = text.match(re); if (m) return ar(m) }
  return localizeMessage(text, lang)
}

/** S327: «check the fields in red: Name (…), Phone (…)» instead of «Validation failed» */
export function validationSummary(fields: { field: string; message: string }[], lang: Lang): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const f of fields) {
    const label = fieldLabel(f.field, lang)
    if (seen.has(label)) continue
    seen.add(label)
    // final test 14/12: a field with no Arabic name («days After») — its Arabic sentence already says which one
    if (lang === 'ar' && f.message && ARABIC.test(f.message) && !ARABIC.test(label)) parts.push(f.message)
    else parts.push(f.message ? `${label} (${f.message})` : label)
  }
  const shown = parts.slice(0, 4).join(lang === 'ar' ? '، ' : ', ') + (parts.length > 4 ? (lang === 'ar' ? ` و${parts.length - 4} كمان` : ` and ${parts.length - 4} more`) : '')
  return lang === 'ar' ? `راجع الخانات اللي باللون الأحمر: ${shown}` : `Check the fields in red: ${shown}`
}

/** S327: the network is down / weak — the request never reached us */
export function networkMessage(lang: Lang): string {
  return lang === 'ar'
    ? 'النت فاصل أو ضعيف — اتأكد من النت وجرّب تاني. اللي كتبته لسه موجود.'
    : 'No connection — check the internet and try again. What you typed is still here.'
}

export function localizeMessage(msg: string | null | undefined, lang: Lang): string {
  const text = String(msg ?? '').trim()
  if (!text) return text
  const side = pickSide(text, lang)
  if (side) return side
  if (lang !== 'ar') return text
  // final test L05 (11/12): «Reply to the session report <date>: <Arabic reply>» was skipped because it held Arabic
  if (ARABIC.test(text)) return /^[A-Za-z]/.test(text) ? (fromPattern(text) ?? text) : text
  return KNOWN[text] ?? fromPattern(text) ?? notFound(text) ?? text
}

/** Language of the page in the browser (cookie set by the language switch); Arabic when no choice yet in an RTL page. */
export function browserLang(): Lang {
  if (typeof document === 'undefined') return 'en'
  const m = document.cookie.match(/(?:^|; )tn-lang=(en|ar)/)
  if (m) return m[1] as Lang
  return document.documentElement.dir === 'rtl' || document.documentElement.lang === 'ar' ? 'ar' : 'en'
}
