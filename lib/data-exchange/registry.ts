/**
 * Phase 6 import / export (2026-10-17): EVERY importable / exportable table, one entry each, with its columns in
 * English + Arabic. Shared by the Excel template, the upload check, the Excel / PDF export and the Import & Export
 * centre. Pure (no Prisma): the server side of each dataset is in lib/data-exchange/datasets.ts.
 *
 * Permissions (4 levels, Permissions page): exporting needs `data_export:read` AND the dataset's own permission;
 * importing needs `data_import:create` AND the dataset's create permission. Rows always stay inside the person's places.
 * RULE (owner 2026-10-17, one system): a new table people work with gets an entry here.
 */

import { childListExport } from '@/lib/sensitive/rules'
import type { AcademicResource as Resource, Action } from '@/lib/rbac'

export type FieldType = 'text' | 'number' | 'date' | 'phone' | 'email' | 'enum' | 'bool' | 'ref'
export type RefKind = 'campus' | 'group' | 'level' | 'instructor'

export interface FieldDef {
  key: string
  en: string
  ar: string
  type: FieldType
  required?: boolean
  /** enum: allowed values (value, English, Arabic) — the cell may hold any of the three */
  options?: { value: string; en: string; ar: string }[]
  /** ref: matched by name inside the person's places */
  ref?: RefKind
  example?: string
  hintEn?: string
  hintAr?: string
  /** shown only in exports (e.g. registration number) */
  exportOnly?: boolean
  /** only in the import template */
  importOnly?: boolean
}

export type DatasetKey =
  | 'students' | 'guardians' | 'groups' | 'instructors' | 'courseStructure'
  | 'invoices' | 'payments' | 'attendance' | 'waitingList' | 'expenses' | 'movements' | 'partners' | 'partnerStatements' | 'schoolsBoard' | 'incidents' | 'events' | 'eventBookings'
  | 'inventoryItems' | 'inventoryUnits' | 'inventoryMoves'

export interface DatasetDef {
  key: DatasetKey
  en: string
  ar: string
  descEn: string
  descAr: string
  canImport: boolean
  /** the dataset's own permission for export / import (besides data_export / data_import) */
  exportPerm: [Resource, Action]
  importPerm?: [Resource, Action]
  /** the screen where its buttons also appear */
  page: string
  importNoteEn?: string
  importNoteAr?: string
  /** KITS 24/12: a table of a switchable module is hidden (and refused) while the module is off */
  module?: 'inventory'
  /** export filters this dataset understands */
  filters?: ('campus' | 'from' | 'to' | 'group' | 'status')[]
  fields: FieldDef[]
}

const DIRECTION = [{ value: 'IN', en: 'In', ar: 'داخل' }, { value: 'OUT', en: 'Out', ar: 'خارج' }]
const GENDER = [{ value: 'MALE', en: 'Male', ar: 'ذكر' }, { value: 'FEMALE', en: 'Female', ar: 'أنثى' }]
const YESNO = [{ value: 'true', en: 'Yes', ar: 'نعم' }, { value: 'false', en: 'No', ar: 'لا' }]

