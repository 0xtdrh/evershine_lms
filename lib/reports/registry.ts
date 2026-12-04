/**
 * 5-C reports centre (2026-10-17): EVERY report / export of TechNova, one card each, grouped
 * (app/dashboard/reports-center). Reports that live inside a page (complaints month, discounts, LMS analytics…)
 * are linked with `?tab=` (hooks/use-url-tab.ts). RULE (owner 2026-10-17): a new feature with a report or an
 * export adds its card here; tests/hub-registries.test.ts checks every card points at a real page.
 * Pure: no React, no Prisma. Shares visibleCards / matchesCard with the settings centre.
 */

import type { AcademicResource as Resource, Action } from '@/lib/rbac'

export type ReportGroup = 'students' | 'money' | 'staff' | 'learning' | 'partners' | 'communication'

export interface ReportCard {
  key: string
  group: ReportGroup
  en: string
  ar: string
  descEn: string
  descAr: string
  href: string
  /** what you can take out of it */
  formats?: ('excel' | 'pdf' | 'print')[]
  roles?: string[]
  perm?: [Resource, Action]
}

export const REPORT_GROUPS: { key: ReportGroup; en: string; ar: string }[] = [
  { key: 'students', en: 'Students & attendance', ar: 'الطلاب والحضور' },
  { key: 'money', en: 'Money', ar: 'الفلوس' },
  { key: 'staff', en: 'Instructors & staff', ar: 'المدربين والموظفين' },
  { key: 'learning', en: 'Learning', ar: 'التعليم' },
  { key: 'partners', en: 'Partners', ar: 'الشركاء' },
  { key: 'communication', en: 'Communication & families', ar: 'التواصل وأولياء الأمور' },
]

const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY']
const ADMINS = ['SUPER_ADMIN', 'ADMIN']

