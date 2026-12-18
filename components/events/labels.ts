/** Events — the words shown for the codes (one place for every events screen). */
import { L } from '@/lib/i18n/client'

export const KIND_TEXT = (): Record<string, string> => ({
  WORKSHOP: L('Workshop', 'ورشة'), CAMP: L('Camp', 'معسكر'), COMPETITION: L('Competition', 'مسابقة'), OPEN_DAY: L('Open day', 'يوم مفتوح'),
  TRIP: L('Trip', 'رحلة'), TALK: L('Parents talk', 'لقاء أولياء أمور'), ONLINE: L('Online', 'أونلاين'), OTHER: L('Other', 'أخرى'),
})
export const KIND_ICON: Record<string, string> = { WORKSHOP: '🛠️', CAMP: '🏕️', COMPETITION: '🏆', OPEN_DAY: '🎪', TRIP: '🚌', TALK: '👨‍👩‍👧', ONLINE: '💻', OTHER: '✨' }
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