export const DATASETS: DatasetDef[] = [
  {
    key: 'students', en: 'Students', ar: 'الطلاب',
    descEn: 'Students with their parent and group. Import adds new students the same way as the admission form.',
    descAr: 'الطلاب مع ولي الأمر والجروب. الاستيراد بيضيف طلاب جداد بنفس طريقة فورم التسجيل.',
    canImport: true, exportPerm: ['students', 'read'], importPerm: ['students', 'create'], page: '/dashboard/students',
    importNoteEn: 'Registration numbers are made by the system (TN/YYYY/NNNN). A parent is found by phone or created. A group is joined like "Add to group" (the invoice of the month is made); a full group puts the student on its waiting list.',
    importNoteAr: 'رقم التسجيل بيتعمل لوحده (TN/YYYY/NNNN). ولي الأمر بيتلاقى برقم تليفونه أو بيتعمل. الانضمام للجروب بيتعمل زي «إضافة للجروب» (وفاتورة الشهر بتتعمل)، والجروب المليان بيحط الطالب في قايمة الانتظار.',
    filters: ['campus', 'group', 'status'],
    fields: [
      { key: 'registrationNumber', en: 'Registration no.', ar: 'رقم التسجيل', type: 'text', exportOnly: true },
      { key: 'firstName', en: 'First name', ar: 'الاسم الأول', type: 'text', required: true, example: 'Omar' },
      { key: 'lastName', en: 'Last name', ar: 'اسم العائلة', type: 'text', required: true, example: 'Hassan' },
      { key: 'fullNameAr', en: 'Full Arabic name', ar: 'الاسم الرباعي بالعربي', type: 'text', required: true, example: 'عمر أحمد محمد حسن' },
      { key: 'fatherName', en: 'Father name', ar: 'اسم الأب', type: 'text', required: true, example: 'Ahmed' },
      { key: 'gender', en: 'Gender', ar: 'النوع', type: 'enum', required: true, options: GENDER, example: 'ذكر' },
      { key: 'dateOfBirth', en: 'Date of birth', ar: 'تاريخ الميلاد', type: 'date', required: true, example: '2015-03-21', hintEn: 'YYYY-MM-DD or DD/MM/YYYY', hintAr: 'سنة-شهر-يوم أو يوم/شهر/سنة' },
      { key: 'phoneNumber', en: 'Student / home phone', ar: 'تليفون الطالب / البيت', type: 'phone', required: true, example: '01001234567' },
      { key: 'emergencyContact', en: 'Emergency phone', ar: 'تليفون الطوارئ', type: 'phone', required: true, example: '01001234567' },
      { key: 'address', en: 'Address', ar: 'العنوان', type: 'text', required: true, example: 'El Kawther, Hurghada' },
      { key: 'city', en: 'City', ar: 'المدينة', type: 'text', required: true, example: 'Hurghada' },
      { key: 'campus', en: 'Branch / place', ar: 'الفرع / المكان', type: 'ref', ref: 'campus', required: true },
      { key: 'group', en: 'Group (optional)', ar: 'الجروب (اختياري)', type: 'ref', ref: 'group' },
      { key: 'guardianFirstName', en: 'Parent first name', ar: 'اسم ولي الأمر', type: 'text', example: 'Ahmed' },
      { key: 'guardianLastName', en: 'Parent last name', ar: 'عائلة ولي الأمر', type: 'text', example: 'Hassan' },
      { key: 'guardianPhone', en: 'Parent phone', ar: 'تليفون ولي الأمر', type: 'phone', example: '01112345678', hintEn: 'The parent logs in with this phone', hintAr: 'ولي الأمر بيدخل البوابة بالرقم ده' },
      { key: 'guardianRelationship', en: 'Relationship', ar: 'صلة القرابة', type: 'text', example: 'Father' },
      { key: 'email', en: 'Email', ar: 'الإيميل', type: 'email' },
      { key: 'schoolName', en: 'School', ar: 'المدرسة', type: 'text' },
      { key: 'regularSchoolGrade', en: 'School grade', ar: 'السنة الدراسية', type: 'text' },
      { key: 'medicalNotes', en: 'Medical notes', ar: 'ملاحظات طبية', type: 'text' },
      { key: 'status', en: 'Status', ar: 'الحالة', type: 'text', exportOnly: true },
      { key: 'joinedAt', en: 'Joined', ar: 'تاريخ التسجيل', type: 'date', exportOnly: true },
    ],
  },
  {
    key: 'guardians', en: 'Parents', ar: 'أولياء الأمور',
    descEn: 'Parents with their phone and children.', descAr: 'أولياء الأمور بتليفوناتهم وأولادهم.',
    canImport: false, exportPerm: ['students', 'read'], page: '/dashboard/students', filters: ['campus'],
    fields: [
      { key: 'name', en: 'Name', ar: 'الاسم', type: 'text' },
      { key: 'phone', en: 'Phone', ar: 'التليفون', type: 'phone' },
      { key: 'email', en: 'Email', ar: 'الإيميل', type: 'email' },
      { key: 'children', en: 'Children', ar: 'الأولاد', type: 'text' },
      { key: 'campus', en: 'Branch', ar: 'الفرع', type: 'text' },
      { key: 'active', en: 'Active', ar: 'نشط', type: 'bool', options: YESNO },
    ],
  },
  {
    key: 'groups', en: 'Groups', ar: 'الجروبات',
    descEn: 'Groups with level, schedule, instructor and size. Import makes new groups like the Groups page.',
    descAr: 'الجروبات بالمستوى والمواعيد والمدرب والعدد. الاستيراد بيعمل جروبات جديدة زي صفحة الجروبات.',
    canImport: true, exportPerm: ['class_sections', 'read'], importPerm: ['class_sections', 'create'], page: '/dashboard/groups',
    importNoteEn: 'Schedule like "Sun 16:00, Wed 16:00" (Arabic day names work too). The instructor is set from the group page.',
    importNoteAr: 'المواعيد بالشكل ده "الأحد 16:00، الأربعاء 16:00" (الأيام بالإنجليزي كمان بتشتغل). المدرب بيتحدد من صفحة الجروب.',
    filters: ['campus', 'status'],
    fields: [
      { key: 'name', en: 'Group name', ar: 'اسم الجروب', type: 'text', required: true, example: 'Robotics Kids A' },
      { key: 'section', en: 'Section', ar: 'السكشن', type: 'text', example: 'A', hintEn: 'Empty = A', hintAr: 'فاضي = A' },
      { key: 'campus', en: 'Branch / place', ar: 'الفرع / المكان', type: 'ref', ref: 'campus', required: true },
      { key: 'level', en: 'Course — level', ar: 'الكورس — المستوى', type: 'ref', ref: 'level', required: true },
      { key: 'schedule', en: 'Schedule', ar: 'المواعيد', type: 'text', example: 'الأحد 16:00، الأربعاء 16:00' },
      { key: 'maxStudents', en: 'Max students', ar: 'أقصى عدد', type: 'number', example: '12' },
      { key: 'instructor', en: 'Instructor', ar: 'المدرب', type: 'text', exportOnly: true },
      { key: 'students', en: 'Students', ar: 'عدد الطلاب', type: 'number', exportOnly: true },
      { key: 'status', en: 'Status', ar: 'الحالة', type: 'text', exportOnly: true },
      { key: 'startDate', en: 'Start date', ar: 'تاريخ البداية', type: 'date', exportOnly: true },
    ],
  },
  {
    key: 'instructors', en: 'Instructors', ar: 'المدربين',
    descEn: 'Instructors and staff profiles. Import adds instructors like the "Add instructor" form.',
    descAr: 'المدربين والموظفين. الاستيراد بيضيف مدربين زي فورم «إضافة مدرب».',
    canImport: true, exportPerm: ['teachers', 'read'], importPerm: ['teachers', 'create'], page: '/dashboard/teachers',
    importNoteEn: 'Each instructor gets a login with the email and a random password; give the real one with "Reset password" (Accounts & passwords).',
    importNoteAr: 'كل مدرب بياخد حساب دخول بالإيميل بكلمة سر عشوائية؛ ادّيله كلمة السر الحقيقية من «إعادة كلمة السر» (الحسابات وكلمات السر).',
    filters: ['campus'],
    fields: [
      { key: 'firstName', en: 'First name', ar: 'الاسم الأول', type: 'text', required: true, example: 'Mona' },
      { key: 'lastName', en: 'Last name', ar: 'اسم العائلة', type: 'text', required: true, example: 'Adel' },
      { key: 'nationalId', en: 'National ID', ar: 'الرقم القومي', type: 'text', required: true, example: '29001011234567' },
      { key: 'gender', en: 'Gender', ar: 'النوع', type: 'enum', required: true, options: GENDER },
      { key: 'dateOfBirth', en: 'Date of birth', ar: 'تاريخ الميلاد', type: 'date', required: true, example: '1995-06-01' },
      { key: 'phoneNumber', en: 'Phone', ar: 'التليفون', type: 'phone', required: true, example: '01001234567' },
      { key: 'email', en: 'Email (login)', ar: 'الإيميل (للدخول)', type: 'email', required: true, example: 'mona@technova.com' },
      { key: 'address', en: 'Address', ar: 'العنوان', type: 'text', required: true, example: 'Hurghada' },
      { key: 'city', en: 'City', ar: 'المدينة', type: 'text', required: true, example: 'Hurghada' },
      { key: 'emergencyContact', en: 'Emergency phone', ar: 'تليفون الطوارئ', type: 'phone', required: true, example: '01001234567' },
      { key: 'designation', en: 'Job title', ar: 'الوظيفة', type: 'text', required: true, example: 'Instructor' },
      { key: 'joiningDate', en: 'Joining date', ar: 'تاريخ التعيين', type: 'date', required: true, example: '2026-09-01' },
      { key: 'campus', en: 'Branch / place', ar: 'الفرع / المكان', type: 'ref', ref: 'campus', required: true },
      { key: 'qualification', en: 'Qualification', ar: 'المؤهل', type: 'text' },
      { key: 'specialization', en: 'Specialization', ar: 'التخصص', type: 'text' },
      { key: 'groups', en: 'Groups', ar: 'الجروبات', type: 'text', exportOnly: true },
      { key: 'active', en: 'Active', ar: 'نشط', type: 'bool', options: YESNO, exportOnly: true },
    ],
  },
  {
    key: 'courseStructure', en: 'Tracks, courses & levels', ar: 'التراكات والكورسات والمستويات',
    descEn: 'One row per level. Import creates the missing tracks, courses and levels (existing ones are kept).',
    descAr: 'سطر لكل مستوى. الاستيراد بيعمل التراكات والكورسات والمستويات الناقصة (الموجود بيفضل زي ما هو).',
    canImport: true, exportPerm: ['subject_offerings', 'read'], importPerm: ['subject_offerings', 'create'], page: '/dashboard/courses',
    fields: [
      { key: 'track', en: 'Track', ar: 'التراك', type: 'text', required: true, example: 'Robotics' },
      { key: 'course', en: 'Course', ar: 'الكورس', type: 'text', required: true, example: 'NovaBuilders' },
      { key: 'courseCode', en: 'Course code', ar: 'كود الكورس', type: 'text', example: 'NOVA-BLD', hintEn: 'Empty = made from the name', hintAr: 'فاضي = بيتعمل من الاسم' },
      { key: 'level', en: 'Level', ar: 'المستوى', type: 'text', required: true, example: 'Level 1' },
      { key: 'order', en: 'Level order', ar: 'ترتيب المستوى', type: 'number', required: true, example: '1' },
      { key: 'sessions', en: 'Sessions', ar: 'عدد الحصص', type: 'number', required: true, example: '8' },
      { key: 'months', en: 'Months', ar: 'عدد الشهور', type: 'number', required: true, example: '1' },
      { key: 'pricing', en: 'Pricing', ar: 'نظام الدفع', type: 'enum', required: true, options: [{ value: 'MONTHLY', en: 'Monthly', ar: 'شهري' }, { value: 'FULL_LEVEL', en: 'Full level', ar: 'المستوى كامل' }], example: 'شهري' },
      { key: 'price', en: 'Price (EGP)', ar: 'السعر (ج.م)', type: 'number', required: true, example: '850' },
    ],
  },
  {
    key: 'invoices', en: 'Invoices', ar: 'الفواتير', descEn: 'Invoices with paid, remaining and status.', descAr: 'الفواتير بالمدفوع والباقي والحالة.',
    canImport: false, exportPerm: ['fees', 'update'], page: '/dashboard/fees', /* owner 23/11: money exports = accountant / manager / admin (fees:update), not the secretary */ filters: ['campus', 'from', 'to', 'status'],
    fields: [
      { key: 'number', en: 'Invoice no.', ar: 'رقم الفاتورة', type: 'text' },
      { key: 'student', en: 'Student', ar: 'الطالب', type: 'text' },
      { key: 'registrationNumber', en: 'Registration no.', ar: 'رقم التسجيل', type: 'text' },
      { key: 'group', en: 'Group', ar: 'الجروب', type: 'text' },
      { key: 'month', en: 'For', ar: 'عن', type: 'text' },
      { key: 'total', en: 'Total', ar: 'الإجمالي', type: 'number' },
      { key: 'discount', en: 'Discount', ar: 'الخصم', type: 'number' },
      { key: 'paid', en: 'Paid', ar: 'المدفوع', type: 'number' },
      { key: 'refunded', en: 'Refunded', ar: 'المسترد', type: 'number' },
      { key: 'remaining', en: 'Remaining', ar: 'الباقي', type: 'number' },
      { key: 'status', en: 'Status', ar: 'الحالة', type: 'text' },
      { key: 'dueDate', en: 'Due date', ar: 'ميعاد الدفع', type: 'date' },
      { key: 'createdAt', en: 'Issued', ar: 'تاريخ الإصدار', type: 'date' },
    ],
  },
  {
    key: 'payments', en: 'Payments', ar: 'المدفوعات', descEn: 'Every payment with its receipt number and source.', descAr: 'كل دفعة برقم الإيصال ومصدرها.',
    canImport: false, exportPerm: ['fees', 'update'], page: '/dashboard/accountant/fees', /* owner 23/11: not the secretary */ filters: ['campus', 'from', 'to'],
    fields: [
      { key: 'receipt', en: 'Receipt no.', ar: 'رقم الإيصال', type: 'text' },
      { key: 'date', en: 'Date', ar: 'التاريخ', type: 'date' },
      { key: 'student', en: 'Student', ar: 'الطالب', type: 'text' },
      { key: 'registrationNumber', en: 'Registration no.', ar: 'رقم التسجيل', type: 'text' },
      { key: 'invoice', en: 'Invoice no.', ar: 'رقم الفاتورة', type: 'text' },
      { key: 'amount', en: 'Amount', ar: 'المبلغ', type: 'number' },
      { key: 'method', en: 'Method', ar: 'طريقة الدفع', type: 'text' },
      { key: 'source', en: 'Source', ar: 'المصدر', type: 'text' },
      { key: 'receivedBy', en: 'Received by', ar: 'استلمها', type: 'text' },
    ],
  },
  {
    key: 'attendance', en: 'Attendance', ar: 'الحضور', descEn: 'Attendance per student and session date.', descAr: 'الحضور لكل طالب وتاريخ حصة.',
    canImport: false, exportPerm: ['attendance', 'read'], page: '/dashboard/attendance/sections', filters: ['campus', 'from', 'to', 'group'],
    fields: [
      { key: 'date', en: 'Date', ar: 'التاريخ', type: 'date' },
      { key: 'group', en: 'Group', ar: 'الجروب', type: 'text' },
      { key: 'student', en: 'Student', ar: 'الطالب', type: 'text' },
      { key: 'registrationNumber', en: 'Registration no.', ar: 'رقم التسجيل', type: 'text' },
      { key: 'status', en: 'Status', ar: 'الحالة', type: 'text' },
      { key: 'note', en: 'Note', ar: 'ملاحظة', type: 'text' },
    ],
  },
  {
    key: 'waitingList', en: 'Waiting list', ar: 'قايمة الانتظار', descEn: 'Who waits for which level or group.', descAr: 'مين مستني أنهي مستوى أو جروب.',
    canImport: false, exportPerm: ['waiting_list', 'read'], page: '/dashboard/waiting-list', filters: ['campus'],
    fields: [
      { key: 'student', en: 'Student', ar: 'الطالب', type: 'text' },
      { key: 'phone', en: 'Parent phone', ar: 'تليفون ولي الأمر', type: 'phone' },
      { key: 'level', en: 'Level', ar: 'المستوى', type: 'text' },
      { key: 'group', en: 'Group', ar: 'الجروب', type: 'text' },
      { key: 'campus', en: 'Branch', ar: 'الفرع', type: 'text' },
      { key: 'since', en: 'Waiting since', ar: 'مستني من', type: 'date' },
    ],
  },
  {
    key: 'expenses', en: 'Running costs', ar: 'مصاريف التشغيل', descEn: 'Expenses by category and date.', descAr: 'المصاريف حسب البند والتاريخ.',
    canImport: false, exportPerm: ['expenses', 'read'], page: '/dashboard/accountant/expenses', filters: ['campus', 'from', 'to'],
    fields: [
      { key: 'date', en: 'Date', ar: 'التاريخ', type: 'date' },
      { key: 'category', en: 'Category', ar: 'البند', type: 'text' },
      { key: 'description', en: 'Description', ar: 'الوصف', type: 'text' },
      { key: 'amount', en: 'Amount', ar: 'المبلغ', type: 'number' },
      { key: 'campus', en: 'Branch', ar: 'الفرع', type: 'text' },
      { key: 'method', en: 'Paid by', ar: 'اتدفع بـ', type: 'text' },
    ],
  },
]

