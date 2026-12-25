/** What instructors and office staff are measured by: one list for the rankings (S300) and the goals (S2684). Pure. */
import type { Metric } from './rules'

export const TEACHER_METRICS: Metric[] = [
  { key: 'attendance', dir: 'HIGH', en: 'Attendance of his groups', ar: 'حضور جروباته', unit: '%' },
  { key: 'continuing', dir: 'HIGH', en: 'Students continuing', ar: 'استمرار طلابه', unit: '%' },
  { key: 'parents', dir: 'HIGH', en: 'Parents rating', ar: 'تقييم الأهالي', unit: '/5' },
  { key: 'events', dir: 'HIGH', en: 'Events rating', ar: 'تقييم الفعاليات', unit: '/5' },
  { key: 'faces', dir: 'HIGH', en: 'Session faces', ar: 'وشوش الحصة', unit: '' },
  { key: 'gradeHours', dir: 'LOW', en: 'Hours to grade', ar: 'ساعات التصحيح', unit: 'h' },
  { key: 'reportNotes', dir: 'HIGH', en: 'Reports with a personal note', ar: 'تقارير فيها ملاحظة شخصية', unit: '%' },
  { key: 'studentLevel', dir: 'HIGH', en: 'Level of his students', ar: 'مستوى طلابه', unit: '' },
  { key: 'plan', dir: 'HIGH', en: 'Sessions that followed the plan', ar: 'مشي على خطة الحصة', unit: '%' },
]
export const STAFF_METRICS: Metric[] = [
  { key: 'firstOnTime', dir: 'HIGH', en: 'First call on time', ar: 'أول اتصال في معاده', unit: '%' },
  { key: 'firstHours', dir: 'LOW', en: 'Hours to the first call', ar: 'ساعات لأول اتصال', unit: 'h' },
  { key: 'bookings', dir: 'HIGH', en: 'Bookings made', ar: 'حجوزات سجّلها', unit: '' },
  { key: 'collected', dir: 'HIGH', en: 'Money collected', ar: 'التحصيل', unit: '' },
  { key: 'tasksOnTime', dir: 'HIGH', en: 'Tasks on time', ar: 'المهام في معادها', unit: '%' },
]
