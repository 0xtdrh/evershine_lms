/** Events — the words shown for the codes (one place for every events screen). */
import { L } from '@/lib/i18n/client'

export const KIND_TEXT = (): Record<string, string> => ({
  WORKSHOP: L('Workshop', 'ورشة'), CAMP: L('Camp', 'معسكر'), COMPETITION: L('Competition', 'مسابقة'), OPEN_DAY: L('Open day', 'يوم مفتوح'),
  TRIP: L('Trip', 'رحلة'), TALK: L('Parents talk', 'لقاء أولياء أمور'), ONLINE: L('Online', 'أونلاين'), BIRTHDAY: L('Birthday', 'عيد ميلاد'), OTHER: L('Other', 'أخرى'),
})
export const KIND_ICON: Record<string, string> = { WORKSHOP: '🛠️', CAMP: '🏕️', COMPETITION: '🏆', OPEN_DAY: '🎪', TRIP: '🚌', TALK: '👨‍👩‍👧', ONLINE: '💻', BIRTHDAY: '🎂', OTHER: '✨' }
export const PLACE_TEXT = (): Record<string, string> => ({ BRANCH: L('Our branch', 'فرعنا'), PARTNER: L('Partner place', 'مكان شريك'), ONLINE: L('Online', 'أونلاين'), OUTSIDE: L('Outside place', 'مكان بره') })
export const AUDIENCE_TEXT = (): Record<string, string> => ({
  ANYONE: L('Anyone (guests too)', 'أي حد (والضيوف كمان)'), FAMILIES: L('Our families (brothers and sisters too)', 'عيلاتنا (والإخوات كمان)'), OURS: L('Our students only', 'طلابنا بس'),
})
export const STATUS_TEXT = (): Record<string, string> => ({ DRAFT: L('Draft', 'مسودة'), PUBLISHED: L('Published', 'منشورة'), CANCELLED: L('Cancelled', 'اتلغت'), DONE: L('Closed', 'اتقفلت') })
export const BOOKING_TEXT = (): Record<string, string> => ({ CONFIRMED: L('Confirmed', 'مؤكد'), WAITING: L('Waiting list', 'قائمة الانتظار'), CANCELLED: L('Cancelled', 'اتلغى') })
export const SOURCE_TEXT = (): Record<string, string> => ({ FAMILY: L('Family account', 'حساب العيلة'), FORM: L('Booking link', 'لينك الحجز'), DESK: L('Desk', 'المكتب'), GUEST: L('Guest', 'ضيف') })
export const GROUP_TEXT = (): Record<string, string> => ({ ANY: L('Everybody', 'الكل'), OURS: L('Our students', 'طلابنا'), GUEST: L('Guests', 'الضيوف'), COURSE: L('Students of a course', 'طلاب كورس'), PARTNER: L('Partner families', 'عيلات شريك') })
export const ROLE_TEXT = (): Record<string, string> => ({ MANAGER: L('Manager', 'مسؤول'), INSTRUCTOR: L('Instructor', 'مدرب'), STAFF: L('Staff', 'موظف'), VOLUNTEER: L('Volunteer', 'متطوع') })
export const PAY_TEXT = (): Record<string, string> => ({ NONE: L('No pay', 'من غير أجر'), FIXED: L('Fixed', 'مبلغ ثابت'), HOURLY: L('Per hour', 'بالساعة'), DAILY: L('Per day', 'باليوم'), PERCENT: L('% of income', '% من الدخل') })

export const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
export const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج')}`

// ─── batch 5 ───
export const HOST_TEXT = (): Record<string, string> => ({ FAMILY: L('A family', 'عيلة'), COMPANY: L('A company', 'شركة'), SCHOOL: L('A school', 'مدرسة'), HOTEL: L('A hotel', 'فندق'), OTHER: L('Other', 'أخرى') })
export const INCIDENT_TEXT = (): Record<string, string> => ({ INJURY: L('An injury', 'إصابة'), LOST: L('A child or a thing lost', 'طفل أو حاجة ضاعت'), BEHAVIOUR: L('Behaviour', 'سلوك'), OTHER: L('Other', 'حاجة تانية') })
export const SHIP_TEXT = (): Record<string, string> => ({ TO_SEND: L('To send', 'لسه هتتبعت'), SENT: L('On the way', 'في الطريق'), ARRIVED: L('Arrived', 'وصلت') })
/** «by day», «3 days» beside a price */
export const unitText = (p: { unit?: string; packDays?: number | null }) => (p.unit === 'DAY' ? L('a day', 'اليوم') : p.unit === 'PACK' ? L(`${p.packDays} days`, `${p.packDays} أيام`) : '')