/** Stored codes shown in exports (status, payment source, attendance) → the reader's language. */
const CODES: Record<string, [string, string]> = {
  ACTIVE: ['Active', 'نشط'], WITHDRAWN: ['Withdrawn', 'منسحب'], GRADUATED: ['Graduated', 'متخرج'], SUSPENDED: ['Suspended', 'موقوف'],
  ON_LEAVE: ['On leave', 'في إجازة'], COMPLETED: ['Completed', 'خلص'], ISSUED: ['Issued', 'صادرة'], PAID: ['Paid', 'مدفوعة'],
  PARTIALLY_PAID: ['Partly paid', 'مدفوعة جزئيًا'], OVERDUE: ['Overdue', 'متأخرة'], CANCELLED: ['Cancelled', 'ملغية'],
  PRESENT: ['Present', 'حاضر'], ABSENT: ['Absent', 'غايب'], LATE: ['Late', 'متأخر'], EXCUSED: ['Excused', 'بعذر'],
  DRAFT: ['Draft', 'مسودة'], PUBLISHED: ['Published', 'منشورة'], DONE: ['Closed', 'اتقفلت'], CONFIRMED: ['Confirmed', 'مؤكد'], WAITING: ['Waiting list', 'قائمة الانتظار'],
  STAFF: ['Staff', 'موظف'], PROOF: ['Receipt', 'إيصال'], ONLINE: ['Online', 'أونلاين'], WALLET: ['Wallet', 'المحفظة'],
}
export const codeLabel = (v: unknown, ar: boolean) => (typeof v === 'string' && CODES[v] ? CODES[v][ar ? 1 : 0] : v)

