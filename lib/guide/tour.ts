/**
 * Step 2 (owner 5/12) — the short welcome tour a staff member sees the first time they sign in (5 cards for their role,
 * each with a «open it» link). Long explanations stay in the user guide (/dashboard/guide, lib/guide/content.ts).
 * tests/tour.test.ts checks every link has a page.
 */
export interface TourCard { icon: 'home' | 'users' | 'groups' | 'check' | 'money' | 'cash' | 'book' | 'chart' | 'bell' | 'help' | 'phone' | 'star'; en: string; ar: string; bodyEn: string; bodyAr: string; href?: string }

const HOME: TourCard = { icon: 'home', en: 'Your work today', ar: 'شغلك النهارده', bodyEn: 'The home page lists what is waiting for you today. Start your day here.', bodyAr: 'الصفحة الرئيسية فيها كل اللي مستنيك النهارده. ابدأ يومك من هنا.', href: '/dashboard' }
const APP: TourCard = { icon: 'phone', en: 'On your phone', ar: 'على موبايلك', bodyEn: 'Download the app and turn on notifications so nothing is missed.', bodyAr: 'نزّل التطبيق وشغّل الإشعارات علشان مفيش حاجة تفوتك.', href: '/app' }
const HELP: TourCard = { icon: 'help', en: 'Stuck?', ar: 'وقفت في حاجة؟', bodyEn: 'The user guide explains every screen step by step. The search at the top of the menu finds any page.', bodyAr: 'دليل الاستخدام بيشرح كل شاشة خطوة بخطوة. والبحث فوق القايمة بيلاقي أي صفحة.', href: '/dashboard/guide' }

export const TOUR: Record<string, TourCard[]> = {
  SECRETARY: [
    HOME,
    { icon: 'users', en: 'Register a family', ar: 'سجّل عيلة', bodyEn: 'Quick registration: type the family mobile, pick the course and the group — done in 3 steps.', bodyAr: 'تسجيل سريع: اكتب موبايل العيلة، واختار الكورس والجروب — 3 خطوات وخلاص.', href: '/dashboard/register' },
    { icon: 'check', en: 'Attendance', ar: 'الحضور', bodyEn: 'Mark attendance for the groups of today from the attendance screen.', bodyAr: 'سجّل حضور جروبات النهارده من شاشة الحضور.', href: '/dashboard/attendance/sections' },
    { icon: 'cash', en: 'Collect payments', ar: 'التحصيل', bodyEn: 'Find the student, take the payment and print or send the receipt on WhatsApp.', bodyAr: 'دوّر على الطالب، سجّل الدفعة، واطبع الإيصال أو ابعته واتساب.', href: '/dashboard/accountant/fees' },
    APP,
  ],
  TEACHER: [
    { icon: 'home', en: 'Your day', ar: 'يومك', bodyEn: 'Your home page shows your sessions today and what is waiting (homework to grade, reports).', bodyAr: 'رئيسيتك فيها حصصك النهارده واللي مستنيك (واجبات تتصحح، تقارير).', href: '/dashboard/teacher' },
    { icon: 'check', en: 'Attendance + lessons', ar: 'الحضور والدروس', bodyEn: 'Open the group, mark attendance, then open the lesson for the students.', bodyAr: 'افتح الجروب، سجّل الحضور، وبعدين افتح الدرس للطلاب.', href: '/dashboard/attendance/sections' },
    { icon: 'book', en: 'Homework and quizzes', ar: 'الواجبات والكويزات', bodyEn: 'Grade homework and follow quizzes of your groups.', bodyAr: 'صحّح الواجبات وتابع كويزات جروباتك.', href: '/dashboard/assignments' },
    { icon: 'bell', en: 'Session reports', ar: 'تقارير الحصص', bodyEn: 'A short note on each student goes to the parents after the session.', bodyAr: 'ملاحظة قصيرة على كل طالب بتروح لولي الأمر بعد الحصة.', href: '/dashboard/session-reports' },
    APP,
  ],
  ACCOUNTANT: [
    HOME,
    { icon: 'cash', en: 'Collect payments', ar: 'التحصيل', bodyEn: 'Payments, transfer proofs to check and receipts.', bodyAr: 'الدفعات، وإثباتات التحويل اللي محتاجة مراجعة، والإيصالات.', href: '/dashboard/accountant/fees' },
    { icon: 'money', en: 'Accounts and cash', ar: 'الحسابات والخزنة', bodyEn: 'Balances of every cash box and bank, transfers, and the daily cash count.', bodyAr: 'رصيد كل خزنة وبنك، والتحويلات، وجرد الخزنة اليومي.', href: '/dashboard/treasury' },
    { icon: 'chart', en: 'Salaries', ar: 'المرتبات', bodyEn: 'Instructor pay statements become salary slips with one tap («approve the statement»).', bodyAr: 'كشف أجر المدرب بيتحوّل لقسيمة مرتب بدوسة («اعتمد الكشف»).', href: '/dashboard/accountant/salary-slips' },
    HELP,
  ],
  BRANCH_MANAGER: [
    HOME,
    { icon: 'groups', en: 'Groups', ar: 'الجروبات', bodyEn: 'Every group of your branch: students, schedule, payments and the month cycle.', bodyAr: 'كل جروبات فرعك: الطلاب، والمواعيد، والفلوس، ودورة الشهر.', href: '/dashboard/groups' },
    { icon: 'users', en: 'Students', ar: 'الطلاب', bodyEn: 'Student files, transfers between groups, and the waiting list.', bodyAr: 'ملفات الطلاب، والنقل بين الجروبات، وقايمة الانتظار.', href: '/dashboard/students' },
    { icon: 'chart', en: 'Reports', ar: 'التقارير', bodyEn: 'All the reports of your branch in one place.', bodyAr: 'كل تقارير فرعك في مكان واحد.', href: '/dashboard/reports-center' },
    APP,
  ],
  ADMIN: [
    HOME,
    { icon: 'groups', en: 'Groups', ar: 'الجروبات', bodyEn: 'Every group: students, schedule, payments and the month cycle.', bodyAr: 'كل الجروبات: الطلاب، والمواعيد، والفلوس، ودورة الشهر.', href: '/dashboard/groups' },
    { icon: 'chart', en: 'Reports', ar: 'التقارير', bodyEn: 'Money, attendance, growth and team reports in one place.', bodyAr: 'تقارير الفلوس والحضور والنمو والفريق في مكان واحد.', href: '/dashboard/reports-center' },
    { icon: 'star', en: 'Settings', ar: 'الإعدادات', bodyEn: 'Every setting of the system, grouped.', bodyAr: 'كل إعدادات السيستم متجمعة.', href: '/dashboard/settings-center' },
    HELP,
  ],
  MARKETING: [
    HOME,
    { icon: 'users', en: 'Leads (CRM)', ar: 'متابعة العملاء', bodyEn: 'Every interested family has one file: where they came from, calls and the next step.', bodyAr: 'كل عيلة مهتمة ليها ملف واحد: جت منين، والمكالمات، والخطوة الجاية.', href: '/dashboard/crm' },
    { icon: 'star', en: 'The website', ar: 'الموقع', bodyEn: 'Texts, courses shown and requests coming from the website.', bodyAr: 'كلام الموقع، والكورسات المعروضة، والطلبات اللي جاية منه.', href: '/dashboard/website' },
    APP,
    HELP,
  ],
}

/** The cards for a role (null = no tour: Super Admin, families, students). */
export const tourFor = (role: string): TourCard[] | null => TOUR[role] ?? null
export const TOUR_VERSION = 1
