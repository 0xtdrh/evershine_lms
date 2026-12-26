/**
 * 5-C "Your work today" (2026-10-17): every job someone may have to do today, ONE list for all roles.
 * Each task is shown to a person only when (roles match AND the permission is allowed) AND its count > 0; counts are
 * limited to the person's places (M0). Counting lives in lib/today/server.ts (a counter per key — TypeScript makes
 * sure every task here has one). RULE (owner 2026-10-17): a new feature where someone must act adds its task here.
 * Pure: no React, no Prisma (tested in tests/hub-registries.test.ts).
 */

import { collectionHref } from '@/lib/navigation/collection'
import type { AcademicResource as Resource, Action } from '@/lib/rbac'

export const TASK_KEYS = [
  // office / managers
  'admissions', 'printsBad', 'guideAlerts', 'lessonsNoPlan', 'lessonAdditions', 'lessonQuestions', 'gamesToReview', 'weeklyCheckin', 'weeklyStuck', 'meetingReady', 'courseWords', 'packageTasks', 'packageMoves', 'makeupsToMark', 'whatsappManual', 'whatsappReplies', 'crmLate', 'crmMine', 'crmTasks', 'crmAtRisk', 'crmOffersAnswered', 'schoolsToMove', 'guaranteeToDecide', 'trialsToFill', 'trialsToSend', 'trialsNoTeacher', 'communityToReview', 'workMine', 'workTeamLate', 'staffContractsEnding', 'accessReviewDue', 'backupCheckDue', 'certificatesToApprove', 'deskFixList', 'buildPhotos', 'pickupWaiting', 'idCardsToDo', 'leads', 'formAnswers', 'formAnswersMine', 'familiesNoChild', 'studentsAwaitingPayment', 'groupsBelowMinimum', 'groupsAtRisk', 'groupsLosing', 'branchExpensesMissing', 'gatheringsDue', 'periodTimesMissing', 'invLowStock', 'invRentAsks', 'invUnitsToFix', 'invMaintenance', 'invOverdue', 'invCountsToApprove', 'invCountDue', 'invGroupsShort', 'invBagTomorrow', 'recordedNotWatching', 'bookingsToReview', 'bookingsUnpaid', 'eventsUnpaid', 'eventsToClose', 'eventParties', 'eventIncidents', 'incidentsOpen', 'sessionPhotos', 'eventBoxes', 'eventGuestsHot', 'eventGuestsToSend', 'eventSeason', 'eventPartnerAsks', 'followUps', 'proofs', 'topUps', 'withdrawals', 'refunds', 'paymentVoids', 'reportsNotRated', 'discounts', 'excuses',
  'complaintsLate', 'complaintsMine', 'absenceRequests', 'noSubstitute', 'leaves', 'missingAttendance',
  'groupsToAdvance', 'renewalsUnanswered', 'oneToOneRequests', 'oneToOneEvents', 'oneToOneNoTeacher', 'recordedEnding', 'videoSuspicious', 'waitingReady', 'waitingCalls', 'waitingList', 'overdueInvoices', 'lessonsLocked', 'lateInstallments', 'birthdays',
  // partners / learning
  'partnerStatements', 'partnerContracts', 'partnersAsleep', 'partnersNotReady', 'partnerObjections', 'partnerProofs', 'partnersLongLate', 'partnerRequests', 'partnerIssues', 'partnerCollections', 'partnerLeads', 'partnerWaitingGroups', 'partnersAtRisk', 'partnerRenewals', 'curriculumReview', 'announcementsToApprove', 'announcementsToConfirm',
  'payrollToDecide', 'payrollReady', 'needInstructor', 'candidatesDue', 'visitsToWrite', 'exitsOpen', 'boxDiffsToDecide', 'cashCountsToApprove', 'expensesToApprove', 'transfersToApprove', 'cashBoxesNotCounted', 'moneyNotPlaced', 'budgetOver', 'cashForecastLow', 'bankNotReconciled', 'monthNotClosed', 'sessionsWithoutRoom', 'systemErrors', 'studentRequests', 'stopsToConfirm', 'discountsToApprove', 'studentRequestsApproval', 'studentMerges',
  // instructors
  'mySessionsToday', 'myMissingAttendance', 'novaNoStar', 'novaClaims', 'novaToHand', 'homeworkToGrade', 'substituteRequests', 'oneToOneOffers',
] as const
export type TaskKey = (typeof TASK_KEYS)[number]

export interface TaskDef {
  key: TaskKey
  en: string
  ar: string
  href: string
  /** red = should be done today; normal = good to know */
  urgent?: boolean
  roles?: string[]
  perm?: [Resource, Action]
}

const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY']
const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
const STAFF = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING']