export const MOVEMENTS_DATASET: DatasetDef = {
  key: 'movements', en: 'Account movements', ar: 'حركات الحسابات', descEn: 'Money in and out of every account (cash boxes, bank, wallets).', descAr: 'الفلوس اللي دخلت وخرجت من كل حساب (الخزن، البنك، المحافظ).',
  canImport: false, exportPerm: ['treasury', 'read'], page: '/dashboard/treasury', filters: ['campus', 'from', 'to'],
  fields: [
    { key: 'date', en: 'Date', ar: 'التاريخ', type: 'date' },
    { key: 'account', en: 'Account', ar: 'الحساب', type: 'text' },
    { key: 'direction', en: 'In / out', ar: 'داخل / خارج', type: 'enum', options: DIRECTION },
    { key: 'amount', en: 'Amount', ar: 'المبلغ', type: 'number' },
    { key: 'kind', en: 'What', ar: 'إيه', type: 'text' },
    { key: 'method', en: 'Method', ar: 'الطريقة', type: 'text' },
    { key: 'note', en: 'Note', ar: 'ملاحظة', type: 'text' },
  ],
}
DATASETS.push(MOVEMENTS_DATASET)

export const datasetByKey = (key: string) => DATASETS.find((d) => d.key === key) ?? null
export const importFields = (d: DatasetDef) => d.fields.filter((f) => !f.exportOnly)
export const exportFields = (d: DatasetDef) => d.fields.filter((f) => !f.importOnly)

