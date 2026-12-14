/** Job names of the instructor / staff form as stored (English) → the screen language. A custom one shows as it was typed. */
import { L } from '@/lib/i18n/client'

const DESIGNATION_AR: Record<string, string> = {
  Teacher: 'مدرب', Instructor: 'مدرب', 'Senior Teacher': 'مدرب أول', 'Class Incharge + Teacher': 'مدرب ومسؤول جروب', 'Class Incharge Only': 'مسؤول جروب بس',
  'Subject Coordinator': 'منسق كورس', 'Head of Department': 'رئيس قسم', Coordinator: 'منسق', 'Academic Head': 'المسؤول التعليمي', 'Campus Head': 'مسؤول فرع',
  Administrator: 'إداري', Principal: 'مدير', 'Vice Principal': 'نائب المدير', 'Principal + Vice Principal': 'مدير ونائب مدير', 'Chief Advisor': 'مستشار',
  Librarian: 'أمين مكتبة', 'Lab Assistant': 'مساعد معمل', Accountant: 'محاسب', Clerk: 'موظف إداري', Receptionist: 'استقبال', 'Security Guard': 'أمن',
  Sweeper: 'عامل نظافة', Driver: 'سواق', Other: 'أخرى',
}
export const designationLabel = (d: string): string => L(d, DESIGNATION_AR[d] ?? d)
