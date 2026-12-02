/**
 * S141 «Tasks & projects» (owner 2/12: for staff AND instructors, more ready templates) — pure rules.
 *  - a project (name, owner, due date, status) holds tasks (who, when, priority, done?)
 *  - ready templates make a project with its usual tasks; each task's date counts from the project start
 *  - a task can repeat (daily / weekly / monthly) — the next one is made when this one is done
 *  - late = past its date and not done → the person's manager is told once
 * Called «work» in the code (lib/work) so it never mixes with the old template ClassTask or the CRM tasks.
 * Tests: tests/work-rules.test.ts.
 */

export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const
export type Priority = (typeof PRIORITIES)[number]
export const TASK_STATUSES = ['TODO', 'DOING', 'DONE'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export const PROJECT_STATUSES = ['ACTIVE', 'DONE', 'CANCELLED'] as const
export const REPEATS = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const
export type Repeat = (typeof REPEATS)[number]

/** Who a template task goes to by default (the person making the project picks the real people). */
export type TemplateRole = 'OWNER' | 'SECRETARY' | 'BRANCH_MANAGER' | 'ACCOUNTANT' | 'MARKETING' | 'TEACHER' | 'ADMIN'

export interface TemplateTask { en: string; ar: string; day: number; role: TemplateRole; priority?: Priority }
export interface ProjectTemplate { key: string; icon: string; en: string; ar: string; days: number; tasks: TemplateTask[] }

const t = (day: number, role: TemplateRole, en: string, ar: string, priority: Priority = 'NORMAL'): TemplateTask => ({ en, ar, day, role, priority })

/** Ready templates (owner 1/12: branch, track, event, campaign, curriculum; owner 2/12: «bring more»). Days count from the start. */
export const TEMPLATES: ProjectTemplate[] = [
  { key: 'NEW_BRANCH', icon: '🏫', en: 'Open a new branch', ar: 'فتح فرع جديد', days: 60, tasks: [
    t(0, 'OWNER', 'Pick the place and sign the rent', 'اختيار المكان وتوقيع الإيجار', 'HIGH'), t(7, 'ADMIN', 'Add the branch in the system (place, money box, accounts)', 'إضافة الفرع في السيستم (المكان، الخزنة، الحسابات)'),
    t(14, 'OWNER', 'Furniture, devices, internet, kits', 'العفش والأجهزة والنت والكيتات'), t(21, 'ADMIN', 'Hire a secretary and instructors', 'تعيين سكرتيرة ومدربين', 'HIGH'),
    t(30, 'MARKETING', 'Opening campaign + photos of the place', 'حملة الافتتاح + صور المكان'), t(40, 'SECRETARY', 'Open the first groups and the waiting list', 'فتح أول جروبات وقايمة الانتظار'),
    t(50, 'BRANCH_MANAGER', 'Open day for families', 'يوم مفتوح للعائلات'), t(60, 'OWNER', 'First-month review: numbers and problems', 'مراجعة أول شهر: الأرقام والمشاكل') ] },
  { key: 'NEW_TRACK', icon: '🧭', en: 'Launch a new track', ar: 'إطلاق مسار جديد', days: 45, tasks: [
    t(0, 'OWNER', 'Decide the ages, levels and prices', 'تحديد الأعمار والمستويات والأسعار', 'HIGH'), t(7, 'TEACHER', 'Write the curriculum of level 1', 'كتابة منهج المستوى الأول', 'HIGH'),
    t(14, 'ADMIN', 'Add the track, courses and levels in the system', 'إضافة المسار والكورسات والمستويات في السيستم'), t(21, 'TEACHER', 'Train the instructors (qualification)', 'تدريب المدربين (التأهيل)'),
    t(25, 'ACCOUNTANT', 'Buy the kits / tools', 'شراء الكيتات والأدوات'), t(30, 'MARKETING', 'Track page + launch campaign', 'صفحة المسار + حملة الإطلاق'),
    t(35, 'SECRETARY', 'Open the first group', 'فتح أول جروب'), t(45, 'OWNER', 'Review after the first sessions', 'مراجعة بعد أول حصص') ] },
  { key: 'EVENT', icon: '🎪', en: 'An event / workshop', ar: 'فعالية / ورشة', days: 21, tasks: [
    t(0, 'OWNER', 'Date, place, idea and budget', 'الميعاد والمكان والفكرة والميزانية', 'HIGH'), t(3, 'MARKETING', 'Registration form + announcement', 'فورم التسجيل + الإعلان'),
    t(7, 'TEACHER', 'Prepare the activity and the materials', 'تجهيز النشاط والخامات'), t(14, 'SECRETARY', 'Call and confirm the registered families', 'الاتصال وتأكيد العائلات المسجلة'),
    t(20, 'BRANCH_MANAGER', 'Prepare the place on the day before', 'تجهيز المكان قبلها بيوم'), t(21, 'MARKETING', 'Photos (projects, not faces without consent) + thank-you message', 'صور (المشاريع، ومن غير وشوش من غير موافقة) + رسالة شكر') ] },
  { key: 'CAMPAIGN', icon: '📣', en: 'Marketing campaign', ar: 'حملة تسويق', days: 30, tasks: [
    t(0, 'MARKETING', 'Goal, audience and budget', 'الهدف والجمهور والميزانية', 'HIGH'), t(3, 'MARKETING', 'Write the posts and make the designs / videos', 'كتابة البوستات وعمل التصميمات والفيديوهات'),
    t(7, 'ADMIN', 'Enrolment code + form for the campaign', 'كود تسجيل + فورم للحملة'), t(8, 'MARKETING', 'Start the ads', 'تشغيل الإعلانات'),
    t(15, 'SECRETARY', 'Follow up the new contacts within working hours', 'متابعة العملاء الجداد في ساعات العمل', 'HIGH'), t(30, 'MARKETING', 'Results: cost per new student', 'النتايج: تكلفة الطالب الجديد') ] },
  { key: 'CURRICULUM_UPDATE', icon: '📚', en: 'Curriculum update', ar: 'تحديث منهج', days: 30, tasks: [
    t(0, 'TEACHER', 'Collect the notes of instructors and results', 'تجميع ملاحظات المدربين والنتايج'), t(7, 'TEACHER', 'Write the changes in a new draft edition', 'كتابة التعديلات في نسخة مسودة جديدة', 'HIGH'),
    t(18, 'OWNER', 'Review and publish the edition', 'مراجعة ونشر النسخة'), t(25, 'TEACHER', 'Tell the instructors what changed', 'تعريف المدربين باللي اتغير') ] },
  { key: 'SCHOOL_PARTNER', icon: '🤝', en: 'A new school / partner', ar: 'مدرسة / شريك جديد', days: 30, tasks: [
    t(0, 'BRANCH_MANAGER', 'First meeting + needs', 'أول اجتماع + الاحتياجات'), t(5, 'ACCOUNTANT', 'Price offer', 'عرض السعر', 'HIGH'),
    t(12, 'OWNER', 'Contract and deal', 'العقد والاتفاق', 'HIGH'), t(15, 'ADMIN', 'Add the partner place and its prices in the system', 'إضافة مكان الشريك وأسعاره في السيستم'),
    t(20, 'ADMIN', 'Pick and qualify the instructors', 'اختيار المدربين وتأهيلهم'), t(30, 'BRANCH_MANAGER', 'First-month visit and report', 'زيارة وتقرير أول شهر') ] },
  { key: 'SUMMER_CAMP', icon: '☀️', en: 'Summer / winter camp', ar: 'كامب صيفي / شتوي', days: 45, tasks: [
    t(0, 'OWNER', 'Dates, ages, programme and price', 'المواعيد والأعمار والبرنامج والسعر', 'HIGH'), t(7, 'TEACHER', 'Daily plan + projects', 'خطة يومية + مشاريع'),
    t(10, 'MARKETING', 'Camp page + registration', 'صفحة الكامب + التسجيل'), t(20, 'ACCOUNTANT', 'Kits, snacks and certificates budget', 'ميزانية الكيتات والضيافة والشهادات'),
    t(35, 'SECRETARY', 'Groups and the families’ WhatsApp', 'الجروبات وواتساب العائلات'), t(45, 'TEACHER', 'Demo day + certificates', 'يوم العرض + الشهادات') ] },
  { key: 'COMPETITION', icon: '🏆', en: 'Join a competition', ar: 'مشاركة في مسابقة', days: 45, tasks: [
    t(0, 'TEACHER', 'Choose the students and the team', 'اختيار الطلاب والفريق'), t(3, 'SECRETARY', 'Register and parents’ consent', 'التسجيل وموافقة أولياء الأمور', 'HIGH'),
    t(5, 'TEACHER', 'Training plan (weekly)', 'خطة التدريب (أسبوعي)'), t(20, 'ACCOUNTANT', 'Fees, kits and travel', 'الرسوم والكيتات والسفر'),
    t(45, 'MARKETING', 'Results + passport stamp + post', 'النتايج + ختم في الجواز + بوست') ] },
  { key: 'HIRE_INSTRUCTOR', icon: '👩‍🏫', en: 'Hire an instructor', ar: 'تعيين مدرب', days: 21, tasks: [
    t(0, 'BRANCH_MANAGER', 'Job post (website job form)', 'إعلان الوظيفة (فورم الوظايف في الموقع)'), t(7, 'BRANCH_MANAGER', 'Interviews + a demo session', 'المقابلات + حصة تجريبية', 'HIGH'),
    t(12, 'ADMIN', 'Account, pay and qualifications in the system', 'الحساب والأجر والتأهيل في السيستم'), t(14, 'TEACHER', 'Shadow sessions with a senior instructor', 'حضور حصص مع مدرب قديم'),
    t(21, 'BRANCH_MANAGER', 'First group + feedback after 2 weeks', 'أول جروب + تقييم بعد أسبوعين') ] },
  { key: 'NEW_GROUP', icon: '👥', en: 'Start a new group', ar: 'بدء جروب جديد', days: 14, tasks: [
    t(0, 'SECRETARY', 'Group, time and instructor in the system', 'الجروب والميعاد والمدرب في السيستم'), t(2, 'SECRETARY', 'Call the waiting list', 'الاتصال بقايمة الانتظار', 'HIGH'),
    t(7, 'TEACHER', 'Kits and lesson 1 ready', 'الكيتات والدرس الأول جاهزين'), t(14, 'BRANCH_MANAGER', 'After the first session: guarantee answers', 'بعد أول حصة: ردود ضمان أول حصة') ] },
  { key: 'OPEN_DAY', icon: '🚪', en: 'Open day for families', ar: 'يوم مفتوح للعائلات', days: 14, tasks: [
    t(0, 'BRANCH_MANAGER', 'Date and programme', 'الميعاد والبرنامج'), t(3, 'MARKETING', 'Invitation to contacts and families', 'دعوة العملاء والعائلات'),
    t(10, 'TEACHER', 'Short demos for each age', 'عروض قصيرة لكل سن'), t(14, 'SECRETARY', 'Register on the day + follow up after', 'التسجيل في اليوم + المتابعة بعده', 'HIGH') ] },
  { key: 'GRADUATION', icon: '🎓', en: 'Graduation / certificates ceremony', ar: 'حفلة تخرج / شهادات', days: 21, tasks: [
    t(0, 'BRANCH_MANAGER', 'Date, place, who graduates', 'الميعاد والمكان ومين بيتخرج'), t(7, 'ADMIN', 'Print certificates and passports', 'طباعة الشهادات والجوازات'),
    t(10, 'TEACHER', 'Students prepare a project to show', 'الطلاب يجهزوا مشروع يعرضوه'), t(14, 'SECRETARY', 'Invite the families', 'دعوة العائلات'),
    t(21, 'MARKETING', 'Photos (with consent) + thank-you', 'صور (بالموافقة) + شكر') ] },
  { key: 'KITS_ORDER', icon: '📦', en: 'Kits / supplies order', ar: 'طلب كيتات / مستلزمات', days: 14, tasks: [
    t(0, 'TEACHER', 'Count what is left and what is needed', 'جرد الموجود والمطلوب'), t(2, 'ACCOUNTANT', 'Prices from 2 suppliers', 'أسعار من موردين', 'HIGH'),
    t(4, 'OWNER', 'Approve the order', 'الموافقة على الطلب'), t(12, 'BRANCH_MANAGER', 'Receive and check', 'الاستلام والمراجعة'), t(14, 'ACCOUNTANT', 'Record the expense', 'تسجيل المصروف') ] },
  { key: 'MONTH_END', icon: '🗓️', en: 'Month end', ar: 'آخر الشهر', days: 5, tasks: [
    t(0, 'SECRETARY', 'Renewals: «continuing?» answers', 'التجديدات: ردود «مكمّلين؟»', 'HIGH'), t(1, 'ACCOUNTANT', 'Late invoices and the cash count', 'الفواتير المتأخرة والجرد'),
    t(2, 'ACCOUNTANT', 'Instructors’ pay statements', 'كشوف أجور المدربين'), t(4, 'BRANCH_MANAGER', 'Groups to advance or merge', 'الجروبات اللي هتترحّل أو تتدمج'), t(5, 'ACCOUNTANT', 'Close the month', 'تقفيل الشهر', 'HIGH') ] },
  { key: 'STAFF_ONBOARDING', icon: '🧑‍💼', en: 'New staff member', ar: 'موظف جديد', days: 14, tasks: [
    t(0, 'ADMIN', 'Account and permissions', 'الحساب والصلاحيات', 'HIGH'), t(1, 'BRANCH_MANAGER', 'Walk through the user guide', 'شرح دليل الاستخدام'),
    t(3, 'SECRETARY', 'Shadow the front desk for 3 days', 'مرافقة الاستقبال 3 أيام'), t(14, 'BRANCH_MANAGER', 'Two-week review', 'مراجعة بعد أسبوعين') ] },
  { key: 'CONTENT_MONTH', icon: '🎬', en: 'A month of content', ar: 'محتوى شهر (سوشيال)', days: 30, tasks: [
    t(0, 'MARKETING', 'Content plan (posts, reels, projects of the month)', 'خطة المحتوى (بوستات، ريلز، مشاريع الشهر)'), t(3, 'TEACHER', 'Pick the best student projects (with consent)', 'اختيار أحسن مشاريع الطلاب (بالموافقة)'),
    t(7, 'MARKETING', 'Shoot and edit', 'التصوير والمونتاج'), t(30, 'MARKETING', 'Results and next month’s plan', 'النتايج وخطة الشهر الجاي') ] },
]

export const templateByKey = (key: string | null | undefined) => TEMPLATES.find((x) => x.key === key) ?? null

/** «YYYY-MM-DD» + n days. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The tasks a template makes from a start date; each role is mapped to a person when the project is made (unknown = the owner). */
export function tasksFromTemplate(tpl: ProjectTemplate, start: string, people: Partial<Record<TemplateRole, string>>, ownerId: string) {
  return tpl.tasks.map((x, i) => ({ titleEn: x.en, titleAr: x.ar, dueDate: addDays(start, x.day), assigneeId: people[x.role] ?? ownerId, priority: x.priority ?? 'NORMAL', order: i, role: x.role }))
}

/** Late = has a date before today and is not done. */
export const isLate = (task: { status: string; dueDate: string | null }, today: string) => task.status !== 'DONE' && !!task.dueDate && task.dueDate < today

/** The next date of a repeating task (from its own date, never in the past). */
export function nextRepeat(repeat: Repeat, dueDate: string | null, today: string): string | null {
  if (repeat === 'NONE') return null
  let d = dueDate ?? today
  const step = (x: string) => (repeat === 'DAILY' ? addDays(x, 1) : repeat === 'WEEKLY' ? addDays(x, 7) : (() => { const y = Number(x.slice(0, 4)), m = Number(x.slice(5, 7)), day = Number(x.slice(8, 10)); const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10) })())
  d = step(d)
  while (d <= today) d = step(d)
  return d
}

/** A project's progress and state. */
export function projectProgress(tasks: { status: string; dueDate: string | null }[], today: string) {
  const done = tasks.filter((x) => x.status === 'DONE').length
  return { total: tasks.length, done, late: tasks.filter((x) => isLate(x, today)).length, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 }
}

/** Order on «my tasks»: late first, then by date (no date last), then priority. */
const PRI: Record<string, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 }
export function sortTasks<T extends { status: string; dueDate: string | null; priority: string }>(list: T[], today: string): T[] {
  return [...list].sort((a, b) =>
    Number(b.status !== 'DONE') - Number(a.status !== 'DONE') ||
    Number(isLate(b, today)) - Number(isLate(a, today)) ||
    (a.dueDate ?? '9999') .localeCompare(b.dueDate ?? '9999') ||
    (PRI[a.priority] ?? 2) - (PRI[b.priority] ?? 2))
}
