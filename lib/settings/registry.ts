/**
 * 5-C settings centre (2026-10-17): EVERY setting of TechNova, one card each, grouped. The page
 * (app/dashboard/settings-center) shows the cards the person may open; search works in English or Arabic.
 * RULE (owner 2026-10-17): a new feature with settings adds its card here (tests/hub-registries.test.ts checks
 * that every card points at a real page). `?tab=` opens the settings tab of a page (hooks/use-url-tab.ts).
 * Pure: no React, no Prisma.
 */

import type { AcademicResource as Resource, Action } from '@/lib/rbac'

export type SettingsGroup = 'company' | 'money' | 'learning' | 'students' | 'communication' | 'system'

export interface SettingCard {
  key: string
  group: SettingsGroup
  en: string
  ar: string
  descEn: string
  descAr: string
  href: string
  /** any of these roles (when given) … */
  roles?: string[]
  /** … and this permission (when given) */
  perm?: [Resource, Action]
  /** owner 21/11: belongs to a module that can be switched off — then it moves to the closed "switched off" part */
  module?: 'lms' | 'passport' | 'gamification' | 'platformFee' | 'addons' | 'treasury' | 'agreements'
}

export const SETTINGS_GROUPS: { key: SettingsGroup; en: string; ar: string }[] = [
  { key: 'company', en: 'Company & places', ar: 'الشركة والأماكن' },
  { key: 'money', en: 'Money', ar: 'الفلوس' },
  { key: 'learning', en: 'Learning', ar: 'التعليم' },
  { key: 'students', en: 'Students & sessions', ar: 'الطلاب والحصص' },
  { key: 'communication', en: 'Communication', ar: 'التواصل' },
  { key: 'system', en: 'System & security', ar: 'النظام والأمان' },
]

const ADMINS = ['SUPER_ADMIN', 'ADMIN']
const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
const SUPER = ['SUPER_ADMIN']