export const TASKS: TaskDef[] = [
  { key: 'crmLate', en: 'Contacts nobody called in time', ar: 'عملاء ماحدش كلّمهم في المعاد', href: '/dashboard/crm?late=1', urgent: true, perm: ['crm', 'approve'] },
  { key: 'crmMine', en: 'New contacts given to you — call them', ar: 'عملاء جداد متوزّعين عليك — كلّمهم', href: '/dashboard/crm?owner=me', urgent: true, perm: ['crm', 'update'] },
  // S1727: the schools board — a school whose next step is urgent (first call, answer the offer, sign, open the first group)
  { key: 'schoolsToMove', en: 'Schools that need a step from you', ar: 'مدارس محتاجة حركة منك', href: '/dashboard/schools/board?need=URGENT', perm: ['crm', 'update'], roles: [...MANAGERS, 'MARKETING'] },
  { key: 'crmTasks', en: 'Customer tasks due', ar: 'مهام عملاء مطلوبة', href: '/dashboard/crm?owner=me', urgent: false, perm: ['crm', 'update'] },
  { key: 'trialsToFill', en: 'Trial lessons: answer the 3 questions', ar: 'حصص تجريبية: جاوب الـ 3 أسئلة', href: '/dashboard/trials?status=BOOKED', urgent: true, perm: ['trial_lessons', 'read'] },
  { key: 'trialsToSend', en: 'Trial reports ready — send them to the families', ar: 'تقارير حصص تجريبية جاهزة — ابعتها للأهل', href: '/dashboard/trials?status=TO_SEND', urgent: true, perm: ['trial_lessons', 'update'] },
  { key: 'trialsNoTeacher', en: 'Trial lessons with no instructor yet', ar: 'حصص تجريبية من غير مدرب — حدد المدرب', href: '/dashboard/trials?status=NO_TEACHER', urgent: true, perm: ['trial_lessons', 'update'] },
  { key: 'guaranteeToDecide', en: 'Not happy after the first session — decide the refund', ar: 'مش مبسوطين بعد أول حصة — قرّر الاسترداد', href: '/dashboard/guarantee', urgent: true, perm: ['guarantee', 'approve'] },
  { key: 'communityToReview', en: 'Community: what students wrote, to review', ar: 'المجتمع: كتابة طلاب مستنية مراجعتك', href: '/dashboard/community?tab=review', perm: ['community', 'update'] },
  { key: 'workMine', en: 'Your tasks for today (and late ones)', ar: 'مهامك النهارده (والمتأخرة)', href: '/dashboard/work' },
  { key: 'workTeamLate', en: 'Late tasks of your team', ar: 'مهام متأخرة عند فريقك', href: '/dashboard/work?tab=team', urgent: true, perm: ['work_tasks', 'read'] },
  { key: 'staffContractsEnding', en: 'Staff contracts / probation ending soon', ar: 'عقود أو فترات اختبار موظفين قرّبت تخلص', href: '/dashboard/staff', urgent: true, perm: ['users', 'read'] },
  { key: 'accessReviewDue', en: 'The 3-monthly permissions review is due', ar: 'ميعاد مراجعة الصلاحيات (كل 3 شهور)', href: '/dashboard/admin/access?tab=review', roles: ['SUPER_ADMIN'] },
  { key: 'whatsappManual', en: 'WhatsApp messages to send by hand (limit reached / failed)', ar: 'رسايل واتساب تتبعت بإيدك (الحد خلص / فشلت)', href: '/dashboard/whatsapp?tab=manual', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: ['bulk_messages', 'read'] },
  { key: 'whatsappReplies', en: 'Family replies on WhatsApp', ar: 'ردود أهالي على الواتساب', href: '/dashboard/whatsapp?tab=inbox', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: ['bulk_messages', 'read'] },
  { key: 'deskFixList', en: 'Data to fix this week (missing parent, wrong phone, two groups…)', ar: 'بيانات محتاجة تتصلّح الأسبوع ده (ولي أمر ناقص، تليفون غلط، جروبين…)', href: '/dashboard/data-health?desk=1', roles: ['SECRETARY'], perm: ['students', 'update'] },
  { key: 'certificatesToApprove', en: 'Certificates waiting for your approval', ar: 'شهادات مستنية موافقتك', href: '/dashboard/certificates/manage?tab=approve', urgent: false, perm: ['certificates', 'approve'] },
  { key: 'backupCheckDue', en: 'The backup needs a look: last night’s copy or its weekly restore test', ar: 'النسخة الاحتياطية محتاجة نظرة: نسخة امبارح أو اختبار الرجوع الأسبوعي', href: '/dashboard/admin/backups', roles: ['SUPER_ADMIN'] },
  { key: 'pickupWaiting', en: 'Children waiting to be collected after the session', ar: 'أطفال مستنيين حد يستلمهم بعد الحصة', href: '/dashboard/pickup', urgent: true, perm: ['attendance', 'create'] },
  { key: 'idCardsToDo', en: 'ID cards: photos from families to check + lost cards to print', ar: 'كارنيهات: صور من العائلات تتراجع + كارنيهات ضايعة تتطبع', href: '/dashboard/cards?tab=todo', urgent: false, perm: ['documents', 'create'] },
  { key: 'buildPhotos', en: '«Build it» photos to check', ar: 'صور «ابنيها» مستنية موافقتك', href: '/dashboard/assignments#build-photos' },
  { key: 'crmAtRisk', en: 'Families at risk of leaving', ar: 'عائلات في خطر نخسرها', href: '/dashboard/crm?tab=risk', urgent: false, perm: ['crm', 'approve'] },
  { key: 'crmOffersAnswered', en: 'Price offers answered — follow up', ar: 'عروض أسعار اترد عليها — كمّل', href: '/dashboard/crm?tab=deals', urgent: true, perm: ['crm', 'update'] },
  { key: 'formAnswers', en: 'New form answers to handle', ar: 'ردود جديدة على الفورمات', href: '/dashboard/forms', urgent: false, perm: ['forms', 'update'] },
  { key: 'formAnswersMine', en: 'Form answers given to you', ar: 'ردود فورمات متوزّعة عليك', href: '/dashboard/forms', urgent: true, perm: ['forms', 'update'] },
  { key: 'studentMerges', en: 'Duplicate students to merge (waiting for you)', ar: 'طلبات دمج طلاب مكررين مستنية موافقتك', href: '/dashboard/student-merge?tab=requests', urgent: false, perm: ['student_merge', 'approve'] },
  { key: 'studentRequests', en: 'Freeze / stop / change requests to answer', ar: 'طلبات تجميد / إيقاف / تغيير مستنية رد', href: '/dashboard/student-requests', urgent: true, perm: ['student_requests', 'update'] },
  { key: 'discountsToApprove', en: 'Big discounts on invoices waiting for you', ar: 'خصومات كبيرة على فواتير مستنية موافقتك', href: '/dashboard/approvals', urgent: true, roles: MANAGERS },
  { key: 'stopsToConfirm', en: 'A student file the front desk wrote on: confirm it', ar: 'ملف طالب السكرتارية سجّلت فيه: أكّده', href: '/dashboard/student-requests', urgent: true, roles: MANAGERS },
  { key: 'studentRequestsApproval', en: 'Requests waiting for a manager (money or an exception)', ar: 'طلبات مستنية موافقة المدير (فلوس أو استثناء)', href: '/dashboard/student-requests', urgent: true, perm: ['student_requests', 'approve'] },
  { key: 'printsBad', en: 'A printed paper came out wrong', ar: 'ورقة مطبوعة طلع فيها غلط', href: '/dashboard/prints', urgent: false, perm: ['platform_settings', 'update'] },
  { key: 'systemErrors', en: 'System errors not solved yet', ar: 'أخطاء في السيستم لسه ماتحلّتش', href: '/dashboard/admin/security#errors', urgent: true, roles: ['SUPER_ADMIN'] },
  { key: 'mySessionsToday', en: 'Your sessions today', ar: 'حصصك النهارده', href: '/dashboard/schedule', roles: ['TEACHER'] },
  { key: 'novaClaims', en: 'Family challenges «we did it» to confirm', ar: 'تحديات «عملناه» مستنية تأكيدك', href: '/dashboard/nova?tab=challenges', roles: ['TEACHER', 'SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: ['gamification', 'create'] },
  { key: 'novaToHand', en: 'Nova store rewards to hand over', ar: 'مكافآت متجر نوفا مستنية التسليم', href: '/dashboard/nova?tab=store', roles: ['TEACHER', 'SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'], perm: ['gamification', 'create'] },
  { key: 'novaNoStar', en: 'Sessions today without a «star of the session»', ar: 'حصص النهارده لسه مادّتش فيها «نجم الحصة»', href: '/dashboard/teacher/attendance', roles: ['TEACHER'], perm: ['gamification', 'create'] },
  { key: 'myMissingAttendance', en: 'Your sessions without attendance', ar: 'حصص ليك الحضور فيها مش متسجل', href: '/dashboard/teacher/attendance', urgent: true, roles: ['TEACHER'] },
  { key: 'substituteRequests', en: 'Substitute requests to answer', ar: 'طلبات بديل مستنية ردك', href: '/dashboard/teacher/my-substitutions', urgent: true, roles: ['TEACHER'] },
  { key: 'homeworkToGrade', en: 'Homework to grade', ar: 'واجبات محتاجة تصحيح', href: '/dashboard/assignments', roles: ['TEACHER'] },

  { key: 'proofs', en: 'Payment receipts to check', ar: 'إيصالات دفع محتاجة مراجعة', href: '/dashboard/fees', urgent: true, perm: ['fees', 'update'], roles: STAFF },
  { key: 'topUps', en: 'Wallet top-up receipts to check', ar: 'إيصالات شحن محفظة محتاجة مراجعة', href: '/dashboard/wallet?tab=approve', urgent: true, perm: ['wallet', 'approve'] },
  { key: 'withdrawals', en: 'Wallet withdrawals to decide', ar: 'طلبات سحب من المحفظة مستنية قرار', href: '/dashboard/approvals', urgent: true, perm: ['wallet', 'approve'] },
  { key: 'reportsNotRated', en: 'Session reports with no instructor rating (last 7 days)', ar: 'تقارير حصص من غير تقييم من المدرب (آخر 7 أيام)', href: '/dashboard/session-reports', perm: ['session_reports', 'approve'] },
  { key: 'paymentVoids', en: 'Payments to cancel (recorded by mistake)', ar: 'طلبات إلغاء دفعات اتسجلت غلط', href: '/dashboard/approvals', urgent: true, perm: ['payment_voids', 'approve'] },
  { key: 'refunds', en: 'Refund requests to approve', ar: 'طلبات استرداد مستنية موافقة', href: '/dashboard/approvals', urgent: true, perm: ['refunds', 'approve'] },
  { key: 'discounts', en: 'Discounts waiting for approval', ar: 'خصومات مستنية موافقة', href: '/dashboard/discounts?tab=requests', urgent: true, perm: ['discount_approvals', 'approve'] },
  { key: 'admissions', en: 'New applications to review', ar: 'طلبات تسجيل جديدة محتاجة مراجعة', href: '/dashboard/admissions', urgent: true, perm: ['admissions', 'update'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'bookingsToReview', en: 'Course bookings waiting for your approval or a level', ar: 'حجوزات كورسات مستنية موافقتك أو تحديد المستوى', href: '/dashboard/family-accounts?tab=bookings', urgent: true, perm: ['family_accounts', 'update'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'bookingsUnpaid', en: 'Held seats unpaid: ending within 24 hours, or past their time while the student attends (call the family / decide)', ar: 'أماكن محجوزة مش مدفوعة: هتنتهي خلال 24 ساعة، أو مهلتها خلصت والطالب بيحضر (كلّم العيلة / قرّر)', href: '/dashboard/family-accounts?tab=bookings', perm: ['family_accounts', 'read'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'eventsUnpaid', en: 'Event bookings for tomorrow not paid yet (call the family)', ar: 'حجوزات فعاليات بكرة لسه مش مدفوعة (كلّم العيلة)', href: '/dashboard/events', perm: ['events', 'update'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'eventsToClose', en: 'Events that ended: close them (stamps, certificates, team pay)', ar: 'فعاليات خلصت: اقفلها (الأختام والشهادات وأجر الفريق)', href: '/dashboard/events?when=past', perm: ['events', 'approve'], roles: [...MANAGERS, 'ACCOUNTANT'] },
  { key: 'eventParties', en: 'Birthday requests from families: call and agree', ar: 'طلبات أعياد ميلاد من العيلات: كلّمهم وأكّد', href: '/dashboard/events', urgent: true, perm: ['events', 'update'], roles: [...OFFICE] },
  // S547: the incident log — a serious one, one left without a look, or its follow-up day came
  { key: 'incidentsOpen', en: 'Incidents that need a look', ar: 'حوادث محتاجة متابعة', href: '/dashboard/incidents?status=DUE', urgent: true, perm: ['incidents', 'update'] },
  // S2402: photos an instructor sent, waiting for a manager before the families see them
  { key: 'sessionPhotos', en: 'Session photos to check', ar: 'صور حصص مستنية مراجعتك', href: '/dashboard/session-photos', perm: ['session_reports', 'update'], roles: MANAGERS },
  { key: 'eventIncidents', en: 'Incidents in events nobody closed yet', ar: 'حوادث في فعاليات لسه ماتقفلتش', href: '/dashboard/events?when=all', urgent: true, perm: ['events', 'approve'], roles: [...MANAGERS] },
  { key: 'eventBoxes', en: 'Tools boxes of online events to send', ar: 'شنط أدوات لفعاليات أونلاين لسه ماتبعتتش', href: '/dashboard/events', urgent: true, perm: ['events', 'update'], roles: [...OFFICE] },
  { key: 'eventGuestsHot', en: 'Event guests to call today (finished the gift or asked for a trial / a call)', ar: 'ضيوف فعاليات كلّمهم النهارده (خلّصوا الهدية أو طلبوا حصة تجربة / مكالمة)', href: '/dashboard/events?when=guests', urgent: true, perm: ['events', 'update'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'eventGuestsToSend', en: 'Event passports waiting for you to send them on WhatsApp', ar: 'باسبورات فعاليات مستنياك تبعتها على واتساب', href: '/dashboard/events?when=guests', perm: ['events', 'update'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'eventSeason', en: 'A season is coming: make its event from the template', ar: 'موسم جاي: اعمل فعاليته من القالب', href: '/dashboard/events?when=templates', perm: ['events', 'create'], roles: [...MANAGERS, 'MARKETING'] },
  { key: 'eventPartnerAsks', en: 'Event partners waiting for your answer (a proposal or a new partner)', ar: 'شركا فعاليات مستنيين ردك (اقتراح أو شريك جديد)', href: '/dashboard/events?when=partners', perm: ['events', 'approve'], roles: [...MANAGERS] },
  { key: 'recordedNotWatching', en: 'Recorded-course students not watching lately (follow up)', ar: 'طلاب كورسات مسجلة مش بيتفرجوا الفترة دي (تابعهم)', href: '/dashboard/recorded', perm: ['recorded_courses', 'read'], roles: [...OFFICE] },
  { key: 'groupsBelowMinimum', en: 'Groups close to their start that still miss students (postpone, move, start anyway or cancel)', ar: 'جروبات قرّب ميعادها وناقصها طلاب (أجّل، ادمج، ابدأ برضه، أو الغي)', href: '/dashboard/incomplete-groups', urgent: true, perm: ['group_start', 'update'], roles: [...MANAGERS] },
  { key: 'groupsAtRisk', en: 'Groups near the end of the month that will miss students next month (call the families early)', ar: 'جروبات قرب آخر شهرها والشهر الجاي هينقصها طلاب (كلّم الأهالي بدري)', href: '/dashboard/incomplete-groups', perm: ['group_gathering', 'read'], roles: [...OFFICE] },
  // S2738: what a child's package promises (a call, a report, the owner's own feature)
  { key: 'packageTasks', en: 'Promised in a child\'s package: due this week (a call, a report…)', ar: 'حاجات في باقات الأطفال ميعادها الأسبوع ده (مكالمة، تقرير…)', href: '/dashboard/family-packages?tab=tasks', roles: [...OFFICE, 'TEACHER'] },
  { key: 'packageMoves', en: 'Children who move to another package next month', ar: 'أطفال هينقلوا لباقة تانية الشهر الجاي', href: '/dashboard/family-packages', perm: ['family_packages', 'update'], roles: [...OFFICE] },
  { key: 'makeupsToMark', en: 'Guests who came to make up a session: mark who came', ar: 'ضيوف التعويض: علّم مين حضر', href: '/dashboard/attendance/sections', perm: ['makeup_sessions', 'read'], roles: [...OFFICE, 'TEACHER'] },
  { key: 'groupsLosing', en: 'Groups that may lose money (fewer students than they need) — add, merge or decide', ar: 'جروبات ممكن تخسر (طلابها أقل من اللي يغطي تكلفتها) — زوّد، ادمج أو قرّر', href: '/dashboard/profitability#risk', urgent: true, perm: ['business_growth', 'read'] },
  { key: 'branchExpensesMissing', en: 'Branches with no expenses recorded for last month (the profit looks better than it is)', ar: 'فروع مفيهاش مصاريف متسجلة للشهر اللي فات (الربح باين أحسن من الحقيقة)', href: '/dashboard/accountant/expenses', perm: ['expenses', 'create'] },
  { key: 'gatheringsDue', en: 'Families waiting for an incomplete group — the wait ended, decide today', ar: 'أهالي مستنيين جروب ناقص ومدة الانتظار خلصت — قرّر النهارده', href: '/dashboard/incomplete-groups', urgent: true, perm: ['group_start', 'delete'], roles: [...MANAGERS] },
  { key: 'invLowStock', en: 'Stock under its minimum: order again', ar: 'مخزون تحت الحد الأدنى: اطلب تاني', href: '/dashboard/inventory?tab=supply', urgent: true, perm: ['inventory', 'update'] },
  { key: 'lessonsNoPlan', en: 'Sessions taught without following their plan', ar: 'حصص اتعملت من غير ما تمشي على خطتها', href: '/dashboard/lesson-quality?tab=noplan', perm: ['lesson_quality', 'read'], roles: MANAGERS },
  { key: 'courseWords', en: 'Good words a family allowed — put them on the course page', ar: 'كلام حلو الأهل وافقوا عليه — حطّه في صفحة الكورس', href: '/dashboard/ratings#courses', perm: ['ratings', 'update'], roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'weeklyCheckin', en: 'Your week in 3 questions (one minute)', ar: 'أسبوعك في 3 أسئلة (دقيقة واحدة)', href: '/dashboard/work?tab=week', roles: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] },
  { key: 'weeklyStuck', en: 'Somebody in your team is stuck', ar: 'حد في فريقك واقف على حاجة', href: '/dashboard/work?tab=week', roles: [...MANAGERS] },
  { key: 'meetingReady', en: 'A meeting sheet is ready', ar: 'ورقة اجتماع جاهزة', href: '/dashboard/work?tab=meetings', roles: [...MANAGERS] },
  { key: 'gamesToReview', en: 'Brain-gym games to look at', ar: 'ألعاب محتاجة مراجعة', href: '/dashboard/nova-daily', roles: [...MANAGERS], perm: ['nova_daily', 'approve'] },
  { key: 'lessonQuestions', en: 'Children waiting for an answer under their lesson', ar: 'أطفال مستنيين رد على سؤالهم تحت الدرس', href: '/dashboard/lesson-questions', roles: [...MANAGERS, 'TEACHER'] },
  { key: 'lessonAdditions', en: 'Things instructors added in class — keep them in the plan?', ar: 'حاجات المدربين ضافوها في الحصة — نضمها للخطة؟', href: '/dashboard/lesson-quality?tab=additions', perm: ['lesson_quality', 'update'], roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'guideAlerts', en: 'A session file was scanned by the wrong person', ar: 'ملف حصة اتمسح من حد مش بتاعه', href: '/dashboard/week-file?tab=alerts', perm: ['partners', 'update'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
  { key: 'invRentAsks', en: 'Families waiting for an answer about a rented kit', ar: 'أهالي مستنيين رد على كيت مؤجّر', href: '/dashboard/inventory?tab=rented', urgent: true, perm: ['inventory', 'update'] },
  { key: 'invUnitsToFix', en: 'Kits with missing parts or damaged', ar: 'كيتات ناقصة قطع أو تالفة', href: '/dashboard/inventory?tab=units&condition=MISSING', perm: ['inventory', 'update'] },
  { key: 'invMaintenance', en: 'Devices due for maintenance', ar: 'أجهزة جه ميعاد صيانتها', href: '/dashboard/inventory?tab=units&maintenance=1', perm: ['inventory', 'update'] },
  { key: 'invOverdue', en: 'Kits not back on time (instructors / children)', ar: 'كيتات مارجعتش في ميعادها (مدربين / أطفال)', href: '/dashboard/inventory?tab=units&overdue=1', urgent: true, perm: ['inventory', 'update'] },
  { key: 'invCountsToApprove', en: 'Stock counts to approve', ar: 'جرد مخزون مستني موافقتك', href: '/dashboard/inventory?tab=counts', urgent: true, perm: ['inventory', 'approve'] },
  { key: 'invCountDue', en: 'Places still without this month\'s stock count', ar: 'أماكن لسه ماتعملهاش جرد الشهر', href: '/dashboard/inventory?tab=counts', perm: ['inventory', 'update'] },
  { key: 'invGroupsShort', en: 'Groups with fewer kits than students (warning)', ar: 'جروبات كيتاتها أقل من طلابها (تحذير)', href: '/dashboard/inventory?tab=overview', urgent: true, perm: ['inventory', 'update'] },
  { key: 'invBagTomorrow', en: 'Kits to take for tomorrow\'s sessions', ar: 'كيتات تاخدها لحصص بكرة', href: '/dashboard/inventory?tab=bag', roles: ['TEACHER'], perm: ['inventory', 'read'] },
  { key: 'periodTimesMissing', en: 'A temporary-times period starts within a week — groups still without its times', ar: 'فترة مواعيد مؤقتة بتبدأ خلال أسبوع — جروبات لسه من غير مواعيدها', href: '/dashboard/schedule-periods', urgent: true, perm: ['schedule_periods', 'update'] },
  { key: 'studentsAwaitingPayment', en: 'Students holding a seat until they pay (not in the group yet)', ar: 'طلاب مكانهم محجوز ومستنيين الدفع (لسه مش في الجروب)', href: '/dashboard/groups', perm: ['group_entry', 'read'], roles: [...OFFICE] },
  { key: 'familiesNoChild', en: 'New family accounts with no student yet (last 30 days)', ar: 'حسابات عائلات جديدة لسه مفيهاش طالب (آخر 30 يوم)', href: '/dashboard/family-accounts?tab=accounts', perm: ['family_accounts', 'read'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'leads', en: 'New website leads', ar: 'عملاء جداد من الموقع', href: '/dashboard/leads', perm: ['admissions', 'read'], roles: [...OFFICE, 'MARKETING'] },
  { key: 'followUps', en: 'Parents to call today', ar: 'أولياء أمور لازم تكلّمهم النهارده', href: '/dashboard/follow-ups', urgent: true, perm: ['contact_logs', 'read'] },
  { key: 'excuses', en: 'Absence excuses to review', ar: 'أعذار غياب محتاجة مراجعة', href: '/dashboard/approvals', urgent: true, perm: ['absence_excuses', 'approve'] },
  { key: 'complaintsLate', en: 'Complaints past their reply time', ar: 'شكاوى عدّى ميعاد الرد عليها', href: '/dashboard/complaints', urgent: true, perm: ['complaints', 'update'] },
  { key: 'complaintsMine', en: 'Open complaints you are responsible for', ar: 'شكاوى مفتوحة إنت المسؤول عنها', href: '/dashboard/complaints', perm: ['complaints', 'update'] },
  { key: 'absenceRequests', en: 'Instructor absence requests to decide', ar: 'طلبات غياب مدربين مستنية قرار', href: '/dashboard/absence-requests', urgent: true, perm: ['teacher_absences', 'approve'], roles: OFFICE },
  { key: 'noSubstitute', en: 'Coming sessions of an absent instructor with no substitute', ar: 'حصص جاية لمدرب غايب ومفيش بديل', href: '/dashboard/absence-requests', urgent: true, perm: ['teacher_absences', 'approve'], roles: OFFICE },
  { key: 'leaves', en: 'Staff leave requests to decide', ar: 'طلبات إجازة موظفين مستنية قرار', href: '/dashboard/approvals', perm: ['leaves', 'approve'] },
  { key: 'missingAttendance', en: "Yesterday's sessions without attendance", ar: 'حصص امبارح من غير حضور', href: '/dashboard/schedule', urgent: true, roles: OFFICE },
  { key: 'groupsToAdvance', en: 'Groups that finished their month (advance them)', ar: 'جروبات خلّصت الشهر (محتاجة ترحيل)', href: '/dashboard/groups', urgent: true, perm: ['class_sections', 'update'], roles: MANAGERS },
  { key: 'renewalsUnanswered', en: 'Parents who did not answer "continuing?"', ar: 'أولياء أمور مردّوش على «مكمّل؟»', href: '/dashboard/renewals', perm: ['renewals', 'update'] },
  { key: 'waitingReady', en: 'Waiting lists with enough children for a new group', ar: 'طوابير العدد فيها كفّى لجروب جديد', href: '/dashboard/waiting-list', urgent: true, perm: ['waiting_list', 'read'], roles: OFFICE },
  { key: 'waitingCalls', en: 'Families on the waiting list to call', ar: 'عائلات في قايمة الانتظار محتاجة مكالمة', href: '/dashboard/waiting-list', perm: ['waiting_list', 'update'], roles: OFFICE },
  { key: 'waitingList', en: 'Students on the waiting list', ar: 'طلاب في قايمة الانتظار', href: '/dashboard/waiting-list', perm: ['waiting_list', 'read'], roles: OFFICE },
  { key: 'overdueInvoices', en: 'Overdue invoices', ar: 'فواتير متأخرة', href: '/dashboard/accountant/fees', perm: ['fees', 'read'], roles: [...MANAGERS, 'ACCOUNTANT', 'SECRETARY'] },
  { key: 'lessonsLocked', en: 'Lessons closed (or closing tomorrow) for the platform fee', ar: 'دروس مقفولة (أو هتقفل بكرة) علشان رسوم المنصة', href: '/dashboard/locked-lessons', perm: ['fees', 'create'], roles: [...MANAGERS, 'ACCOUNTANT', 'SECRETARY'] },
  { key: 'lateInstallments', en: 'Instalment parts past their date (reminder only)', ar: 'أقساط عدّى معادها (تذكير بس)', href: '/dashboard/family-invoice?late=1', perm: ['fees', 'read'], roles: [...MANAGERS, 'ACCOUNTANT', 'SECRETARY'] },
  { key: 'partnerStatements', en: 'Partner statements waiting for approval', ar: 'كشوف حساب شركاء مستنية اعتماد', href: '/dashboard/partners', perm: ['partner_finance', 'approve'] },
  { key: 'partnerContracts', en: 'Partner contracts ending soon', ar: 'عقود شركاء قرّبت تخلص', href: '/dashboard/partners', perm: ['partners', 'read'] },
  { key: 'partnersAsleep', en: 'Partners who stopped opening the portal', ar: 'شركاء بطّلوا يفتحوا البوابة', href: '/dashboard/partners', perm: ['partners', 'read'] },
  { key: 'partnersNotReady', en: 'New partners: the check before the start is not finished', ar: 'شركاء جداد: «الفحص قبل البداية» لسه ماخلصش', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'partnerObjections', en: 'Partner objections on statements to answer', ar: 'اعتراضات شركاء على الكشوف مستنية رد', href: '/dashboard/partners', perm: ['partner_finance', 'approve'] },
  { key: 'partnerProofs', en: 'Partner transfer pictures to check', ar: 'صور تحويل من الشركاء مستنية مراجعة', href: '/dashboard/partners', perm: ['partner_finance', 'read'] },
  { key: 'partnersLongLate', en: 'Partners long late in paying: stop new groups?', ar: 'شركاء متأخرين كتير في الدفع: نوقف الجروبات الجديدة؟', href: '/dashboard/partners', roles: ['SUPER_ADMIN'] },
  { key: 'partnerRequests', en: 'Partner requests to answer (cancel a session, days off)', ar: 'طلبات شركاء مستنية رد (إلغاء حصة، أيام إجازة)', href: '/dashboard/partners', perm: ['partners', 'update'], urgent: true },
  { key: 'partnerIssues', en: 'Problems partners reported', ar: 'مشاكل بلّغ عنها الشركاء', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'partnerCollections', en: 'Family payments collected by partners to confirm', ar: 'دفعات أهالي حصّلها الشركاء مستنية تأكيد', href: '/dashboard/partners', perm: ['fees', 'update'] },
  { key: 'partnerLeads', en: 'Children partners sent — call the families', ar: 'أطفال بعتهم الشركاء — كلّم العائلات', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'partnerWaitingGroups', en: 'Partners with enough children waiting for a new group', ar: 'شركاء عندهم أطفال في الانتظار يكفّوا جروب جديد', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'partnersAtRisk', en: 'Partners at risk (red) — look at the reasons', ar: 'شركاء في خطر (أحمر) — بص على الأسباب', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'partnerRenewals', en: 'Partner contracts ending within 30 days — prepare the renewal', ar: 'عقود شركاء بتخلص خلال 30 يوم — جهّز التجديد', href: '/dashboard/partners', perm: ['partners', 'update'] },
  { key: 'curriculumReview', en: 'Curriculum versions waiting for review', ar: 'نسخ منهج مستنية مراجعة', href: '/dashboard/curriculum', perm: ['curriculum', 'approve'] },
  { key: 'announcementsToApprove', en: 'Announcements waiting for your approval', ar: 'إعلانات مستنية موافقتك', href: '/dashboard/announcements?tab=pending', urgent: true, perm: ['announcements', 'approve'] },
  { key: 'announcementsToConfirm', en: 'Important announcements to confirm you read', ar: 'إعلانات مهمة محتاجة تأكيد إنك قريتها', href: '/dashboard/announcements', urgent: true, roles: [...STAFF, 'TEACHER'] },
  { key: 'boxDiffsToDecide', en: 'Old expenses changed after the box was counted: decide', ar: 'مصاريف قديمة اتغيّرت بعد جرد الخزنة: محتاجة قرارك', href: '/dashboard/treasury#box-diffs', urgent: true, perm: ['treasury', 'approve'] },
  { key: 'cashCountsToApprove', en: 'Cash count differences to approve', ar: 'فروق جرد خزنة مستنية موافقة', href: '/dashboard/approvals', urgent: true, perm: ['treasury', 'approve'] },
  { key: 'expensesToApprove', en: 'Expenses waiting for your approval', ar: 'مصاريف مستنية موافقتك', href: '/dashboard/approvals', urgent: true, perm: ['expenses', 'approve'] },
  { key: 'transfersToApprove', en: 'Transfers between accounts to approve', ar: 'تحويلات بين الحسابات مستنية موافقة', href: '/dashboard/approvals', urgent: true, perm: ['treasury', 'approve'] },
  { key: 'cashBoxesNotCounted', en: 'Cash boxes not counted today', ar: 'خزن لسه ماتقفلتش النهارده', href: '/dashboard/treasury?tab=counts', urgent: true, perm: ['cash_count', 'create'] },
  { key: 'moneyNotPlaced', en: 'Money not placed in an account (set the payment method account)', ar: 'فلوس مش متسجلة على حساب (حدد حساب طريقة الدفع)', href: '/dashboard/admin/finance-settings#accounts', perm: ['treasury', 'update'] },
  { key: 'budgetOver', en: 'Expense categories over their budget this month', ar: 'بنود مصاريف عدّت ميزانيتها الشهر ده', href: '/dashboard/treasury?tab=budget', urgent: true, perm: ['expenses', 'read'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
  { key: 'cashForecastLow', en: 'Next 30 days: expected money may not cover the usual spending', ar: 'الـ 30 يوم الجايين: الفلوس المتوقعة ممكن ماتغطيش المصاريف العادية', href: '/dashboard/treasury?tab=cashflow', urgent: true, perm: ['treasury', 'approve'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
  { key: 'bankNotReconciled', en: 'Bank / e-wallet movements older than a week not matched with the statement', ar: 'حركات بنك / محافظ عدّى عليها أسبوع ومش متطابقة مع الكشف', href: '/dashboard/treasury?tab=reconcile', perm: ['treasury', 'approve'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
  { key: 'payrollToDecide', en: 'Pay deals, advances or new students wait for your yes', ar: 'اتفاقات أجر أو سلف أو طلاب جداد مستنيين موافقتك', href: '/dashboard/payroll?tab=deals', perm: ['salaries', 'approve'], roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'needInstructor', en: 'Groups or queues with no instructor', ar: 'محتاجين مدرب: جروبات أو طوابير مالهاش حد', href: '/dashboard/staff/goals?tab=needed', perm: ['teachers', 'update'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
  { key: 'candidatesDue', en: 'Candidates to call or see today', ar: 'متقدمين للشغل ميعادهم النهارده', href: '/dashboard/staff?tab=hiring', perm: ['staff_applications', 'read'], roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'visitsToWrite', en: 'Your session visits: write what you saw', ar: 'زيارات جودة ليك: اكتب شفت إيه', href: '/dashboard/staff/goals?tab=visits', perm: ['education_stats', 'approve'], roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] },
  { key: 'exitsOpen', en: 'People who left: finish the hand-over', ar: 'ناس سابت الشغل: كمّل تسليمهم', href: '/dashboard/staff?status=STOPPED', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'payrollReady', en: 'Last month\'s salaries are counted and ready to pay', ar: 'مرتبات الشهر اللي فات محسوبة وجاهزة للصرف', href: '/dashboard/payroll', perm: ['salaries', 'approve'], roles: ['SUPER_ADMIN', 'ADMIN'] },
  { key: 'monthNotClosed', en: 'Last month is not closed yet (check it, then close it)', ar: 'الشهر اللي فات لسه متقفلش (راجعه واقفله)', href: '/dashboard/month-close', perm: ['month_close', 'create'], roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'] },
  { key: 'sessionsWithoutRoom', en: 'Branch sessions with no room yet (set it in the group schedule)', ar: 'حصص في الفرع لسه ملهاش قاعة (حددها من مواعيد الجروب)', href: '/reports/rooms', roles: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'], perm: ['class_sections', 'update'] },
  { key: 'oneToOneRequests', en: 'One-to-One requests no instructor took (place them)', ar: 'طلبات One-to-One محدش من المدربين قبلها (حدد مدرب)', href: '/dashboard/one-to-one?tab=requests', urgent: true, perm: ['one_to_one', 'create'] },
  { key: 'oneToOneEvents', en: 'One-to-One: an instructor apology or a released time to deal with', ar: 'One-to-One: اعتذار مدرب أو ميعاد اتلغى محتاج متابعة', href: '/dashboard/one-to-one?tab=requests', urgent: true, perm: ['one_to_one', 'create'] },
  { key: 'oneToOneNoTeacher', en: 'One-to-One whose instructor has left (choose another)', ar: 'One-to-One المدرب بتاعه ساب (اختار مدرب تاني)', href: '/dashboard/one-to-one', urgent: true, perm: ['one_to_one', 'update'] },
  { key: 'videoSuspicious', en: 'Students with unusual video watching', ar: 'طلاب عندهم مشاهدة فيديو غير عادية', href: '/dashboard/videos?tab=watch', perm: ['video_protection', 'read'] },
  { key: 'recordedEnding', en: 'Recorded-course subscriptions ending within a week', ar: 'اشتراكات كورسات مسجلة بتخلص خلال أسبوع', href: '/dashboard/recorded', perm: ['recorded_courses', 'update'] },
  { key: 'oneToOneOffers', en: 'One-to-One requests waiting for your answer', ar: 'طلبات One-to-One مستنية ردك', href: '/dashboard/teacher/one-to-one-offers', urgent: true, roles: ['TEACHER'] },
  { key: 'birthdays', en: 'Student birthdays today', ar: 'أعياد ميلاد طلاب النهارده', href: '/dashboard/birthdays', perm: ['birthdays', 'read'], roles: OFFICE },
]

/**
 * S2799: the jobs that wait for a yes or no, by area. They are gathered under «Needs your approval» (/dashboard/approvals): `here` = answered on
 * that screen, the others open their own page from it. RULE: a new decision in the system adds its key here.
 */
export type DecisionArea = 'MONEY' | 'FAMILIES' | 'TEAM' | 'LEARNING' | 'PARTNERS'
export const DECISIONS: Partial<Record<TaskKey, { area: DecisionArea; here?: true }>> = {
  expensesToApprove: { area: 'MONEY', here: true }, refunds: { area: 'MONEY', here: true }, paymentVoids: { area: 'MONEY', here: true }, discountsToApprove: { area: 'MONEY', here: true },
  withdrawals: { area: 'MONEY', here: true }, transfersToApprove: { area: 'MONEY', here: true }, cashCountsToApprove: { area: 'MONEY', here: true },
  discounts: { area: 'MONEY' }, proofs: { area: 'MONEY' }, topUps: { area: 'MONEY' }, boxDiffsToDecide: { area: 'MONEY' }, guaranteeToDecide: { area: 'MONEY' }, invCountsToApprove: { area: 'MONEY' }, invRentAsks: { area: 'MONEY' },
  excuses: { area: 'FAMILIES', here: true }, admissions: { area: 'FAMILIES' }, bookingsToReview: { area: 'FAMILIES' }, studentRequestsApproval: { area: 'FAMILIES' }, stopsToConfirm: { area: 'FAMILIES' }, studentMerges: { area: 'FAMILIES' }, gatheringsDue: { area: 'FAMILIES' },
  leaves: { area: 'TEAM', here: true }, absenceRequests: { area: 'TEAM' }, payrollToDecide: { area: 'TEAM' },
  certificatesToApprove: { area: 'LEARNING' }, curriculumReview: { area: 'LEARNING' }, announcementsToApprove: { area: 'LEARNING' }, communityToReview: { area: 'LEARNING' }, sessionPhotos: { area: 'LEARNING' },
  partnerStatements: { area: 'PARTNERS' }, partnerRequests: { area: 'PARTNERS' }, partnerCollections: { area: 'PARTNERS' }, eventPartnerAsks: { area: 'PARTNERS' },
}
export const AREA_NAME: Record<DecisionArea, { en: string; ar: string }> = {
  MONEY: { en: 'Money', ar: 'الفلوس' }, FAMILIES: { en: 'Families', ar: 'الأهالي والطلاب' }, TEAM: { en: 'The team', ar: 'الفريق' }, LEARNING: { en: 'Learning & messages', ar: 'التعليم والإعلانات' }, PARTNERS: { en: 'Partners', ar: 'الشركاء' },
}
/** The home page of who runs the place shows them as one line (the front desk keeps its own lines); a single kind keeps its own words and its own page. */
export function gatherDecisions<T extends { key: string; en: string; ar: string; href: string; urgent: boolean; count: number }>(tasks: T[], role?: string | null): T[] {
  if (!role || !MANAGERS.includes(role as never)) return tasks
  const mine = tasks.filter((t) => t.key in DECISIONS)
  if (mine.length < 2) return tasks
  const one = { ...mine[0], key: 'approvals', en: 'Requests waiting for your decision', ar: 'طلبات مستنية قرارك', href: '/dashboard/approvals', urgent: mine.some((t) => t.urgent), count: mine.reduce((n, t) => n + t.count, 0) }
  return [one, ...tasks.filter((t) => !(t.key in DECISIONS))]
}

/** Tasks a person may see (before counting). */
export function tasksFor(role: string, can: (r: Resource, a: Action) => boolean): TaskDef[] {
  // final test J04 (15/11): a task opens a page, so the person also needs to READ that part — with "view renewals" switched
  // off for secretaries they still saw "parents who did not answer" (it asked for update only) and got a refusal page.
  return TASKS.filter((t) => (!t.roles || t.roles.includes(role)) && (!t.perm || (can(t.perm[0], t.perm[1]) && (t.perm[1] === 'read' || can(t.perm[0], 'read')))))
}

/** S2532: the overdue task opens the page this role is allowed to see (a secretary was sent to «no access») */
export const taskHref = (d: Pick<TaskDef, 'key' | 'href'>, role: string | null | undefined): string => {
  if (d.key !== 'overdueInvoices') return d.href
  const page = collectionHref(role)
  return page === d.href ? d.href : `${page}?status=OVERDUE`
}