/** What this person may do with a dataset (the permission check is passed in so overrides apply). */
export function exchangeRights(d: DatasetDef, can: (r: Resource, a: Action) => boolean, role?: string) {
  // S2667 (owner 25/12): the parents list only for management + front desk; an instructor takes no children list out
  const scope = childListExport(role), closed = role !== undefined && ((d.key === 'guardians' && scope !== 'FULL') || (d.key === 'students' && scope === 'NONE'))
  return {
    export: !closed && can('data_export', 'read') && can(d.exportPerm[0], d.exportPerm[1]),
    import: d.canImport && !!d.importPerm && can('data_import', 'create') && can(d.importPerm[0], d.importPerm[1]),
  }
}

/** S1121 (owner 18/12): partners in the one import / export centre too (export; partners are added from their own page). */
export const PARTNERS_DATASET: DatasetDef = {
  key: 'partners', en: 'Partners', ar: 'الشركاء', descEn: 'Schools, nurseries and other partners: contact, places, groups, contract.', descAr: 'المدارس والحضانات وباقي الشركاء: المسؤول، الأماكن، الجروبات، العقد.',
  canImport: false, exportPerm: ['partners', 'read'], page: '/dashboard/partners', filters: [],
  fields: [
    { key: 'name', en: 'Partner', ar: 'الشريك', type: 'text' },
    { key: 'kind', en: 'Type', ar: 'النوع', type: 'text' },
    { key: 'contact', en: 'Contact', ar: 'المسؤول', type: 'text' },
    { key: 'phone', en: 'Phone', ar: 'الموبايل', type: 'phone' },
    { key: 'places', en: 'Places', ar: 'الأماكن', type: 'number' },
    { key: 'groups', en: 'Active groups', ar: 'جروبات شغّالة', type: 'number' },
    { key: 'contract', en: 'Contract', ar: 'العقد', type: 'text' },
    { key: 'ends', en: 'Contract ends', ar: 'العقد بيخلص', type: 'date' },
    { key: 'status', en: 'Status', ar: 'الحالة', type: 'text' },
  ],
}
export const PARTNER_STATEMENTS_DATASET: DatasetDef = {
  key: 'partnerStatements', en: 'Partner statements', ar: 'كشوف حساب الشركاء', descEn: 'Every statement: period, status, total and what is left (+ the partner owes TechNova).', descAr: 'كل كشف: الفترة، الحالة، الإجمالي والباقي (+ يعني الشريك عليه لـ TechNova).',
  canImport: false, exportPerm: ['partner_finance', 'export'], page: '/dashboard/partners', filters: ['from', 'to'],
  fields: [
    { key: 'number', en: 'Number', ar: 'الرقم', type: 'text' },
    { key: 'partner', en: 'Partner', ar: 'الشريك', type: 'text' },
    { key: 'from', en: 'From', ar: 'من', type: 'date' },
    { key: 'to', en: 'To', ar: 'لحد', type: 'date' },
    { key: 'status', en: 'Status', ar: 'الحالة', type: 'text' },
    { key: 'total', en: 'Total', ar: 'الإجمالي', type: 'number' },
    { key: 'left', en: 'Left', ar: 'الباقي', type: 'number' },
  ],
}
/** Events batch 4: events (import = drafts, like «New event») and their bookings. */
export const EVENTS_DATASET: DatasetDef = {
  key: 'events', en: 'Events', ar: 'الفعاليات', descEn: 'Events with day, place, ages, seats and what came of them. Import makes drafts of one day.', descAr: 'الفعاليات باليوم والمكان والسن والأماكن واللي حصل فيها. الاستيراد بيعمل مسودات ليوم واحد.',
  canImport: true, exportPerm: ['events', 'export'], importPerm: ['events', 'create'], page: '/dashboard/events', filters: ['campus', 'from', 'to'],
  importNoteEn: 'Nothing is published: open each event, look at it and press «Publish».', importNoteAr: 'مفيش حاجة بتتنشر: افتح كل فعالية، راجعها، ودوس «انشر».',
  fields: [
    { key: 'titleAr', en: 'Name (Arabic)', ar: 'الاسم (عربي)', type: 'text', required: true, example: 'ورشة الحساسات' },
    { key: 'titleEn', en: 'Name (English)', ar: 'الاسم (إنجليزي)', type: 'text', required: true, example: 'Sensors workshop' },
    { key: 'kind', en: 'Kind', ar: 'النوع', type: 'enum', required: true, options: [
      { value: 'WORKSHOP', en: 'Workshop', ar: 'ورشة' }, { value: 'CAMP', en: 'Camp', ar: 'معسكر' }, { value: 'COMPETITION', en: 'Competition', ar: 'مسابقة' }, { value: 'OPEN_DAY', en: 'Open day', ar: 'يوم مفتوح' },
      { value: 'TRIP', en: 'Trip', ar: 'رحلة' }, { value: 'TALK', en: 'Parents talk', ar: 'لقاء أولياء أمور' }, { value: 'ONLINE', en: 'Online', ar: 'أونلاين' }] },
    { key: 'date', en: 'Day', ar: 'اليوم', type: 'date', required: true, example: '25/01/2027' },
    { key: 'start', en: 'From (17:00)', ar: 'من (17:00)', type: 'text', required: true, example: '17:00' },
    { key: 'end', en: 'To (19:00)', ar: 'لحد (19:00)', type: 'text', required: true, example: '19:00' },
    { key: 'campus', en: 'Branch / place', ar: 'الفرع / المكان', type: 'ref', ref: 'campus', hintEn: 'Empty = write the address', hintAr: 'فاضي = اكتب العنوان' },
    { key: 'address', en: 'Address (outside)', ar: 'العنوان (لو بره)', type: 'text' },
    { key: 'ageFrom', en: 'Age from', ar: 'السن من', type: 'number', example: '7' },
    { key: 'ageTo', en: 'Age to', ar: 'السن لحد', type: 'number', example: '12' },
    { key: 'seats', en: 'Seats', ar: 'الأماكن', type: 'number', example: '20' },
    { key: 'price', en: 'Price of a child (EGP)', ar: 'سعر الطفل (ج.م)', type: 'number', example: '150', hintEn: 'Empty = free', hintAr: 'فاضي = مجانًا' },
    { key: 'status', en: 'Status', ar: 'الحالة', type: 'text', exportOnly: true },
    { key: 'booked', en: 'Children booked', ar: 'أطفال حجزوا', type: 'number', exportOnly: true },
    { key: 'came', en: 'Came', ar: 'حضروا', type: 'number', exportOnly: true },
    { key: 'partners', en: 'Partners', ar: 'الشركا', type: 'text', exportOnly: true },
  ],
}
export const EVENT_BOOKINGS_DATASET: DatasetDef = {
  key: 'eventBookings', en: 'Event bookings', ar: 'حجوزات الفعاليات', descEn: 'One row per child: the event, the family, the ticket, paid and came.', descAr: 'سطر لكل طفل: الفعالية، العيلة، التذكرة، المدفوع، والحضور.',
  canImport: false, exportPerm: ['events', 'export'], page: '/dashboard/events', filters: ['campus', 'from', 'to'],
  fields: [
    { key: 'event', en: 'Event', ar: 'الفعالية', type: 'text' },
    { key: 'date', en: 'Day', ar: 'اليوم', type: 'date' },
    { key: 'child', en: 'Child', ar: 'الطفل', type: 'text' },
    { key: 'contact', en: 'Parent', ar: 'ولي الأمر', type: 'text' },
    { key: 'phone', en: 'Mobile', ar: 'الموبايل', type: 'phone' },
    { key: 'ticket', en: 'Ticket', ar: 'التذكرة', type: 'text' },
    { key: 'status', en: 'Status', ar: 'الحالة', type: 'text' },
    { key: 'price', en: 'Price', ar: 'السعر', type: 'number' },
    { key: 'came', en: 'Came', ar: 'حضر', type: 'bool', options: YESNO },
    { key: 'source', en: 'Came from', ar: 'جه منين', type: 'text' },
  ],
}
/** S1729: the schools board (money columns are empty for everybody but the management) */
export const SCHOOLS_BOARD_DATASET: DatasetDef = {
  key: 'schoolsBoard', en: 'Schools board', ar: 'لوحة المدارس', descEn: 'Each school: its stage, workshops, children who came / booked / paid / stayed, the next step.', descAr: 'كل مدرسة: المرحلة، الورش، ومين حضر وحجز ودفع وكمّل، والخطوة الجاية.',
  canImport: false, exportPerm: ['crm', 'export'], page: '/dashboard/schools/board', filters: [],
  fields: [
    { key: 'name', en: 'School', ar: 'المدرسة', type: 'text' }, { key: 'stage', en: 'Stage', ar: 'المرحلة', type: 'text' }, { key: 'campus', en: 'Branch', ar: 'الفرع', type: 'text' }, { key: 'owner', en: 'In charge', ar: 'المسؤول', type: 'text' },
    { key: 'workshops', en: 'Workshops', ar: 'الورش', type: 'number' }, { key: 'last', en: 'Last workshop', ar: 'آخر ورشة', type: 'date' }, { key: 'came', en: 'Came', ar: 'حضروا', type: 'number' }, { key: 'usedCode', en: 'Used the code', ar: 'بالكود', type: 'number' },
    { key: 'booked', en: 'Booked', ar: 'حجزوا', type: 'number' }, { key: 'paid', en: 'Paid', ar: 'دفعوا', type: 'number' }, { key: 'stayed', en: 'Stayed (3 months)', ar: 'كمّلوا (3 شهور)', type: 'number' }, { key: 'next', en: 'Next step', ar: 'الخطوة الجاية', type: 'text' },
    { key: 'income', en: 'Money in', ar: 'الفلوس اللي جت', type: 'number' }, { key: 'cost', en: 'Workshops cost', ar: 'تكلفة الورش', type: 'number' }, { key: 'net', en: 'Net', ar: 'الصافي', type: 'number' },
  ],
}
/** S547: the incident log (never the children's names: they are on the page, for whoever may open it) */
export const INCIDENTS_DATASET: DatasetDef = {
  key: 'incidents', en: 'Incident log', ar: 'سجل الحوادث', descEn: 'Every incident: kind, place, group, what happened, what was done, how it closed. No names of children.', descAr: 'كل حادثة: النوع، المكان، الجروب، اللي حصل، اللي اتعمل، وخلصت على إيه. من غير أسماء الأطفال.',
  canImport: false, exportPerm: ['incidents', 'export'], page: '/dashboard/incidents', filters: ['campus', 'from', 'to'],
  fields: [
    { key: 'number', en: 'Number', ar: 'الرقم', type: 'text' }, { key: 'date', en: 'Day', ar: 'اليوم', type: 'date' }, { key: 'kind', en: 'Kind', ar: 'النوع', type: 'text' }, { key: 'severity', en: 'How bad', ar: 'الدرجة', type: 'text' },
    { key: 'place', en: 'Place', ar: 'المكان', type: 'text' }, { key: 'group', en: 'Group', ar: 'الجروب', type: 'text' }, { key: 'children', en: 'Children', ar: 'عدد الأطفال', type: 'number' }, { key: 'text', en: 'What happened', ar: 'اللي حصل', type: 'text' },
    { key: 'action', en: 'Done at once', ar: 'اتعمل إيه ساعتها', type: 'text' }, { key: 'told', en: 'Families told', ar: 'أسر اتبلّغت', type: 'number' }, { key: 'status', en: 'State', ar: 'الحالة', type: 'text' }, { key: 'closed', en: 'How it ended', ar: 'خلصت على إيه', type: 'text' }, { key: 'by', en: 'Reported by', ar: 'اللي بلّغ', type: 'text' },
  ],
}
DATASETS.push(INCIDENTS_DATASET, SCHOOLS_BOARD_DATASET, PARTNERS_DATASET, PARTNER_STATEMENTS_DATASET, EVENTS_DATASET, EVENT_BOOKINGS_DATASET)