export const SETTING_CARDS: SettingCard[] = [
  // company & places
  { key: 'platform', group: 'company', en: 'Modules & language', ar: 'تشغيل الأنظمة واللغة', descEn: 'Switch LMS, passport, agreements… on or off; default language', descAr: 'تشغيل وقفل الأنظمة (المنصة، الباسبور، الموافقات…) واللغة الأساسية', href: '/dashboard/admin/platform', roles: ADMINS, perm: ['platform_settings', 'read'] },
  { key: 'setup', group: 'company', en: 'Initial setup', ar: 'الإعداد الأولي', descEn: 'Main branch, tracks and levels in one step', descAr: 'الفرع الرئيسي والتراكات والمستويات في خطوة واحدة', href: '/dashboard/admin/setup', roles: SUPER },
  { key: 'branches', group: 'company', en: 'Branches', ar: 'الفروع', descEn: 'Branch details, special prices, people of each place', descAr: 'بيانات الفروع، الأسعار الخاصة، ناس كل مكان', href: '/dashboard/campuses', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'] },
  { key: 'partners', group: 'company', en: 'Partners', ar: 'الشركاء', descEn: 'Partners, contracts (alert before the end), deals, statements', descAr: 'الشركاء والعقود (تنبيه قبل النهاية) والاتفاقات وكشوف الحساب', href: '/dashboard/partners', roles: ADMINS, perm: ['partners', 'read'] },
  { key: 'course-structure', group: 'company', en: 'Tracks, courses & levels', ar: 'التراكات والكورسات والمستويات', descEn: 'Course structure, sessions, months and prices of each level', descAr: 'هيكل الكورسات، عدد الحصص والشهور وسعر كل مستوى', href: '/dashboard/course-config', roles: MANAGERS },
  { key: 'holidays', group: 'company', en: 'Holidays', ar: 'الإجازات الرسمية', descEn: 'Branch / company days off (sessions move to the next day)', descAr: 'إجازات الفرع أو الشركة (الحصص بتتأجل لليوم اللي بعده)', href: '/dashboard/holidays', perm: ['holidays', 'read'] },
  { key: 'schedule-periods', group: 'company', en: 'Temporary times', ar: 'المواعيد المؤقتة', descEn: 'Other times for the groups during any period (Ramadan, summer, exams…), then back to normal by itself; families are told', descAr: 'مواعيد تانية للجروبات في أي فترة (رمضان، الصيف، الامتحانات…)، وبعدها بترجع لوحدها، والأهالي بيتبلّغوا', href: '/dashboard/schedule-periods', perm: ['schedule_periods', 'read'] },

  // money
  { key: 'payments', group: 'money', en: 'Payments', ar: 'الدفع', descEn: 'Accounts shown to parents, methods, due days, receipts', descAr: 'الحسابات اللي بتظهر لأولياء الأمور، طرق الدفع، ميعاد الفاتورة، الإيصالات', href: '/dashboard/admin/finance-settings', perm: ['finance_settings', 'read'] },
  { key: 'rooms', group: 'company', en: 'Rooms', ar: 'القاعات', descEn: 'Rooms of each branch / partner place (or a number per day) and how long a session lasts for clash checks', descAr: 'قاعات كل فرع أو مكان شريك (أو عدد لكل يوم)، ومدة الحصة في فحص التعارض', href: '/dashboard/campuses', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
  { key: 'money-accounts', group: 'money', en: 'Money accounts & payment routes', ar: 'الحسابات والخزن وطرق الدفع', descEn: 'Cash boxes, bank, InstaPay, wallets — and which account each payment method lands in, per branch', descAr: 'الخزن والبنك وInstaPay والمحافظ — وكل طريقة دفع بتروح أنهي حساب في كل فرع', href: '/dashboard/admin/finance-settings#accounts', perm: ['treasury', 'update'] },
  { key: 'salaries', group: 'money', en: 'Salary slips', ar: 'قسايم المرتبات', descEn: 'Whether instructors see their own salary slips', descAr: 'المدرب يشوف قسيمة مرتبه ولا لأ', href: '/dashboard/accountant/salary-slips#settings', roles: ADMINS },
  { key: 'treasury', module: 'treasury', group: 'money', en: 'Daily cash count, transfers & big expenses', ar: 'جرد الخزنة والتحويلات والمصاريف الكبيرة', descEn: 'Count every day? after what hour, tolerance, second person approves transfers and expenses from an amount', descAr: 'جرد كل يوم؟ بعد الساعة كام، الفرق المسموح، تحويلات ومصاريف من مبلغ معيّن بموافقة شخص تاني', href: '/dashboard/treasury?tab=settings', roles: ['SUPER_ADMIN', 'ADMIN'], perm: ['treasury', 'update'] },
  { key: 'fee-types', group: 'money', en: 'Extra fees & platform fee', ar: 'الرسوم الإضافية ورسوم المنصة', descEn: 'Registration, kit, book, platform… amount, how often, required / optional, exceptions, what happens if unpaid, what the wallet pays first', descAr: 'تسجيل، كيت، كتاب، منصة… المبلغ، كل إمتى، إجباري / اختياري، الاستثناءات، اللي بيحصل لو مااتدفعتش، والمحفظة تدفع إيه الأول', href: '/dashboard/fee-types', perm: ['finance_settings', 'update'] },
  { key: 'installments', group: 'money', en: 'Instalments with a schedule', ar: 'التقسيط بجدول', descEn: 'Parts, percentages and dates for groups that allow instalments; a level or group can have its own plan; reminder days', descAr: 'الأقساط ونسبها ومواعيدها للجروبات اللي فيها تقسيط؛ مستوى أو جروب ممكن يبقى ليه نظام خاص؛ التذكير قبلها بكام يوم', href: '/dashboard/admin/finance-settings#installments', perm: ['fees', 'update'] },
  { key: 'budgets', module: 'treasury', group: 'money', en: 'Budgets', ar: 'الميزانية', descEn: 'Monthly budget per expense category, for a branch or the company', descAr: 'ميزانية شهرية لكل بند مصاريف، لفرع أو للشركة', href: '/dashboard/treasury?tab=budget', perm: ['finance_settings', 'update'] },
  { key: 'rating-questions', group: 'students', en: 'Session rating questions', ar: 'أسئلة تقييم الحصة', descEn: 'What students are asked after each session and how many questions', descAr: 'الطالب بيتسأل إيه بعد كل حصة، وكام سؤال', href: '/dashboard/ratings#questions', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'payment-voids', group: 'money', en: 'Cancelling payments', ar: 'إلغاء الدفعات', descEn: 'Payments recorded by mistake: on / off and up to how many days after recording', descAr: 'الدفعات اللي اتسجلت غلط: تشغيل وإيقاف، ولحد كام يوم بعد التسجيل', href: '/dashboard/payment-voids?tab=settings', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: ['payment_voids', 'approve'] },
  { key: 'month-close', group: 'money', en: 'Month close', ar: 'قفل الشهر المالي', descEn: 'Close last month automatically on a set day (when nothing is waiting), and the reminder day', descAr: 'قفل الشهر اللي فات تلقائياً في يوم تحدده (لو مفيش حاجة مستنية)، ويوم التذكير', href: '/dashboard/month-close?tab=settings', roles: ['SUPER_ADMIN', 'ADMIN'], perm: ['month_close', 'create'] },
  { key: 'expense-categories', group: 'money', en: 'Expense categories', ar: 'بنود المصاريف', descEn: 'Add, rename or hide expense categories', descAr: 'ضيف أو غيّر أو اخفي بنود المصاريف', href: '/dashboard/treasury?tab=categories', perm: ['expenses', 'update'] },
  { key: 'wallet', group: 'money', en: 'Wallet', ar: 'المحفظة', descEn: 'Minimum top-up, withdrawals, online fee, promos, low balance', descAr: 'أقل شحن، السحب، رسوم الدفع أونلاين، العروض، الرصيد القليل', href: '/dashboard/wallet?tab=settings', perm: ['wallet', 'read'] },
  { key: 'discounts', group: 'money', en: 'Discounts', ar: 'الخصومات', descEn: 'Discount types and rules (stacking, siblings, early renewal, birthday)', descAr: 'أنواع الخصومات وقواعدها (الجمع، الإخوات، التجديد المبكر، عيد الميلاد)', href: '/dashboard/discounts?tab=rules', perm: ['discounts', 'read'] },
  { key: 'refunds', group: 'money', en: 'Refund rules', ar: 'قواعد الاسترداد', descEn: 'Allowed or not, admin fee — per company, branch, track or level', descAr: 'مسموح ولا لأ، والرسوم الإدارية — للشركة أو الفرع أو التراك أو المستوى', href: '/dashboard/refunds?tab=rules', perm: ['refunds', 'approve'] },
  { key: 'referrals', group: 'money', en: 'Referrals', ar: 'الإحالة', descEn: 'Wallet reward, welcome discount, ambassador badge', descAr: 'مكافأة المحفظة، خصم الترحيب، شارة السفير', href: '/dashboard/referrals', perm: ['referrals', 'read'] },

  // learning
  { key: 'lms', module: 'lms', group: 'learning', en: 'Learning platform', ar: 'المنصة التعليمية', descEn: 'How lessons open, homework rules, tools, watermark, kid mode', descAr: 'إزاي الدروس بتفتح، قواعد الواجبات، الأدوات، العلامة المائية، وضع الأطفال', href: '/dashboard/admin/lms', perm: ['curriculum', 'read'] },
  { key: 'curriculum', module: 'lms', group: 'learning', en: 'Curriculum', ar: 'المنهج', descEn: 'Lessons for every level (versions, review, publish)', descAr: 'دروس كل مستوى (نسخ، مراجعة، نشر)', href: '/dashboard/curriculum', perm: ['curriculum', 'read'] },
  { key: 'question-bank', module: 'lms', group: 'learning', en: 'Question bank', ar: 'بنك الأسئلة', descEn: 'Questions per course / level for quizzes', descAr: 'أسئلة كل كورس / مستوى للكويزات', href: '/dashboard/question-bank', perm: ['curriculum', 'read'] },
  { key: 'rubrics', module: 'lms', group: 'learning', en: 'Rubrics', ar: 'جداول التصحيح', descEn: 'Reusable grading tables for homework', descAr: 'جداول تصحيح جاهزة للواجبات', href: '/dashboard/admin/rubrics', perm: ['curriculum', 'read'] },
  { key: 'grading', group: 'learning', en: 'Grading weights', ar: 'أوزان التقييم', descEn: 'Homework / task / MCQ / project weights and the pass mark', descAr: 'نسبة الواجب والمهام والامتحان والمشروع ودرجة النجاح', href: '/dashboard/grading-config', roles: MANAGERS },
  { key: 'session-reports', group: 'learning', en: 'Session reports', ar: 'تقارير الحصص', descEn: 'On / off, when they are sent, what parents see', descAr: 'تشغيل وقفل، إمتى بتتبعت، وإيه اللي ولي الأمر يشوفه', href: '/dashboard/session-reports?tab=settings', perm: ['session_reports', 'read'] },
  { key: 'passport', module: 'passport', group: 'learning', en: 'Passport & profile', ar: 'الباسبور والبروفايل', descEn: 'Stamps library, share links, profile options', descAr: 'مكتبة الأختام، روابط المشاركة، إعدادات البروفايل', href: '/dashboard/admin/passport?tab=settings', perm: ['passport', 'update'] },
  { key: 'pickup', group: 'students', en: 'Pickup', ar: 'استلام الأطفال', descEn: 'Pickup age (someone must collect the child up to it), minutes before «nobody came yet», on / off', descAr: 'سن الاستلام (لحد السن ده لازم حد يستلم الطفل)، الدقايق قبل تنبيه «محدش استلم»، تشغيل / إيقاف', href: '/dashboard/pickup?tab=settings', roles: ADMINS, perm: ['platform_settings', 'update'] },
  { key: 'id-cards', group: 'learning', en: 'ID cards', ar: 'الكارنيهات', descEn: 'How long a card is valid, emergency phone on the back, lost-card fee, digital card in the portal', descAr: 'مدة صلاحية الكارنيه، رقم الطوارئ على الضهر، رسوم بدل فاقد، الكارنيه الرقمي في البوابة', href: '/dashboard/cards?tab=settings', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: ['documents', 'update'] },
  { key: 'certificates', group: 'learning', en: 'Certificate designer', ar: 'تصميم الشهادات', descEn: 'Certificate templates and where each field goes', descAr: 'قوالب الشهادات ومكان كل بيان عليها', href: '/dashboard/certificate-templates', roles: ADMINS },
  { key: 'instructor-access', group: 'learning', en: 'What instructors see', ar: 'المدرب بيشوف إيه', descEn: 'Instructors see only their groups; how many days a finished group stays visible', descAr: 'المدرب بيشوف جروباته بس؛ الجروب اللي خلص بيفضل ظاهر له كام يوم', href: '/dashboard/teachers#access', roles: ADMINS },
  { key: 'instructor-performance', group: 'learning', en: 'Instructor performance', ar: 'أداء المدربين', descEn: 'Whether instructors may see their own score', descAr: 'المدرب يشوف تقييمه ولا لأ', href: '/dashboard/teacher-performance', roles: ADMINS },

  // students & sessions
  { key: 'excuses', group: 'students', en: 'Absence excuses', ar: 'أعذار الغياب', descEn: 'Automatic or approval, days allowed after the session', descAr: 'تلقائي ولا بموافقة، وكام يوم بعد الحصة', href: '/dashboard/absence-excuses?tab=settings', perm: ['absence_excuses', 'read'] },
  { key: 'maintenance', group: 'system', en: 'Maintenance mode', ar: 'وضع الصيانة', descEn: 'Show everyone «we are updating the system» during a big update; Super Admins keep working', descAr: 'الكل يشوف «بنحدّث السيستم» وقت التحديث الكبير، والسوبر أدمن يفضل شغال', href: '/dashboard/admin/security#maintenance', roles: SUPER },
  { key: 'app-install', group: 'system', en: 'The TechNova app', ar: 'تطبيق TechNova', descEn: 'Install on the phone (Android / iPhone) and turn notifications on', descAr: 'نزّله على الموبايل (أندرويد / آيفون) وشغّل الإشعارات', href: '/app' },
  { key: 'sign-in-security', group: 'system', en: 'Sign-in security', ar: 'أمان الدخول', descEn: 'Two-step sign-in on / off and for which roles, idle sign-out, reset a lost phone', descAr: 'التحقق بخطوتين: تشغيل وإيقاف ولأنهي أدوار، والخروج التلقائي، وإلغاءه لموبايل ضاع', href: '/dashboard/admin/security', roles: ['SUPER_ADMIN'] },
  { key: 'videos', group: 'students', en: 'Protected videos', ar: 'الفيديوهات المحمية', descEn: 'How many devices may watch at once, and whether paid courses refuse unprotected videos', descAr: 'عدد الأجهزة اللي تشغّل في نفس الوقت، وهل الكورسات المدفوعة ترفض الفيديو غير المحمي', href: '/dashboard/videos?tab=settings', perm: ['video_protection', 'update'] },
  { key: 'recorded', group: 'students', en: 'Recorded courses', ar: 'الكورسات المسجلة', descEn: 'Which levels are sold as recorded courses: price, days, lessons in order, exam and certificate', descAr: 'أنهي مستويات بتتباع ككورسات مسجلة: السعر والأيام وترتيب الدروس والامتحان والشهادة', href: '/dashboard/recorded?tab=courses', perm: ['recorded_courses', 'update'] },
  { key: 'one-to-one', group: 'students', en: 'One-to-One', ar: 'One-to-One', descEn: 'Prices, whether parents can ask from their portal, how long an instructor has to answer', descAr: 'الأسعار، وهل الأهالي يطلبوا من البوابة، والمدرب يرد في قد إيه', href: '/dashboard/one-to-one?tab=settings', perm: ['one_to_one', 'update'] },
  { key: 'schools', group: 'students', en: 'Students\' schools', ar: 'مدارس الطلاب', descEn: 'How families give the school: pick from the list (a new one waits for review with its city) or just write it', descAr: 'ولي الأمر يدي المدرسة إزاي: يختار من القايمة (والجديدة تستنى المراجعة بمدينتها) أو يكتبها على طول', href: '/dashboard/schools?tab=settings', perm: ['students', 'update'] },
  { key: 'studentRequests', group: 'students', en: 'Freeze & stop rules', ar: 'قواعد التجميد والإيقاف', descEn: 'Mid-month stops, refunds of paid money, freeze length and times a year, adult age', descAr: 'الإيقاف في نص الشهر، رجوع الفلوس المدفوعة، مدة التجميد ومراته في السنة، سن الطالب المستقل', href: '/dashboard/student-requests?tab=settings', perm: ['student_requests', 'read'] },
  { key: 'renewals', group: 'students', en: 'Renewals', ar: 'التجديد', descEn: 'When parents are asked "continuing next month?"', descAr: 'إمتى ولي الأمر يتسأل «مكمّل الشهر الجاي؟»', href: '/dashboard/renewals', perm: ['renewals', 'read'] },
  { key: 'agreements', module: 'agreements', group: 'students', en: 'Agreements & group rules', ar: 'الموافقات وقواعد الجروبات', descEn: 'Policies parents accept, public policy pages, written group rules, online application rules', descAr: 'السياسات اللي ولي الأمر بيوافق عليها، صفحات السياسات، قواعد الجروبات، شروط استمارة التقديم', href: '/dashboard/admin/agreements', perm: ['agreements', 'read'] },

  // communication
  { key: 'watchMinutes', group: 'communication', en: 'Video watching', ar: 'مشاهدة الفيديوهات', descEn: 'A video counts as watched from N%, and recorded-course students with no watching for N days show in your work today', descAr: 'الفيديو بيتحسب اتشاف من كام %، وطلاب الكورسات المسجلة اللي مابيتفرجوش كام يوم بيظهروا في شغلك النهارده', href: '/dashboard/videos?tab=settings', roles: ADMINS },
  { key: 'groupPolicies', group: 'communication', en: 'Group policies', ar: 'سياسة الجروبات', descEn: 'Join at once or only after payment, minimum to start, least instalment, alert days, next-month seat, start anyway', descAr: 'الدخول على طول أو بعد الدفع، أقل عدد للبداية، أقل دفعة، أيام التنبيه، مكان الشهر الجاي، يبدأ برضه', href: '/dashboard/group-policies', roles: ADMINS },
  { key: 'first-week', group: 'communication', en: 'First week of new families', ar: 'أول أسبوع للعائلات الجديدة', descEn: 'Welcome + first session date, «how was it?» the day after (when the guarantee is off), a summary after a week', descAr: 'ترحيب + معاد أول حصة، «كانت إزاي؟» تاني يوم (لما الضمان مقفول)، وملخص بعد أسبوع', href: '/dashboard/guarantee?tab=first-week', perm: ['guarantee', 'update'] },
  { key: 'owner-summary', group: 'communication', en: 'Owner morning summary (WhatsApp)', ar: 'ملخص الصبح للمالك (واتساب)', descEn: 'The owner board numbers every morning to up to 3 mobiles', descAr: 'أرقام لوحة المالك كل يوم الصبح لحد 3 موبايلات', href: '/dashboard/owner-board', roles: SUPER },
  { key: 'guarantee', group: 'communication', en: 'First-session guarantee', ar: 'ضمان أول حصة', descEn: 'On / off for the company, a branch, a course or a group; decided by staff; hours to answer; where the money goes', descAr: 'تشغيل / قفل للشركة أو فرع أو كورس أو جروب؛ بإيد الموظف؛ ساعات الرد؛ الفلوس بترجع فين', href: '/dashboard/guarantee?tab=settings', perm: ['guarantee', 'update'] },
  { key: 'register', group: 'communication', en: 'Registration page', ar: 'صفحة التسجيل', descEn: 'Seat held until payment (working hours) and every sentence of the 3-step registration page, Arabic and English', descAr: 'حجز المكان لحد الدفع (ساعات عمل) وكل جمل صفحة التسجيل في 3 خطوات، عربي وإنجليزي', href: '/dashboard/register?tab=settings', perm: ['family_accounts', 'update'] },
  { key: 'crm', group: 'communication', en: 'Customer follow-up (CRM)', ar: 'متابعة العملاء (CRM)', descEn: 'First contact within N working hours, working days and hours, who gets new contacts (branch / type, in turn), bring old website requests in', descAr: 'أول تواصل خلال كام ساعة عمل، أيام وساعات العمل، مين بياخد العملاء الجداد (فرع / نوع، بالدور)، نقل طلبات الموقع القديمة', href: '/dashboard/crm?tab=settings', perm: ['crm', 'approve'] },
  { key: 'familyAccounts', group: 'communication', en: 'Family accounts', ar: 'حسابات العائلات', descEn: 'Website sign-up open, courses outside the age (lock / hide), e-mail check, password link days', descAr: 'التسجيل من الموقع، الكورسات بره السن (قفل / إخفاء)، تأكيد الإيميل، مدة لينك الباسورد', href: '/dashboard/family-accounts?tab=settings', roles: ADMINS, perm: ['family_accounts', 'update'] },
  { key: 'website', group: 'communication', en: 'Website', ar: 'الموقع', descEn: 'Every text of the public website in Arabic and English, what shows, contact details, numbers', descAr: 'كل كلام الموقع بالعربي والإنجليزي، اللي يظهر، بيانات التواصل، الأرقام', href: '/dashboard/website', perm: ['website', 'read'] },
  { key: 'message-templates', group: 'communication', en: 'Message templates', ar: 'قوالب الرسايل', descEn: 'E-mail / WhatsApp / bell templates in Arabic and English with variables; who said stop to offers', descAr: 'قوالب الإيميل والواتساب والإشعارات عربي وإنجليزي بمتغيرات، واللي قال وقّف العروض', href: '/dashboard/admin/message-templates', perm: ['message_templates', 'read'] },
  { key: 'notifications', group: 'communication', en: 'Notifications', ar: 'الإشعارات', descEn: 'Turn each notification on or off', descAr: 'تشغيل وقفل كل إشعار', href: '/dashboard/admin/notifications', roles: ADMINS },
  { key: 'announcements', group: 'communication', en: 'Announcements', ar: 'الإعلانات', descEn: 'Instructors may send to their groups, ask "I read it" by default (who needs approval = Permissions)', descAr: 'المدرب يبعت لجروباته، «لازم يأكّد إنه قرأ» افتراضيًا (مين محتاج موافقة = الصلاحيات)', href: '/dashboard/announcements?tab=settings', roles: ['SUPER_ADMIN', 'ADMIN'], perm: ['announcements', 'approve'] },
  { key: 'complaints', group: 'communication', en: 'Support & complaints', ar: 'الدعم والشكاوى', descEn: 'Request types, reply time and responsible person per type, students may send, auto-close after solved', descAr: 'أنواع الطلبات، ووقت الرد والمسؤول لكل نوع، والطالب يبعت، والقفل التلقائي بعد الحل', href: '/dashboard/complaints?tab=report', perm: ['complaints', 'export'] },
  { key: 'helpCenter', group: 'communication', en: 'Help page (FAQ)', ar: 'صفحة المساعدة (الأسئلة الشائعة)', descEn: 'Questions and answers families and students read before they send a request', descAr: 'الأسئلة والإجابات اللي العائلات والطلاب بيقروها قبل ما يبعتوا طلب', href: '/dashboard/help', perm: ['help_center', 'update'] },
  { key: 'community', group: 'communication', en: 'Safe community', ar: 'المجتمع الآمن', descEn: 'Open / closed, a student’s reply waits for the instructor, daily limits', descAr: 'مفتوح / مقفول، رد الطالب يستنى المدرب، الحدود في اليوم', href: '/dashboard/community?tab=settings', perm: ['community', 'approve'] },
  { key: 'autoTasks', group: 'company', en: 'Automatic tasks', ar: 'المهام التلقائية', descEn: 'The daily front-desk list and tasks from system events: on / off, for whom, hours, climbing when late', descAr: 'قايمة الاستقبال كل يوم ومهام أحداث السيستم: شغال / مقفول، لمين، كام ساعة، والتصعيد لما تتأخر', href: '/dashboard/work?tab=auto', perm: ['work_tasks', 'read'] },
  { key: 'educationStats', group: 'learning', en: 'Education statistics', ar: 'إحصائيات التعليم', descEn: 'How a student is counted excellent / normal / needs support: the weights of attendance, homework, quizzes and rating, and the limits', descAr: 'الطالب بيتحسب متميز / عادي / محتاج دعم إزاي: أوزان الحضور والواجبات والكويزات والتقييم، والحدود', href: '/dashboard/education?tab=settings', perm: ['education_stats', 'update'] },
  { key: 'learningFollowUp', group: 'learning', en: 'Learning follow-up', ar: 'متابعة التعلّم', descEn: 'Students who stop opening their lessons: the days to remind the student, tell the parent, give the secretary a task and tell the branch manager', descAr: 'الطلاب اللي بيبطّلوا يدخلوا دروسهم: أيام تذكير الطالب، ورسالة ولي الأمر، ومهمة السكرتيرة، ومدير الفرع', href: '/dashboard/learning-follow-up?tab=settings', perm: ['learning_followup', 'update'] },
  { key: 'buildPhotos', group: 'learning', en: '«Build it» photos', ar: 'صور «ابنيها على الكيت»', descEn: 'Who approves the build photos students send from lesson videos', descAr: 'مين يوافق على صور البنا اللي الطلاب بيبعتوها من فيديو الدرس', href: '/dashboard/assignments', perm: ['curriculum', 'read'] },

  // system & security
  { key: 'old-screens', group: 'system', en: 'Old screens', ar: 'الشاشات القديمة', descEn: 'The template screens that newer TechNova screens replaced (not in the menu any more; kept, not deleted)', descAr: 'شاشات القالب القديم اللي اتعمل بدالها شاشات TechNova (مبقتش في القايمة، موجودة ومتمسحتش)', href: '/dashboard/admin/old-screens', roles: SUPER },
  { key: 'appearance', group: 'system', en: 'Appearance', ar: 'المظهر', descEn: 'Light / dark and the dark-mode colours (for you)', descAr: 'فاتح / غامق وألوان الوضع الغامق (ليك أنت)', href: '/dashboard/settings#appearance' },
  { key: 'data', group: 'system', en: 'Import & Export', ar: 'الاستيراد والتصدير', descEn: 'Excel templates to add many rows, Excel / PDF exports, who imported / exported what', descAr: 'قوالب Excel لإضافة صفوف كتير، تصدير Excel / PDF، ومين استورد أو صدّر إيه', href: '/dashboard/data', perm: ['data_export', 'read'] },
  { key: 'data-health', group: 'system', en: 'Data health check', ar: 'فحص صحة البيانات', descEn: 'Students without a guardian, groups without an instructor or schedule, duplicates… with links to fix', descAr: 'طلاب من غير ولي أمر، جروبات من غير مدرب أو جدول، تكرار… ولينك يصلّح كل واحدة', href: '/dashboard/data-health', perm: ['audit_logs', 'read'] },
  { key: 'audit', group: 'system', en: 'Change log', ar: 'سجل التعديلات', descEn: 'Who added, changed or deleted what, and when (old → new value)', descAr: 'مين ضاف أو عدّل أو مسح إيه وإمتى (القديم ← الجديد)', href: '/dashboard/audit', perm: ['audit_logs', 'read'] },
  { key: 'access', group: 'system', en: 'Permissions — the easy way', ar: 'الصلاحيات بسهولة', descEn: 'Switch what a role or a job title may do; who can?; compare; change log; view as', descAr: 'قلّب يقدر يعمل إيه لكل دور أو مسمّى؛ مين يقدر؟؛ مقارنة؛ السجل؛ اتفرّج كأنه هو', href: '/dashboard/admin/access', roles: ['SUPER_ADMIN'] },
  { key: 'permissions', group: 'system', en: 'Permissions', ar: 'الصلاحيات', descEn: 'What each role can do (+ per person / per place)', descAr: 'كل دور يقدر يعمل إيه (+ لكل شخص / لكل مكان)', href: '/dashboard/admin/permissions', roles: SUPER },
  { key: 'temporary-permissions', group: 'system', en: 'Temporary permissions', ar: 'صلاحيات مؤقتة', descEn: 'Give a staff member an extra permission until a date (max 30 days); it ends by itself', descAr: 'إدي موظف صلاحية زيادة لحد تاريخ (30 يوم بالكتير)؛ بتخلص لوحدها', href: '/dashboard/admin/temporary-permissions', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'job-titles', group: 'system', en: 'Job titles', ar: 'المسمّيات الوظيفية', descEn: 'Titles on top of a base role (receptionist, curriculum supervisor…) with their own permissions', descAr: 'مسمّيات فوق الدور الأساسي (موظف استقبال، مشرف منهج…) بصلاحيات خاصة بيها', href: '/dashboard/admin/job-titles', roles: ['SUPER_ADMIN'] },
  { key: 'profitability', group: 'money', en: 'Profitability — how costs are split', ar: 'الربحية — توزيع المصاريف', descEn: 'Branch costs by room hours / income / students, company costs, head-office places, low-margin limit', descAr: 'مصاريف الفرع حسب ساعات القاعات أو الدخل أو الطلاب، مصاريف الشركة، أماكن الإدارة، حد الهامش', href: '/dashboard/profitability', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'accounts', group: 'system', en: 'Accounts & passwords', ar: 'الحسابات وكلمات السر', descEn: 'Staff accounts, places, reset passwords, personal permissions', descAr: 'حسابات الموظفين، أماكنهم، تغيير كلمة السر، صلاحيات شخصية', href: '/dashboard/admin/credential-management', roles: SUPER },
  { key: 'login-locks', group: 'system', en: 'Login locks', ar: 'قفل الدخول', descEn: 'Unlock accounts after wrong passwords', descAr: 'فتح الحسابات المقفولة بعد كلمة سر غلط', href: '/dashboard/admin/login-locks', roles: SUPER },
  { key: 'backups', group: 'system', en: 'Backups', ar: 'النسخ الاحتياطي', descEn: 'Daily backups and downloads', descAr: 'النسخ اليومية والتنزيل', href: '/dashboard/admin/backups', roles: SUPER },
  { key: 'wipe', group: 'system', en: 'Delete test data', ar: 'مسح بيانات التجربة', descEn: 'One-time cleanup before going live (backs up first)', descAr: 'تنضيف مرة واحدة قبل التشغيل (بياخد نسخة الأول)', href: '/dashboard/admin/wipe-test-data', roles: SUPER },
]

/** Cards a person may open (roles AND permission; the permission check is passed in so overrides apply). */
export function visibleCards<T extends { roles?: string[]; perm?: [Resource, Action] }>(cards: T[], role: string, can: (r: Resource, a: Action) => boolean): T[] {
  return cards.filter((c) => (!c.roles || c.roles.includes(role)) && (!c.perm || can(c.perm[0], c.perm[1])))
}

/** Search in the English / Arabic name and description (Arabic letters normalised a little). */
export function matchesCard(q: string, c: { en: string; ar: string; descEn: string; descAr: string }): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim()
  const n = norm(q)
  return !n || [c.en, c.ar, c.descEn, c.descAr].some((x) => norm(x).includes(n))
}