// ─── templates (batch 2) ───
export const GOAL_TEXT = (): Record<string, string> => ({ NEW_STUDENTS: L('New students', 'طلاب جدد'), INCOME: L('Income', 'دخل'), NAME: L('Our name', 'اسمنا'), OUR_STUDENTS: L('Serve our students', 'خدمة طلابنا') })
export const SEASON_TEXT = (): Record<string, string> => ({ ANY: L('Any time', 'أي وقت'), RAMADAN: L('Ramadan', 'رمضان'), MIDYEAR: L('Mid-year holiday', 'إجازة نص السنة'), SUMMER: L('Summer', 'الصيف'), BACK_TO_SCHOOL: L('Back to school', 'رجوع المدارس'), WINTER: L('Winter', 'الشتا') })
export const PIECE_TEXT = (): Record<string, string> => ({
  WELCOME: L('Welcome', 'استقبال'), ICEBREAK: L('Ice-breaker', 'كسر جمود'), STATION: L('Station', 'محطة'), CHALLENGE: L('Challenge', 'تحدي'), BREAK: L('Break', 'استراحة'),
  SHOW: L('Show', 'عرض'), AWARD: L('Awards', 'تكريم'), PHOTO: L('Group photo', 'صورة جماعية'), TALK: L('Talk', 'كلام'), ACTIVITY: L('Activity', 'نشاط'),
})
export const PIECE_ICON: Record<string, string> = { WELCOME: '👋', ICEBREAK: '🧊', STATION: '📍', CHALLENGE: '⚡', BREAK: '🧃', SHOW: '🎤', AWARD: '🏅', PHOTO: '📸', TALK: '💬', ACTIVITY: '🛠️' }
export const BAND_TEXT = (): Record<string, string> => ({ ALL: L('All ages', 'كل الأعمار'), '4-6': L('4–6 years', '4–6 سنين'), '7-10': L('7–10 years', '7–10 سنين'), '11+': L('11+ years', '11 سنة وأكبر') })
export const WHO_TEXT = (): Record<string, string> => ({ MANAGER: L('Manager', 'المسؤول'), INSTRUCTOR: L('Instructor', 'المدرّب'), ASSISTANT: L('Assistant', 'المساعد'), ANY: L('Anyone', 'أي حد') })
export const PLANB_TEXT = (): Record<string, string> => ({ INTERNET: L('Internet down', 'النت وقع'), RAIN: L('Rain / weather', 'مطر / جو'), FEW: L('Few children', 'العدد قليل'), TRAINER_ABSENT: L('Instructor absent', 'المدرّب غاب'), POWER: L('Power cut', 'الكهربا قطعت'), OTHER: L('Other', 'حاجة تانية') })
export const PREP_ROLE_TEXT = (): Record<string, string> => ({ MANAGER: L('The manager', 'المسؤول'), MARKETING: L('Marketing', 'التسويق'), SECRETARY: L('Front desk', 'السكرتارية'), INSTRUCTOR: L('Instructor', 'المدرّب') })
export const MISSING_TEXT = (): Record<string, string> => ({
  summary: L('the description', 'الوصف'), pieces: L('3 pieces at least', '3 فقرات على الأقل'), ages: L('the ages', 'السن'), price: L('the price or the costs', 'السعر أو التكاليف'),
  safety: L('the safety list', 'قائمة الأمان'), planB: L('plan B', 'الخطة البديلة'), prep: L('preparation tasks', 'مهام التجهيز'), kit: L('the tool bag', 'شنطة الأدوات'),
})
export const TEMPLATE_STATUS_TEXT = (): Record<string, string> => ({ DRAFT: L('Draft', 'مسودة'), APPROVED: L('Approved', 'معتمد'), ARCHIVED: L('Archived', 'مؤرشف') })