// KITS 24/12 (docs/design-kits-inventory.md): register from the biggest thing to the smallest — items, then units with QR
const INV_FORMS = [{ value: 'UNIT', en: 'Numbered unit', ar: 'وحدة برقم' }, { value: 'SET', en: 'Set (kit / bag)', ar: 'طقم (كيت / شنطة)' }, { value: 'QTY', en: 'Counted pieces', ar: 'كمية بالعدد' }, { value: 'CONSUMABLE', en: 'Consumables', ar: 'مستهلكات' }]
const INV_CATS = [{ value: 'KIT', en: 'Kit', ar: 'كيت' }, { value: 'DEVICE', en: 'Device', ar: 'جهاز' }, { value: 'PART', en: 'Part', ar: 'قطعة' }, { value: 'TOOL', en: 'Tool', ar: 'أداة' }, { value: 'CONSUMABLE', en: 'Consumable', ar: 'مستهلكات' }, { value: 'BAG', en: 'Bag', ar: 'شنطة' }, { value: 'OTHER', en: 'Other', ar: 'تاني' }]
export const INVENTORY_ITEMS_DATASET: DatasetDef = {
  key: 'inventoryItems', module: 'inventory', en: 'Stock items (catalogue)', ar: 'أصناف المخزون', descEn: 'Kits, devices, parts and consumables with their form, prices and minimum. Empty price = closed.', descAr: 'الكيتات والأجهزة والقطع والمستهلكات بشكلها وأسعارها والحد الأدنى. السعر الفاضي = مقفول.',
  canImport: true, exportPerm: ['inventory', 'read'], importPerm: ['inventory', 'create'], page: '/dashboard/inventory',
  importNoteEn: 'Components of a set are added on the screen after the import.', importNoteAr: 'مكوّنات الطقم بتتضاف من الشاشة بعد الاستيراد.',
  fields: [
    { key: 'code', en: 'Code (optional)', ar: 'الكود (اختياري)', type: 'text', example: 'ARD-KIT' },
    { key: 'nameAr', en: 'Name (Arabic)', ar: 'الاسم (عربي)', type: 'text', required: true, example: 'كيت أردوينو' },
    { key: 'nameEn', en: 'Name (English)', ar: 'الاسم (إنجليزي)', type: 'text', example: 'Arduino kit' },
    { key: 'form', en: 'Form', ar: 'الشكل', type: 'enum', required: true, options: INV_FORMS },
    { key: 'category', en: 'Category', ar: 'الفئة', type: 'enum', options: INV_CATS },
    { key: 'unitCost', en: 'Cost (EGP)', ar: 'التكلفة (ج.م)', type: 'number', example: '900' },
    { key: 'salePrice', en: 'Sale price (empty = closed)', ar: 'سعر البيع (فاضي = مقفول)', type: 'number' },
    { key: 'rentMonthly', en: 'Rent a month (empty = closed)', ar: 'الإيجار في الشهر (فاضي = مقفول)', type: 'number' },
    { key: 'minStock', en: 'Minimum', ar: 'الحد الأدنى', type: 'number', example: '5' },
    { key: 'maintenanceEveryDays', en: 'Maintenance every (days)', ar: 'صيانة كل (يوم)', type: 'number' },
    { key: 'units', en: 'Units', ar: 'الوحدات', type: 'number', exportOnly: true },
    { key: 'pieces', en: 'Pieces', ar: 'القطع', type: 'number', exportOnly: true },
  ],
}
export const INVENTORY_UNITS_DATASET: DatasetDef = {
  key: 'inventoryUnits', module: 'inventory', en: 'Stock units (kits / devices with QR)', ar: 'وحدات المخزون (كيتات / أجهزة بـ QR)', descEn: 'Every numbered unit: its QR code, serial, place and where it is now. Import makes one unit per row with a new QR code.', descAr: 'كل وحدة برقم: الـ QR والسيريال والمكان وهي فين دلوقتي. الاستيراد بيعمل وحدة لكل سطر بكود QR جديد.',
  canImport: true, exportPerm: ['inventory', 'read'], importPerm: ['inventory', 'create'], page: '/dashboard/inventory', filters: ['campus'],
  fields: [
    { key: 'code', en: 'QR code', ar: 'كود الـ QR', type: 'text', exportOnly: true },
    { key: 'item', en: 'Item (code or Arabic name)', ar: 'الصنف (الكود أو الاسم)', type: 'text', required: true, example: 'كيت أردوينو' },
    { key: 'campus', en: 'Branch / place', ar: 'الفرع / المكان', type: 'ref', ref: 'campus', required: true },
    { key: 'serial', en: 'Serial', ar: 'السيريال', type: 'text' },
    { key: 'label', en: 'Short name', ar: 'اسم قصير', type: 'text', example: 'شنطة 1' },
    { key: 'shelf', en: 'Shelf', ar: 'الرف', type: 'text' },
    { key: 'where', en: 'Where now', ar: 'فين دلوقتي', type: 'text', exportOnly: true },
    { key: 'holder', en: 'With', ar: 'مع مين', type: 'text', exportOnly: true },
    { key: 'condition', en: 'Condition', ar: 'الحالة', type: 'text', exportOnly: true },
    { key: 'missing', en: 'Missing parts', ar: 'القطع الناقصة', type: 'number', exportOnly: true },
    { key: 'cost', en: 'Cost', ar: 'التكلفة', type: 'number', exportOnly: true },
  ],
}
export const INVENTORY_MOVES_DATASET: DatasetDef = {
  key: 'inventoryMoves', module: 'inventory', en: 'Stock history', ar: 'حركات المخزون', descEn: 'Every take, return, move, use, damage and count correction.', descAr: 'كل استلام ورجوع ونقل وصرف وتلف وتسوية جرد.',
  canImport: false, exportPerm: ['inventory', 'export'], page: '/dashboard/inventory', filters: ['campus', 'from', 'to'],
  fields: [
    { key: 'at', en: 'When', ar: 'إمتى', type: 'text' }, { key: 'kind', en: 'What happened', ar: 'اللي حصل', type: 'text' },
    { key: 'item', en: 'Item', ar: 'الصنف', type: 'text' }, { key: 'unit', en: 'Unit', ar: 'الوحدة', type: 'text' }, { key: 'qty', en: 'Qty', ar: 'العدد', type: 'number' },
    { key: 'campus', en: 'Place', ar: 'المكان', type: 'text' }, { key: 'from', en: 'From', ar: 'من', type: 'text' }, { key: 'to', en: 'To', ar: 'إلى', type: 'text' },
    { key: 'missing', en: 'Missing parts', ar: 'الناقص', type: 'number' }, { key: 'by', en: 'By', ar: 'بواسطة', type: 'text' }, { key: 'note', en: 'Note', ar: 'ملاحظة', type: 'text' },
  ],
}
DATASETS.push(INVENTORY_ITEMS_DATASET, INVENTORY_UNITS_DATASET, INVENTORY_MOVES_DATASET)