export const REPORT_CARDS: ReportCard[] = [
  // students & attendance
  { key: 'registration', group: 'students', en: 'Registration report', ar: 'تقرير التسجيل', descEn: 'Where people stop in the 3 steps, bookings by source, forms, tests, gift course, guarantee, CRM speed', descAr: 'الناس بتقف فين في الـ 3 خطوات، الحجوزات حسب المصدر، الفورمات، الاختبارات، الكورس الهدية، الضمان، سرعة متابعة العملاء', href: '/dashboard/reports/registration', formats: [], perm: ['crm', 'read'] },
  { key: 'guarantee', group: 'students', en: 'First-session guarantee', ar: 'ضمان أول حصة', descEn: 'How families felt after the first session: happy / need a change / not happy, refunds', descAr: 'العائلات حسّت بإيه بعد أول حصة: مبسوطين / محتاجين تغيير / مش مبسوطين، والاستردادات', href: '/dashboard/guarantee', formats: [], perm: ['guarantee', 'read'] },
  { key: 'familyHealth', group: 'students', en: 'Family health (at risk)', ar: 'صحة العائلات (في خطر)', descEn: 'Families learning now scored by attendance, late money, complaints, ratings and renewal answers; families to bring back; ambassadors', descAr: 'العائلات اللي بتتعلم دلوقتي بدرجة من الحضور والفلوس المتأخرة والشكاوى والتقييم ورد التجديد، واللي نرجّعهم، والسفراء', href: '/dashboard/crm?tab=risk', formats: [], perm: ['crm', 'read'] },
  { key: 'crmDeals', group: 'money', en: 'Deals and expected income', ar: 'الصفقات والدخل المتوقع', descEn: 'Open deals of schools and companies by stage, value and the income expected from their chance', descAr: 'صفقات المدارس والشركات المفتوحة بالمرحلة والقيمة والدخل المتوقع حسب الفرصة', href: '/dashboard/crm?tab=deals', formats: [], perm: ['crm', 'read'] },
  { key: 'attendance', group: 'students', en: 'Attendance report', ar: 'تقرير الحضور', descEn: 'Attendance per group, student and month', descAr: 'الحضور لكل جروب وطالب وشهر', href: '/dashboard/reports/attendance', formats: ['excel', 'print'], roles: OFFICE },
  { key: 'students', group: 'students', en: 'Students list', ar: 'قايمة الطلاب', descEn: 'All students with filters, to Excel', descAr: 'كل الطلاب بالفلاتر، وتصدير Excel', href: '/dashboard/students', formats: ['excel'], roles: [...OFFICE, 'ACCOUNTANT'], perm: ['students', 'read'] },
  { key: 'student-reports', group: 'students', en: 'Student monthly / level reports', ar: 'تقارير الطالب الشهرية والمستوى', descEn: 'Open a student → Reports (printable, sent to parents)', descAr: 'افتح الطالب ← التقارير (بتتطبع وبتتبعت لولي الأمر)', href: '/dashboard/students', formats: ['print'], roles: [...OFFICE, 'ACCOUNTANT'], perm: ['students', 'read'] },
  { key: 'admissions', group: 'students', en: 'Admissions & leads', ar: 'طلبات التسجيل والعملاء المحتملين', descEn: 'New applications and website leads, to Excel', descAr: 'طلبات التسجيل وعملاء الموقع، وتصدير Excel', href: '/dashboard/leads', formats: ['excel'], roles: [...OFFICE, 'MARKETING'], perm: ['admissions', 'read'] },
  { key: 'forms', group: 'students', en: 'Forms: answers and numbers', ar: 'الفورمات: الردود والأرقام', descEn: 'Every form: answers, where they came from, where people stop, choice counts — to Excel', descAr: 'كل فورم: الردود وجت منين والناس بتقف فين وعدد كل اختيار — وتصدير Excel', href: '/dashboard/forms', formats: ['excel'], perm: ['forms', 'read'] },
  { key: 'waiting-list', group: 'students', en: 'Waiting list', ar: 'قايمة الانتظار', descEn: 'Who is waiting for which level / group, who finished and did not continue', descAr: 'مين مستني أنهي مستوى / جروب، ومين خلّص ومكمّلش', href: '/dashboard/waiting-list', roles: OFFICE, perm: ['waiting_list', 'read'] },
  { key: 'schools', group: 'students', en: 'Students by school', ar: 'الطلاب حسب المدرسة', descEn: 'Which schools our students come from, by branch, new students per month, schools with nobody yet', descAr: 'الطلاب جايين من أنهي مدارس، حسب الفرع، الجداد كل شهر، والمدارس اللي مفيش منها حد', href: '/dashboard/schools?tab=stats', roles: [...OFFICE, 'MARKETING'], perm: ['students', 'read'] },
  { key: 'studentRequests', group: 'students', en: 'Frozen, stopped and came back', ar: 'المتجمّدين والموقّفين واللي رجعوا', descEn: 'Shares of frozen / stopped students, how many came back, and the reasons', descAr: 'نسبة المتجمّدين والموقّفين، وكام واحد رجع، والأسباب', href: '/dashboard/student-requests?tab=report', roles: [...OFFICE, 'ACCOUNTANT'], perm: ['student_requests', 'read'] },
  { key: 'renewals', group: 'students', en: 'Renewals & churn', ar: 'التجديد وأسباب الترك', descEn: 'Who continues next month and why students leave', descAr: 'مين مكمّل الشهر الجاي وليه الطلاب بتمشي', href: '/dashboard/renewals', roles: [...OFFICE, 'ACCOUNTANT'], perm: ['renewals', 'read'] },
  { key: 'excuses', group: 'students', en: 'Absence excuses', ar: 'أعذار الغياب', descEn: 'Excuses sent by parents and what was decided', descAr: 'الأعذار اللي أولياء الأمور بعتوها واتعمل فيها إيه', href: '/dashboard/absence-excuses', roles: [...OFFICE, 'ACCOUNTANT', 'TEACHER'], perm: ['absence_excuses', 'read'] },
  { key: 'birthdays', group: 'students', en: 'Birthdays', ar: 'أعياد الميلاد', descEn: 'Birthdays today and this month', descAr: 'أعياد الميلاد النهارده والشهر ده', href: '/dashboard/birthdays', perm: ['birthdays', 'read'] },

  // money
  { key: 'website-visitors', group: 'students', en: 'Website visitors', ar: 'زوار الموقع', descEn: 'Visits, where they came from, time, device, city, cards and forms, requests by source', descAr: 'الزيارات وجايين منين والوقت والجهاز والمدينة والكروت والفورمات والطلبات حسب المصدر', href: '/dashboard/website-visitors', roles: ['SUPER_ADMIN', 'ADMIN', 'MARKETING'], perm: ['website', 'read'] },
  { key: 'owner-board', group: 'money', en: 'Owner board', ar: 'لوحة المالك', descEn: 'The 10 numbers that matter on one phone screen: target, change since last month, red ones first', descAr: 'أهم 10 أرقام في شاشة موبايل واحدة: الهدف، والمقارنة بالشهر اللي فات، والأحمر يتفتح بضغطة', href: '/dashboard/owner-board', perm: ['business_growth', 'read'] },
  { key: 'education-stats', group: 'learning', en: 'Education statistics', ar: 'إحصائيات التعليم', descEn: 'Excellent / normal / needs support, who needs support and why, groups / branches / instructors compared, levels passed', descAr: 'متميز / عادي / محتاج دعم، مين محتاج دعم وليه، مقارنة الجروبات والفروع والمدربين، نسبة النجاح', href: '/dashboard/education', perm: ['education_stats', 'read'] },
  { key: 'student-rankings', group: 'learning', en: 'Student rankings (team only)', ar: 'ترتيب الطلاب (للفريق بس)', descEn: 'Top, need help, most improved, came back strong, one part, streak, stamps, star of the month per branch', descAr: 'الأشطر، المحتاجين مساعدة، الأكثر تحسنًا، رجعوا أقوى، جزء واحد، أطول حضور، الأختام، نجم الشهر لكل فرع', href: '/dashboard/education?tab=rank', perm: ['education_stats', 'read'] },
  { key: 'team-rankings', group: 'staff', en: 'Team rankings + honour board', ar: 'ترتيب الفريق ولوحة التكريم', descEn: 'Instructors, staff and branches of the last month on several numbers; employee / instructor / branch of the month', descAr: 'المدربين والموظفين والفروع في آخر شهر على كذا رقم؛ موظف / مدرب / فرع الشهر', href: '/dashboard/team-rankings', perm: ['team_rankings', 'read'] },
  { key: 'live-lessons', group: 'learning', en: 'Live lessons', ar: 'الحصص المباشرة', descEn: 'The last 30 days: who joined, attendance saved, how long, the instructor’s opinion', descAr: 'آخر 30 يوم: مين دخل، الحضور اتحفظ، المدة، ورأي المدرب', href: '/dashboard/live', perm: ['learning_followup', 'approve'] },
  { key: 'learning-exits', group: 'learning', en: 'Where students stop (lessons & videos)', ar: 'الطلاب بيقفوا فين (الدروس والفيديوهات)', descEn: 'Per level: who opened and finished each lesson, the part of a lesson where many stop, a video minute by minute', descAr: 'لكل مستوى: مين فتح وخلّص كل درس، والجزء اللي طلاب كتير بيقفوا عنده، والفيديو دقيقة بدقيقة', href: '/dashboard/learning-follow-up?tab=exits', perm: ['learning_followup', 'approve'] },
  { key: 'quiet-students', group: 'students', en: 'Students who stopped opening lessons', ar: 'الطلاب اللي بطّلوا يدخلوا الدروس', descEn: 'Students with lessons who did not open the platform for days, and the follow-up step each one is at', descAr: 'الطلاب اللي عندهم دروس ومادخلوش المنصة من أيام، وكل واحد في أنهي خطوة متابعة', href: '/dashboard/learning-follow-up', perm: ['learning_followup', 'read'] },
  { key: 'tasks-report', group: 'money', en: 'Team tasks report', ar: 'تقرير مهام الفريق', descEn: 'Each person’s tasks done on time, and why we are late (by kind and branch)', descAr: 'مهام كل موظف في معادها، وليه بنتأخر (حسب النوع والفرع)', href: '/dashboard/work?tab=report', perm: ['work_tasks', 'read'] },
  { key: 'business-growth', group: 'money', en: 'Business growth', ar: 'تطور البزنس', descEn: 'The company month by month: money, students, continuation, marketing, quality, comparisons, targets', descAr: 'الشركة شهر بشهر: الفلوس والطلاب والاستمرار والتسويق والجودة والمقارنات والأهداف', href: '/dashboard/business-growth', formats: ['excel', 'print'], roles: MANAGERS, perm: ['business_growth', 'read'] },
  { key: 'financial', group: 'money', en: 'Financial reports (profit & loss)', ar: 'التقارير المالية (الأرباح والخسائر)', descEn: 'Income, refunds, expenses and profit per month / place', descAr: 'الدخل والاسترداد والمصاريف والربح لكل شهر / مكان', href: '/dashboard/accountant/reports', formats: ['excel', 'print'], roles: [...MANAGERS, 'ACCOUNTANT'], perm: ['financial_reports', 'read'] },
  { key: 'groups-financials', group: 'money', en: 'Groups financials', ar: 'ماليات الجروبات', descEn: 'Collected, unpaid and instructor pay per group', descAr: 'المحصّل والمتبقي وأجر المدرب لكل جروب', href: '/dashboard/reports/groups-financials', roles: MANAGERS },
  { key: 'defaulters', group: 'money', en: 'Unpaid & paid invoices', ar: 'الفواتير المتأخرة والمدفوعة', descEn: 'Who has not paid, who paid — to Excel', descAr: 'مين مدفعش ومين دفع — تصدير Excel', href: '/dashboard/accountant/fees', formats: ['excel'], perm: ['fee_collection', 'export'] },
  { key: 'discounts', group: 'money', en: 'Discounts report', ar: 'تقرير الخصومات', descEn: 'Discounts given by type, branch and month', descAr: 'الخصومات حسب النوع والفرع والشهر', href: '/dashboard/discounts?tab=report', perm: ['discounts', 'read'] },
  { key: 'refunds', group: 'money', en: 'Refunds', ar: 'الاسترداد', descEn: 'All refunds, cash or wallet, and who approved', descAr: 'كل عمليات الاسترداد، كاش ولا محفظة، ومين وافق', href: '/dashboard/refunds?tab=all', perm: ['refunds', 'read'] },
  { key: 'wallet', group: 'money', en: 'Wallet top-ups & withdrawals', ar: 'شحن وسحب المحفظة', descEn: 'Receipts to check, withdrawals, student statements', descAr: 'إيصالات للمراجعة، طلبات السحب، كشف حساب الطالب', href: '/dashboard/wallet?tab=withdrawals', perm: ['wallet', 'read'] },
  { key: 'month-report', group: 'money', en: 'Monthly financial report', ar: 'التقرير المالي الشهري', descEn: 'One month for the company or a branch: income, refunds, expenses, salaries, profit, what is still owed, wallets, balances — frozen when the month is closed', descAr: 'شهر كامل للشركة أو لفرع: الإيراد والمرتجعات والمصاريف والمرتبات والربح، والمستحق، والمحافظ، والأرصدة — بيتحفظ لما الشهر يتقفل', href: '/dashboard/month-close', formats: ['excel', 'pdf', 'print'], perm: ['month_close', 'read'] },
  { key: 'video-watch', group: 'students', en: 'Unusual video watching', ar: 'مشاهدة الفيديو غير العادية', descEn: 'Students with many refused devices, networks or key requests', descAr: 'طلاب عندهم أجهزة مرفوضة أو شبكات أو طلبات مفتاح كتير', href: '/dashboard/videos?tab=watch', perm: ['video_protection', 'read'] },
  { key: 'recorded', group: 'students', en: 'Recorded courses', ar: 'الكورسات المسجلة', descEn: 'Who is enrolled: access, progress, exam and certificate', descAr: 'مين مسجل: الاشتراك والتقدّم والامتحان والشهادة', href: '/dashboard/recorded', perm: ['recorded_courses', 'read'] },
  { key: 'one-to-one', group: 'students', en: 'One-to-One', ar: 'One-to-One', descEn: 'Every One-to-One: student, instructor, weekly time, plan and sessions left', descAr: 'كل One-to-One: الطالب والمدرب والميعاد والنظام والحصص الباقية', href: '/dashboard/one-to-one', perm: ['one_to_one', 'read'] },
  { key: 'rooms', group: 'students', en: 'Room usage', ar: 'إشغال القاعات', descEn: 'Every room of a branch or partner place by weekday, the groups in it and hours booked per week', descAr: 'كل قاعة في الفرع أو مكان الشريك على أيام الأسبوع، والجروبات فيها وعدد الساعات المحجوزة', href: '/reports/rooms', formats: ['print'], perm: ['class_sections', 'read'] },
  { key: 'treasury', group: 'money', en: 'Accounts & cash boxes', ar: 'الحسابات والخزن', descEn: 'Balance of every account, every movement in and out, transfers and daily counts', descAr: 'رصيد كل حساب، وكل حركة دخلت أو خرجت، والتحويلات والجرد اليومي', href: '/dashboard/treasury', formats: ['excel', 'pdf'], perm: ['treasury', 'read'] },
  { key: 'usage', group: 'communication', en: 'Usage (who opens TechNova)', ar: 'الاستخدام (مين بيفتح TechNova)', descEn: 'Visits, sign-ins and time for students, parents, instructors and staff — and who never opens it', descAr: 'الزيارات وتسجيل الدخول والوقت للطلاب وأولياء الأمور والمدربين والموظفين — ومين مابيفتحش خالص', href: '/dashboard/usage', perm: ['audit_logs', 'read'] },
  { key: 'audit', group: 'communication', en: 'Change log', ar: 'سجل التعديلات', descEn: 'Who added, changed or deleted what, and when', descAr: 'مين ضاف أو عدّل أو مسح إيه وإمتى', href: '/dashboard/audit', perm: ['audit_logs', 'read'] },
  { key: 'cash-day', group: 'money', en: 'Daily cash-close sheet', ar: 'كشف إقفال اليوم', descEn: 'Each cash box / account on a day: opening, every movement in and out, what should be there, the count, who counted and approved', descAr: 'كل خزنة أو حساب في يوم: رصيد أول اليوم، وكل اللي دخل وخرج، والمفروض يكون كام، والجرد، ومين جرد ومين وافق', href: '/reports/cash-day', formats: ['excel', 'print'], perm: ['treasury', 'read'] },
  { key: 'cashflow', group: 'money', en: 'Cash flow & next month forecast', ar: 'التدفق النقدي وتوقع الشهر الجاي', descEn: 'Money in / out every month, and whether the next 30 days are covered', descAr: 'الفلوس اللي دخلت وخرجت كل شهر، وهل الـ 30 يوم الجايين متغطيين', href: '/dashboard/treasury?tab=cashflow', formats: ['print'], perm: ['treasury', 'approve'] },
  { key: 'where-money', group: 'money', en: 'Where every pound went', ar: 'كل جنيه راح فين', descEn: 'Where the money came from and went (expenses per category, salaries, refunds…), and what is free to use', descAr: 'الفلوس جت منين وراحت فين (المصاريف لكل بند، المرتبات، الاسترداد…)، والمتاح فعلاً', href: '/dashboard/treasury?tab=where', formats: ['print'], perm: ['treasury', 'approve'] },
  { key: 'bank-reconcile', group: 'money', en: 'Bank reconciliation', ar: 'مطابقة كشف البنك', descEn: 'Upload the bank statement and match it with the system', descAr: 'ارفع كشف البنك وطابقه مع السيستم', href: '/dashboard/treasury?tab=reconcile', perm: ['treasury', 'approve'] },
  { key: 'budget', group: 'money', en: 'Budget vs actual', ar: 'الميزانية مقابل الفعلي', descEn: 'What was spent per category against the monthly budget', descAr: 'اللي اتصرف في كل بند مقابل الميزانية الشهرية', href: '/dashboard/treasury?tab=budget', perm: ['expenses', 'read'] },
  { key: 'expenses', group: 'money', en: 'Expenses', ar: 'المصاريف', descEn: 'Running costs per category and month, to Excel', descAr: 'مصاريف التشغيل لكل بند وشهر، وتصدير Excel', href: '/dashboard/accountant/expenses', formats: ['excel'], perm: ['expenses', 'read'] },

  // instructors & staff
  { key: 'instructor-performance', group: 'staff', en: 'Instructor performance', ar: 'أداء المدربين', descEn: 'Attendance, results, ratings and reports of each instructor', descAr: 'حضور ونتايج وتقييمات وتقارير كل مدرب', href: '/dashboard/teacher-performance', roles: MANAGERS },
  { key: 'substitutes', group: 'staff', en: 'Substitute pay', ar: 'حساب البدلاء', descEn: 'Bonus for substitutes, deduction for absent instructors', descAr: 'مكافأة البديل والخصم من المدرب الغايب', href: '/dashboard/reports/substitute-reconciliation', roles: [...MANAGERS, 'ACCOUNTANT'] },
  { key: 'salaries', group: 'staff', en: 'Staff salaries', ar: 'مرتبات الموظفين', descEn: 'Salary slips and instructor group pay', descAr: 'قسايم المرتبات وأجر المدربين من الجروبات', href: '/dashboard/salaries', formats: ['print'], roles: [...MANAGERS, 'ACCOUNTANT'], perm: ['salaries', 'read'] },
  { key: 'teacher-pay-statement', group: 'staff', en: 'Instructor pay statement', ar: 'كشف أجر المدرب', descEn: 'One month, session by session and each student share (the instructor share only), bonuses and deductions — for one group, a place or all groups; issue the slip from it', descAr: 'شهر كامل حصة بحصة ونصيب المدرب من كل طالب، والإضافات والخصومات — لجروب أو فرع أو كل الجروبات، وتطلع منه القسيمة', href: '/dashboard/accountant/salary-slips', formats: ['excel', 'print'], roles: [...MANAGERS, 'ACCOUNTANT'], perm: ['salaries', 'read'] },
  { key: 'staff', group: 'staff', en: 'Instructors & staff list', ar: 'قايمة المدربين والموظفين', descEn: 'All instructors and staff with their places', descAr: 'كل المدربين والموظفين وأماكنهم', href: '/dashboard/teachers', roles: OFFICE, perm: ['teachers', 'read'] },

  // learning
  { key: 'lms-analytics', group: 'learning', en: 'Learning analytics', ar: 'تحليلات التعليم', descEn: 'Lessons opened, homework, quizzes, weak groups, hardest questions', descAr: 'الدروس المفتوحة والواجبات والكويزات والجروبات الضعيفة وأصعب الأسئلة', href: '/dashboard/lms', roles: [...MANAGERS, 'TEACHER'], perm: ['curriculum', 'read'] },
  { key: 'id-cards', group: 'students', en: 'ID cards', ar: 'الكارنيهات', descEn: 'Print student / staff cards on A4; each card shows when it was issued, replaced and printed', descAr: 'طباعة كارنيهات الطلاب والموظفين على A4؛ وكل كارنيه بيوضح اتعمل وبدل فاقد واتطبع إمتى', href: '/dashboard/cards', formats: ['print'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: ['documents', 'read'] },
  { key: 'level-results', group: 'learning', en: 'Level results', ar: 'نتائج المستوى', descEn: 'Scores, pass / fail and certificates per group', descAr: 'الدرجات والنجاح والرسوب والشهادات لكل جروب', href: '/dashboard/teacher/level-results', formats: ['excel'], roles: MANAGERS, perm: ['grading_engine', 'read'] },
  { key: 'session-reports', group: 'learning', en: 'Session reports', ar: 'تقارير الحصص', descEn: 'What was done in each session, sent to families', descAr: 'اتعمل إيه في كل حصة، واتبعت لأولياء الأمور', href: '/dashboard/session-reports', formats: ['print'], roles: OFFICE, perm: ['session_reports', 'read'] },

  // partners
  { key: 'partners', group: 'partners', en: 'Partners overview & balances', ar: 'ملخص الشركاء والأرصدة', descEn: 'Each partner: places, students, balance; statements to Excel', descAr: 'كل شريك: أماكنه وطلابه ورصيده، وكشوف الحساب Excel', href: '/dashboard/partners', formats: ['excel', 'print'], roles: ADMINS, perm: ['partners', 'read'] },

  // communication & families
  { key: 'announcements', group: 'communication', en: 'Announcements reach', ar: 'وصول الإعلانات', descEn: 'Who received, read and confirmed each announcement', descAr: 'مين وصله كل إعلان ومين قراه ومين أكّد', href: '/dashboard/announcements?tab=sent', perm: ['announcements', 'create'] },
  { key: 'complaints', group: 'communication', en: 'Support & complaints month report', ar: 'تقرير الدعم والشكاوى الشهري', descEn: 'By type, topic, branch; first reply time, time to solve, solved from the first time; help-page answers', descAr: 'حسب النوع والموضوع والفرع، ووقت أول رد، ووقت الحل، واللي اتحلّ من أول مرة، وصفحة المساعدة', href: '/dashboard/complaints?tab=report', perm: ['complaints', 'export'] },
  { key: 'ratings', group: 'communication', en: 'Ratings', ar: 'التقييمات', descEn: 'What parents think of sessions, instructors and TechNova (NPS)', descAr: 'رأي أولياء الأمور في الحصص والمدربين وTechNova', href: '/dashboard/ratings', perm: ['ratings', 'read'] },
  { key: 'referrals', group: 'communication', en: 'Referrals', ar: 'الإحالات', descEn: 'Who referred whom, top referrers, rewards', descAr: 'مين جاب مين، وأكتر ناس جابوا طلاب، والمكافآت', href: '/dashboard/referrals', perm: ['referrals', 'read'] },
  { key: 'data-log', group: 'communication', en: 'Import & export log', ar: 'سجل الاستيراد والتصدير', descEn: 'Who imported or exported which table, and how many rows', descAr: 'مين استورد أو صدّر أنهي جدول، وكام سطر', href: '/dashboard/data', formats: ['excel', 'pdf'], perm: ['data_export', 'read'] },
  { key: 'follow-ups', group: 'communication', en: 'Contact log & follow-ups', ar: 'سجل التواصل والمتابعات', descEn: 'Calls and messages with parents, follow-ups due', descAr: 'المكالمات والرسايل مع أولياء الأمور، والمتابعات المطلوبة', href: '/dashboard/follow-ups', perm: ['contact_logs', 'read'] },
]
