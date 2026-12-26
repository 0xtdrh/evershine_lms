/**
 * Phase C: one catalog of the notifications TechNova sends, one switch per
 * event (Settings → Notifications, AppSetting `notifications.events`) and one
 * way to send them (docs/design-phase-c.md).
 *
 * Parents can NOT switch notifications off (owner, 2026-10-03); only staff
 * with `notification_settings:update` turn an event type on/off for everyone.
 * Every send is an in-app notification; when the WhatsApp Cloud API is
 * configured (lib/messaging/whatsapp.ts) parent events also go to WhatsApp.
 * Never throws: a notification must never break the main action.
 * Server-only.
 */

import { PICKUP_EVENTS } from '@/lib/pickup/blocked-rules'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { isAutoWhatsAppConfigured, sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { QUIET_EXEMPT } from '@/lib/quiet/rules'
import { BULK_FROM, MARKETING_EVENTS } from '@/lib/whatsapp/rules'
import { checkPermission } from '@/lib/rbac'
import { daysInWords } from '@/lib/dates/in-words'

export type Audience = 'PARENT' | 'STAFF'
export interface EventDef { key: string; label: string; description: string; audience: Audience }

export const NOTIFICATION_EVENTS = [
  { key: 'ATTENDANCE_ABSENT', label: 'Student absent', description: 'Parent: your child was absent from a session', audience: 'PARENT' },
  { key: 'ATTENDANCE_LATE', label: 'Student late', description: 'Parent: your child arrived late', audience: 'PARENT' },
  { key: 'EXCUSE_DECIDED', label: 'Excuse accepted / refused', description: 'Parent: the absence excuse was accepted or refused', audience: 'PARENT' },
  { key: 'INVOICE_NEW', label: 'New invoice', description: 'Parent: a new invoice was issued', audience: 'PARENT' },
  { key: 'SESSION_CANCELLED', label: 'Session cancelled', description: 'Parent: a session was cancelled', audience: 'PARENT' },
  { key: 'SESSION_SUBSTITUTE', label: 'Substitute instructor', description: 'Parent: another instructor will give a session', audience: 'PARENT' },
  { key: 'INSTRUCTOR_CHANGED', label: 'New instructor', description: 'Parent: from the next session the group has another instructor (first name only, S2589)', audience: 'PARENT' },
  { key: 'SUBSTITUTE_DROPPED', label: 'Substitute cannot come', description: 'Whoever chooses substitutes: one who said yes cannot come any more, or his own leave was approved (S2632)', audience: 'STAFF' },
  { key: 'HOLIDAY', label: 'Day off', description: 'Parent and student: a holiday postpones a session (with the next session date)', audience: 'PARENT' },
  { key: 'ANNOUNCEMENT', label: 'Announcement', description: 'Parents, students, instructors or staff: a targeted announcement (some ask "I read it")', audience: 'PARENT' },
  { key: 'MAKEUP_SESSION', label: 'Makeup session', description: 'Parent and student: an extra / makeup session was added to the group', audience: 'PARENT' },
  { key: 'SESSION_MODE', label: 'Session taught another way', description: 'Parent and student: one session moves online / to the branch / becomes recorded', audience: 'PARENT' },
  { key: 'RESULT_PUBLISHED', label: 'Result ready', description: 'Parent and student: the level result is ready', audience: 'PARENT' },
  { key: 'CERTIFICATE_ISSUED', label: 'Certificate ready', description: 'Parent and student: a certificate was revealed', audience: 'PARENT' },
  { key: 'REPORT_READY', label: 'Report ready', description: 'Parent: the monthly / level report is ready', audience: 'PARENT' },
  { key: 'PASSPORT_STAMP', label: 'New passport stamp', description: 'Parent and student: a new stamp in the TechNova passport (level, event, achievement)', audience: 'PARENT' },
  { key: 'PROFILE_UPDATE', label: 'Profile update', description: 'Parent and student: a new album moment or an approved thank-you note in the profile', audience: 'PARENT' },
  { key: 'PROFILE_RECAP', label: 'Year at TechNova', description: 'Parent and student: the yearly recap on the join anniversary', audience: 'PARENT' },
  { key: 'SESSION_MARKS', label: 'What my child did today', description: 'Parent: after a session, the marks the child did alone (S2483) — never the empty ones, never the child’s face', audience: 'PARENT' },
  { key: 'SESSION_REPORT', label: 'Session report', description: 'Parent and student: the report of each session (what was done, attendance, homework, quiz, instructor note)', audience: 'PARENT' },
  { key: 'PERFECT_ATTENDANCE', label: 'Perfect attendance', description: 'Parent and student: no absence in the whole month', audience: 'PARENT' },
  { key: 'FEEDBACK_REQUEST', label: 'Rate the month', description: 'Parent: please rate the sessions, the instructor and TechNova', audience: 'PARENT' },
  { key: 'REFUND_DONE', label: 'Money refunded', description: 'Parent: a refund was approved (back to the wallet or given back)', audience: 'PARENT' },
  { key: 'WALLET_PAYMENT', label: 'Paid from the wallet', description: 'Parent: an invoice was paid automatically from the wallet (with the receipt)', audience: 'PARENT' },
  { key: 'LOW_BALANCE', label: 'Wallet balance low', description: 'Parent: the wallet is below the next month price', audience: 'PARENT' },
  { key: 'RENEWAL_REQUEST', label: 'Continuing next month?', description: 'Parent: please confirm if your child continues (renewals)', audience: 'PARENT' },
  { key: 'BIRTHDAY', label: 'Birthday greeting', description: 'Student, parent or staff member: happy birthday', audience: 'PARENT' },
  { key: 'ONE_TO_ONE_BOOKED', label: 'One-to-One booked', description: 'Parent: the One-to-One was booked (instructor and time), or the request was closed', audience: 'PARENT' },
  { key: 'SYSTEM_ERROR', label: 'System error', description: 'Super Admin: an error on the server or on a screen (grouped; at most once every 6 hours per error)', audience: 'STAFF' },
  { key: 'FAMILY_PARENT_LINKED', label: 'Second parent', description: 'Parent: the other parent joined the family account (by your invite or at the branch)', audience: 'PARENT' },
  { key: 'LESSON_OPENED', label: 'New lesson opened', description: 'Parent and student: a lesson of a recorded course opened (little-by-little opening)', audience: 'PARENT' },
  { key: 'OPEN_COURSE', label: 'Free course opened', description: 'Parent and student: a free recorded course is open for the child in «My lessons»', audience: 'PARENT' },
  { key: 'GROUP_AUTO_MOVED', label: 'Groups moved to next month', description: 'Staff: the daily job moved a group to its next month, and who was left out', audience: 'STAFF' },
  { key: 'STUDENT_MERGE', label: 'Duplicate students', description: 'Staff: a merge of two records of one child waits for a manager, or was decided', audience: 'STAFF' },
  { key: 'STUDENT_REQUEST', label: 'Student request', description: 'Staff: a family asked to freeze / stop / change a student, a manager approval waits, or a student wants to come back', audience: 'STAFF' },
  { key: 'ID_CARD', label: 'ID cards', description: 'Branch: a family reported a lost card (new card to print) or sent a photo for the card', audience: 'STAFF' },
  { key: 'ID_CARD_FAMILY', label: 'ID card photo', description: 'Parent: the branch approved or refused the photo sent for the ID card', audience: 'PARENT' },
  { key: 'WEEKLY_DIGEST', label: "Your child's week", description: 'Parent: every Friday 10:00 — attendance, homework, the session report and the next session of the week (S637)', audience: 'PARENT' },
  { key: 'PICKUP', label: 'Pickup', description: 'Parent: «session over — come and collect him», he left alone (allowed), or he was handed to someone not on the list after a call (S638)', audience: 'PARENT' },
  { key: 'PICKUP_LATE', label: 'Nobody collected him yet', description: 'Parent + the branch desk: N minutes after «session over» and nobody collected the child (S638, setting)', audience: 'PARENT' },
  { key: 'NEXT_MONTH_MONEY', label: "Next month's money", description: 'Parent: about a week before the month ends — the estimate of the next invoice, what the wallet covers (S640)', audience: 'PARENT' },
  { key: 'STUDENT_REQUEST_DECIDED', label: 'Your request', description: 'Parent: the freeze / stop / change request was decided, the return day is close, or the freeze ended', audience: 'PARENT' },
  { key: 'SECURITY_ALERT', label: 'Security alert', description: 'Super Admin: a new admin, a role raised, permissions changed, a backup downloaded, data wiped, a month reopened, a full export, an admin account locked', audience: 'STAFF' },
  { key: 'VIDEO_SUSPICIOUS', label: 'Unusual video watching', description: 'Managers: students with many refused devices, networks or key requests', audience: 'STAFF' },
  { key: 'RECORDED_ENDING', label: 'Subscription ends soon', description: 'Parent: a recorded course ends in 3 days', audience: 'PARENT' },
  { key: 'ONE_TO_ONE_SESSION', label: 'One-to-One session changed', description: 'Parent: a session moved, the instructor cannot come, or the fixed time was released', audience: 'PARENT' },
  { key: 'ONE_TO_ONE_OFFER', label: 'One-to-One request for you', description: 'Instructor: a parent asks for a One-to-One, please accept or decline', audience: 'STAFF' },
  { key: 'ONE_TO_ONE_REQUEST', label: 'One-to-One needs an instructor', description: 'Staff: no instructor took a parent request, please place it', audience: 'STAFF' },
  { key: 'MAKEUP_GUEST', label: 'A guest in your session', description: 'Instructor: a child of another group makes up a missed session with yours', audience: 'STAFF' },
  { key: 'EXCUSE_AHEAD', label: 'A student will be absent', description: 'Instructor: a parent said the child will miss a coming session (excuse accepted at once)', audience: 'STAFF' },
  { key: 'EXCUSE_PENDING', label: 'Excuse to review', description: 'Staff: a parent sent an excuse that needs approval', audience: 'STAFF' },
  { key: 'NEXT_LEVEL_WISH', label: 'Next level wanted', description: 'Renewals staff: a parent pressed "book the next level" in the level report', audience: 'STAFF' },
  { key: 'CONSECUTIVE_ABSENCE', label: 'Absent twice in a row', description: 'Staff: a student missed two sessions in a row (a follow-up is added)', audience: 'STAFF' },
  { key: 'LOW_RATING', label: 'Low rating', description: 'Managers: a rating of 2 or less (a follow-up is added)', audience: 'STAFF' },
  { key: 'BIRTHDAY_STAFF', label: 'Birthdays today (staff)', description: 'Instructors and branch staff: whose birthday is today', audience: 'STAFF' },
  { key: 'COMPLAINT_UPDATE', label: 'Complaint update', description: 'Parent / student: a reply or a new stage on their complaint', audience: 'PARENT' },
  { key: 'REFERRAL_UPDATE', label: 'Referral', description: 'Parent: a friend registered with your code / you earned a referral reward', audience: 'PARENT' },
  { key: 'ASSIGNMENT_NEW', label: 'New homework', description: 'Parent and student: a new assignment is open (with its due date)', audience: 'PARENT' },
  { key: 'ASSIGNMENT_DUE', label: 'Homework due soon', description: 'Parent and student: due within a day and not handed in yet', audience: 'PARENT' },
  { key: 'ASSIGNMENT_GRADED', label: 'Homework graded', description: 'Parent and student: the grade / feedback is ready, or changes were asked', audience: 'PARENT' },
  { key: 'ASSIGNMENT_UNGRADED', label: 'Homework waiting to be graded', description: 'Instructor: hand-ins waiting more than 48 hours', audience: 'STAFF' },
  { key: 'COMPLAINT_NEW', label: 'New complaint', description: 'Complaint handlers: a new complaint, suggestion or praise', audience: 'STAFF' },
  { key: 'COMPLAINT_ESCALATED', label: 'Complaint escalated', description: 'Managers: no reply before the deadline, or the sender says it is not solved', audience: 'STAFF' },
  { key: 'CURRICULUM_REVIEW', label: 'Curriculum to review', description: 'Approvers: a curriculum version was sent for review', audience: 'STAFF' },
  { key: 'FAMILY_INVITE_HELD', label: 'School list: link to approve', description: 'Managers: a family used a school-list code with a mobile different from the list; the link waits for approval (schools pack B)', audience: 'STAFF' },
  { key: 'APPROVAL_ABOVE', label: 'Needs your approval', description: 'A decision above the limit of someone you manage', audience: 'STAFF' },
  { key: 'TEACHER_WEEK', label: 'Instructor: the week', description: 'S2764: instructor, on Saturday — which students need him and the homework to grade (nothing waits = no message)', audience: 'STAFF' },
  { key: 'TEAM_MONTH', label: 'Your month', description: 'S2764: on the 2nd — an instructor: his own numbers; a branch manager: the numbers of the branch are ready', audience: 'STAFF' },
  { key: 'STUDENT_MONTH', label: 'My month', description: 'S2764: on the 2nd — a student who has a sign-in: the points of the month and the journey', audience: 'PARENT' },
  { key: 'QUALITY_VISIT', label: 'Notes on your session', description: 'Instructor: somebody of the management visited a session and shared the notes', audience: 'STAFF' },
  { key: 'STAFF_DEPUTY', label: 'Stand-in', description: 'You stand in for a colleague, or somebody stands in for you', audience: 'STAFF' },
  { key: 'PAYROLL', label: 'Payroll waits for you', description: 'Who approves salaries: a pay deal or an advance waits for a second person', audience: 'STAFF' },
  { key: 'STAFF_FILE', label: 'Staff file & onboarding', description: 'Managers: a staff contract or probation is about to end (S310); a new staff member: welcome + first-week tasks (S306)', audience: 'STAFF' },
  { key: 'PARTNER_CONTRACT_ENDING', label: 'Partner contract ending', description: 'People with partner access: a partner contract is about to end, or has ended (M1)', audience: 'STAFF' },
  { key: 'PARTNER_PORTAL_ASLEEP', label: 'Partner portal asleep', description: 'Whoever looks after a partner: nobody from the partner opened the portal for 14 days (S803)', audience: 'STAFF' },
  { key: 'PARTNER_PACKAGE', label: 'Partner package', description: 'A package needs an OK below the lowest price, or a partner body opened / accepted / sent notes on / declined an offer (S580)', audience: 'STAFF' },
  { key: 'PARTNER_MONEY', label: 'Partner money', description: 'A partner objected to a statement, sent a transfer picture, or a statement is late (B2)', audience: 'STAFF' },
  { key: 'PARTNER_REQUEST', label: 'Partner requests', description: 'A partner asked to cancel a session / sent its days off / reported a problem, and our answers to it (B2-b)', audience: 'STAFF' },
  { key: 'PARTNER_STATEMENT', label: 'Partner statement to approve', description: 'People who approve partner statements: a new statement is waiting (part 1-B)', audience: 'STAFF' },
  { key: 'PARTNER_REPORT', label: 'Partner month report', description: 'A partner\'s managers: the month\'s report (+ the term report, + the month\'s statement in the same message) is ready (S2405, S2413)', audience: 'STAFF' },
  { key: 'PARTNER_ATTENDANCE', label: 'Partner attendance sheet', description: 'A partner\'s managers, coordinators and the class teacher of that group: who came to a session (first names only), after the session or the next morning (S2406)', audience: 'STAFF' },
  { key: 'PARTNER_SUBSTITUTE', label: 'Partner: another instructor', description: 'A partner\'s managers, coordinators and the class teacher of that group: a session will be given by another instructor (S2425)', audience: 'STAFF' },
  { key: 'SALARY_RECEIVED', label: 'Salary received', description: 'The salary team: an employee / instructor confirmed «received» for a paid salary slip (S2421)', audience: 'STAFF' },
  { key: 'PARTNER_FORM', label: 'Partner forms', description: 'The partner\'s managers: a new answer on a form of their place (S133)', audience: 'STAFF' },
  { key: 'PARTNER_ADDON', label: 'Partner extras', description: 'Staff: a partner asked for / agreed to an extra; the partner\'s managers: its price or answer (S2426)', audience: 'STAFF' },
  { key: 'ANNOUNCEMENT_PENDING', label: 'Announcement to approve', description: 'Approvers: an announcement waits for approval', audience: 'STAFF' },
  { key: 'ANNOUNCEMENT_DECIDED', label: 'Announcement approved / not approved', description: 'Sender: the announcement was approved or not', audience: 'STAFF' },
  { key: 'DISCOUNT_APPROVAL', label: 'A big discount on an invoice', description: 'Managers: a hand-typed discount above the limit waits for approval; the one who typed it hears the decision', audience: 'STAFF' },
  { key: 'TREASURY_APPROVAL', label: 'Money to approve', description: 'Approvers: a transfer between accounts, a cash count difference or a big expense waits for approval', audience: 'STAFF' },
  { key: 'PAYMENT_VOID_REQUEST', label: 'Payment to cancel', description: 'Approvers: someone asks to cancel a payment recorded by mistake; the person who asked hears the answer', audience: 'STAFF' },
  { key: 'PAYMENT_VOIDED', label: 'Receipt cancelled', description: 'Parent: a receipt recorded by mistake was cancelled and the invoice is due again', audience: 'PARENT' },
  { key: 'SESSION_SCORE_LOW', label: 'Low rating from the instructor', description: 'Managers: an instructor gave a student a low rating; the family does not see it until a manager releases it', audience: 'STAFF' },
  { key: 'MONTH_CLOSE', label: 'Month closed / reopened', description: 'Finance people: a financial month was closed (by hand or automatically) or reopened', audience: 'STAFF' },
  { key: 'FORM_RESPONSE', label: 'New form answer', description: 'Item 6: someone sent a form (the people chosen in the form, or the managers of its place)', audience: 'STAFF' },
  { key: 'FORM_MESSAGE', label: 'Message after a form', description: 'Item 6: the message a form sends to the family after they send it', audience: 'PARENT' },
  { key: 'WEBSITE_REQUEST', label: 'New website request', description: 'Website people: someone sent a form on the website (contact, solution, school, partnership, product)', audience: 'STAFF' },
  { key: 'CRM_LEAD', label: 'Customer follow-up (CRM)', description: 'Item 6-4: a new contact was given to you, or nobody contacted one within the deadline (managers)', audience: 'STAFF' },
  { key: 'FIRST_WEEK_WELCOME', label: 'Welcome a new family', description: 'Owner 5/12: a child in their first group ever — welcome + the first session date', audience: 'PARENT' },
  { key: 'FIRST_WEEK_ASK', label: 'First week: how was it?', description: 'Owner 5/12: the day after the first session (when the guarantee is off) — happy / we want to talk / not happy', audience: 'PARENT' },
  { key: 'FIRST_WEEK_SUMMARY', label: 'First week summary', description: 'Owner 5/12: a week after the first session — sessions attended of those held', audience: 'PARENT' },
  { key: 'FIRST_WEEK_ALERT', label: 'New family needs a call', description: 'Owner 5/12: front desk — a new family answered «we want to talk» or «not happy»', audience: 'STAFF' },
  { key: 'INVOICE_DUE_SOON', label: 'Invoice due soon', description: 'S661 9/12: two days before an invoice is due — the exact amount left after the wallet; the tap opens the pay sheet', audience: 'PARENT' },
  { key: 'LESSONS_LOCK', label: 'Lessons about to close', description: 'S963 14/12: the platform fee is unpaid — 3 days and 1 day before the lessons close, and when staff open them for a week', audience: 'PARENT' },
  { key: 'LESSONS_OPEN', label: 'Lessons open again', description: 'S965 14/12: the platform fee was paid after the lessons were closed — parent and student', audience: 'PARENT' },
  { key: 'INSTALLMENT_DUE', label: 'Instalment reminder', description: 'Batch B 5/12: a part of an instalment invoice is due in a few days (reminder only — lessons are never locked)', audience: 'PARENT' },
  { key: 'BULK_MESSAGE', label: 'Message from the branch', description: 'Batch B 5/12: a message staff sent to a list of families (group, branch, late invoices, absent today, waiting list)', audience: 'PARENT' },
  { key: 'GUARANTEE_ASK', label: 'How was the first session?', description: 'Item 6-7: after the child’s first session the family answers happy / need a change / not happy (first-session guarantee)', audience: 'PARENT' },
  { key: 'TRIAL_ASSIGNED', label: 'Trial lesson for you', description: 'S1287: an instructor is given a trial lesson — answer the 3 questions after it', audience: 'STAFF' },
  { key: 'TRIAL_FILLED', label: 'Trial report ready / opened', description: 'S1287: the instructor answered (send the report) or the family opened it (a good time to call)', audience: 'STAFF' },
  { key: 'GUARANTEE_STAFF', label: 'First-session guarantee', description: 'Staff: a family is not happy after the first session (refund to decide) or asks for a change', audience: 'STAFF' },
  { key: 'GIFT_COURSE', label: 'Gift course', description: 'Item 6-7: a new family asked for the gift course, or a child finished it and got a discount code', audience: 'PARENT' },
  { key: 'BOOKING_NEW', label: 'New course booking', description: 'Office: a family booked a course from its account (or a booking waits for approval)', audience: 'STAFF' },
  { key: 'BOOKING_UPDATE', label: 'Booking update', description: 'Parent: the course booking was confirmed, is held until paid, expired or was not accepted', audience: 'PARENT' },
  { key: 'EVENT_BOOKING', label: 'Event booking', description: 'Office: a family / guest booked an event, or cancelled a booking', audience: 'STAFF' },
  { key: 'EVENT_UPDATE', label: 'Event update', description: 'Parent: the event booking was confirmed / moved from the waiting list / cancelled, a reminder before it, the stamp after it', audience: 'PARENT' },
  { key: 'EVENT_TEAM', label: 'Event team', description: "The event's team: the evening message before the day, the weather of an event outside, a volunteer's answer", audience: 'STAFF' },
  { key: 'EVENT_INCIDENT', label: 'Event incident', description: 'Managers: something went wrong in an event (an injury, a lost child, behaviour)', audience: 'STAFF' },
  { key: 'EVENT_INVITE', label: 'New event', description: 'Parent: a new event that suits the child\'s age', audience: 'PARENT' },
  { key: 'SCHEDULE_WISH', label: 'A group at your time', description: 'Parent: a group opened on the days / time the family asked for (registration «when suits you?»)', audience: 'PARENT' },
  { key: 'REGISTER_WELCOME', label: 'Welcome card', description: 'Parent: the booking is confirmed — first session, place + map, what to bring (registration د5; WhatsApp too when connected)', audience: 'PARENT' },
  { key: 'REGISTER_RESUME', label: 'Finish your registration', description: 'Parent: started registering a child a day ago and did not finish — once, with the link (registration د6 S417; WhatsApp too when connected)', audience: 'PARENT' },
  { key: 'SEAT_OFFER', label: 'A seat is free for you', description: 'Parent: first in the queue of a full group — the seat waits for them for some hours, then goes to the next family (registration د6 S421; WhatsApp too)', audience: 'PARENT' },
  { key: 'WAITING_LIST', label: 'Waiting list: news', description: 'Parent: the child joined the list, one more child and a group can start, his level changed after a test, a workshop for those who wait (texts: message templates)', audience: 'PARENT' },
  { key: 'WAITING_POLL', label: 'Waiting list: ready to start?', description: 'Parent: a new group is planned for the level the child waits for — which times suit? (WhatsApp too)', audience: 'PARENT' },
  { key: 'WAITING_CALL', label: 'Waiting list: call the family', description: 'Office: a seat is kept for a child whose family has no account, or two offers passed with no answer', audience: 'STAFF' },
  { key: 'GROUP_GATHERING', label: 'Completing a group', description: 'Parent: next month misses students — the seat is kept without an invoice, or a free seat is offered to a waiting child', audience: 'PARENT' },
  { key: 'GROUP_GATHERING_STAFF', label: 'Next month misses students', description: 'Office: a next month under its minimum, and the day its wait ends', audience: 'STAFF' },
  { key: 'DAILY_REMIND', label: 'Brain gym: keep the streak', description: 'N2: a child with a streak has not played today (only while the reminder is on in Nova Daily settings)', audience: 'PARENT' },
  { key: 'DAILY_TRIAL_END', label: 'Brain gym: the free week ends soon', description: 'N3: N days before a Nova Daily trial ends — the child\'s report is ready + the plans', audience: 'PARENT' },
  { key: 'DAILY_MONTH', label: 'Brain gym: the monthly report', description: 'N2: on the 1st — the month in numbers, the skills to work on, a placement test for a child not in a course', audience: 'PARENT' },
  { key: 'NOVA_RANK', label: 'New Nova rank / star', description: 'G1: the child reached a new rank (or a star after the last one) — family + child', audience: 'PARENT' },
  { key: 'NOVA_CHALLENGE', label: 'Nova challenge done / refused', description: 'S2051: the child finished a Nova challenge, or the instructor approved / refused «we did it» — family + child', audience: 'PARENT' },
  { key: 'NOVA_BADGE', label: 'New Nova badge', description: 'S2051: the child won a Nova badge (only while the family may see badges) — family + child', audience: 'PARENT' },
  { key: 'LIVE_STARTED', label: 'Live lesson started', description: 'S2059: the instructor started the live lesson of an online / hybrid group — student + family, with the way in', audience: 'PARENT' },
  { key: 'TEST_RESULT', label: 'Test result', description: 'S2059: a child of the family finished a placement / track test from the family account — the result card', audience: 'PARENT' },
  { key: 'NOVA_STORE', label: 'Nova store: prize ready / cancelled', description: 'S2051: the prize taken with Nova coins was handed over, or cancelled (coins back) — family + child', audience: 'PARENT' },
  { key: 'WHATSAPP_REPLY', label: 'A family replied on WhatsApp', description: 'Fix batch part د: a reply came through the WhatsApp API (the place desk)', audience: 'STAFF' },
  { key: 'WHATSAPP_LIMIT', label: 'WhatsApp month limit almost used', description: 'Super Admin: the API messages reached the alert % of the month limit', audience: 'STAFF' },
  { key: 'GROUP_ATTENDANCE_HELP', label: 'An instructor cannot take attendance', description: 'S32: the instructor tapped «tell the management» (group not started / month complete)', audience: 'STAFF' },
  { key: 'SCHEDULE_PERIOD', label: 'Temporary times', description: 'Parent and student: the group times for a period (sent days before + the day before), and «back to the normal times» after it (1-ج)', audience: 'PARENT' },
  { key: 'COMMUNITY_REVIEW', label: 'Community: to review', description: 'S144: a student posted a project, a question or a reply in the community — the instructor / manager reviews it', audience: 'STAFF' },
  { key: 'COMMUNITY_REPORT', label: 'Community: reported', description: 'S144: someone reported a post or a reply in the community', audience: 'STAFF' },
  { key: 'COMMUNITY_UPDATE', label: 'Community: your post', description: 'S144: the child’s post was shared (or not), or a question got an answer (child + family)', audience: 'PARENT' },
  { key: 'COMMUNITY_WIN', label: 'Community: challenge winner', description: 'S144: the child won a community challenge (stamp / discount)', audience: 'PARENT' },
  { key: 'KIT_RENT', label: 'The rented kit', description: 'S2768: the answer to a family that asked to keep the kit longer or told us a part is missing', audience: 'PARENT' },
  { key: 'TEAM_DAY_OFF', label: 'Day off / closed suddenly', description: 'S2509: the instructor whose sessions fall on the day off, and the partner whose place it is', audience: 'STAFF' },
  { key: 'LESSON_RED', label: 'A must part was not taught', description: '3-A: a live lesson ended without one of its «must» parts', audience: 'STAFF' },
  { key: 'COURSE_WORDS', label: 'May we show your words?', description: 'S2772: the family is asked before its good words go on the course page (no name)', audience: 'PARENT' },
  { key: 'LESSON_ASK', label: 'A child asked under a lesson', description: 'S2769 «ask the engineer»: to the instructor of the group', audience: 'STAFF' },
  { key: 'WEEKLY_CHECKIN', label: 'My week in 3 questions', description: 'S2734: the reminder once a week, the manager is told when somebody is stuck, and the answer of the manager', audience: 'STAFF' },
  { key: 'WEEKLY_MEETING', label: 'The meeting: its date and its sheet', description: 'S2773 / S2791: when the date is set or moved, and an hour before — to the people in it', audience: 'STAFF' },
  { key: 'FRIDAY_BOARD', label: 'Friday board', description: 'Friday at 10:00 — the numbers of the week that moved most, to the owner', audience: 'STAFF' },
  { key: 'LESSON_ANSWER', label: 'The engineer answered', description: 'S2769: the child gets the answer to the question', audience: 'PARENT' },
  { key: 'LESSON_ASK_MANY', label: 'Many children ask in one lesson', description: 'S2769: several children asked in the same lesson, so the explanation may need work', audience: 'STAFF' },
  { key: 'PRACTICE_HOME', label: 'Finish the practical work at home', description: '3-A: the team did not finish; the instructor chose «finish at home»', audience: 'PARENT' },
  { key: 'GUIDE_ALERT', label: 'A session file scanned again', description: 'S2783: the code on a printed session file was scanned after someone else used it, or by the teacher of another group', audience: 'STAFF' },
  { key: 'INVENTORY_ALERT', label: 'Kits & tools stock', description: 'KITS 24/12: parts came back missing with an instructor, a unit was marked lost / damaged, and the morning stock summary (low stock, late returns, maintenance)', audience: 'STAFF' },
  { key: 'WORK_TASK', label: 'Tasks', description: 'S141: a task was given to you, a task you gave is done, or your task is late', audience: 'STAFF' },
  { key: 'WORK_TASK_LATE', label: 'Late tasks of the team', description: 'S141: managers (and the person who gave it): a task of someone in their place is late', audience: 'STAFF' },
  { key: 'BUILD_PHOTO', label: '«Build it» photo to check', description: 'Item 7: a student sent the photo of a «build it on the kit» stop in a lesson video — the instructor approves it', audience: 'STAFF' },
  { key: 'BUILD_PHOTO_REVIEWED', label: '«Build it» photo checked', description: 'Item 7: the instructor approved the build photo, or asks for a new one (child + family)', audience: 'PARENT' },
  { key: 'WORK_WEEKLY', label: 'Weekly tasks summary', description: 'S167: on Saturday — tasks done, late now and projects at risk (the owner: the company; a branch manager: his places)', audience: 'STAFF' },
  { key: 'PLATFORM_INACTIVE', label: 'Not opening the lessons', description: 'Item 10: a student with lessons stopped opening the platform — first the student («we miss you, carry on where you stopped»), then the parent (the days are in Learning follow-up)', audience: 'PARENT' },
  { key: 'PLATFORM_INACTIVE_LONG', label: 'Long without lessons', description: 'Item 10: a student has not opened the lessons for a long time after the family and the secretary were told — the branch manager', audience: 'STAFF' },
  { key: 'MORNING_SUMMARY', label: 'Morning summary', description: 'Managers: today\'s sessions, missing attendance, overdue invoices, items waiting', audience: 'STAFF' },
  { key: 'CERT_APPROVAL_WAITING', label: 'Certificates waiting for approval', description: 'Branch managers: certificates waiting for their approval for days (S711)', audience: 'STAFF' },
  { key: 'STAFF_CERTIFICATE', label: 'Instructor certificates', description: 'Instructor: a new certificate · managers: an instructor certificate ends soon (S714)', audience: 'STAFF' },
  { key: 'GROUP_LOSS', label: 'Group may lose money', description: 'S1720: a group with fewer students than it needs to cover its costs (red = loss, yellow = small profit) — how many it needs + what to do (owner + branch manager by default)', audience: 'STAFF' },
  { key: 'BRANCH_EXPENSES', label: 'Record the branch expenses', description: 'S1725: early in the month — a branch has no expenses recorded for last month (rent, power…), so the profit numbers look better than they are', audience: 'STAFF' },
  { key: 'INCIDENT_NEW', label: 'New incident', description: 'S547: the branch manager of the place (a serious one: the management too) — an injury, behaviour, something broken, a late pick-up', audience: 'STAFF' },
  { key: 'INCIDENT_PARTNER', label: 'Incident at a partner', description: 'S547: the managers and coordinators of the body — the words the manager wrote, never a child’s name', audience: 'STAFF' },
  { key: 'INCIDENT_FAMILY', label: 'Something happened to my child', description: 'S547: the family of the child — the message the manager wrote about their own child', audience: 'PARENT' },
  { key: 'SESSION_PHOTOS', label: 'New photos of my child', description: 'S2402: the family — once per session, when a photo their child is in was approved (only with their consent)', audience: 'PARENT' },
  { key: 'SCHOOLS_WEEKLY', label: 'Your week', description: 'S1731: once a week — the owner: new families, bookings, money, the problems and the schools; a branch manager: the schools of the branch (never money)', audience: 'STAFF' },
  { key: 'OWNER_DIGEST', label: 'Your summary of the day', description: 'S2433: the notifications set to «the owner gets a summary only», together in one message at the end of the day', audience: 'STAFF' },
  { key: 'STUDENT_PAPER', label: 'A new paper in the file', description: 'RL06 / NG25: the office put a paper in the child\'s file and shows it to the family (signed contract, enrolment letter…)', audience: 'PARENT' },
] as const satisfies readonly EventDef[]

export type EventKey = (typeof NOTIFICATION_EVENTS)[number]['key']
const STAFF_KEYS = new Set<string>(NOTIFICATION_EVENTS.filter((e) => e.audience === 'STAFF').map((e) => e.key))
export type EventSwitches = Partial<Record<EventKey, boolean>>

const KEY = 'notifications.events'
export const getEventSwitches = () => getSetting<EventSwitches>(KEY, {})
export async function saveEventSwitches(v: EventSwitches, userId: string) {
  const known = new Set<string>(NOTIFICATION_EVENTS.map((e) => e.key))
  const clean: EventSwitches = {}
  for (const [k, on] of Object.entries(v)) if (known.has(k)) clean[k as EventKey] = !!on
  await setSetting(KEY, clean, userId)
  return clean
}
/** Every event is ON unless switched off. */
export async function isEventOn(key: EventKey): Promise<boolean> {
  try {
    const s = await getEventSwitches()
    return s[key] !== false
  } catch {
    return true
  }
}

/** titleAr / messageAr: optional Arabic copy, shown when the reader's screen is in Arabic (WhatsApp sends the Arabic one). */
export interface NotifyContent { title: string; message: string; titleAr?: string; messageAr?: string; relatedId?: string | null }

/** Notification.title / message are VARCHAR(191): keep texts inside that (the full text still goes to WhatsApp). */
const clip = (s: string, n = 190) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const arabic = (c: NotifyContent) => (c.titleAr ? { titleAr: clip(c.titleAr), messageAr: c.messageAr ? clip(c.messageAr, 1000) : null } : {})

/** In-app notification to these users (deduplicated). */
export async function notifyUsers(userIds: (string | null | undefined)[], key: EventKey, c: NotifyContent, opts: { campusId?: string | null } = {}): Promise<number> {
  try {
    // S1325: a stopped account is never told
    let ids = await (await import('@/lib/users/active')).activeUserIds(userIds)
    if (!(await isEventOn(key))) return 0
    // S2433: a team event follows «who receives it» (no rule = unchanged); the owner may take a summary only
    if (STAFF_KEYS.has(key)) {
      const r = await (await import('./recipients')).routeRecipients(key, ids, opts.campusId)
      if (r.held.length) await (await import('./recipients')).holdForDigest(r.held, key, c)
      ids = r.now
    }
    if (!ids.length) return 0
    await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, title: clip(c.title), message: clip(c.message), ...arabic(c), type: key, relatedId: c.relatedId ?? null })) })
    return ids.length
  } catch (err) {
    console.error('[NOTIFY_USERS]', key, err)
    return 0
  }
}

/** One family account (no student needed yet, e.g. a child still being registered): in-app + WhatsApp when configured. */
export async function notifyGuardian(guardianId: string, key: EventKey, c: NotifyContent): Promise<boolean> {
  try {
    if (!(await isEventOn(key))) return false
    const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { userId: true, phoneNumber: true, isActive: true } })
    if (!g?.userId || g.isActive === false) return false
    if (await (await import('@/lib/students/stop')).familyMuted(guardianId, key)) return false
    await prisma.notification.create({ data: { userId: g.userId, title: clip(c.title), message: clip(c.message), ...arabic(c), type: key, relatedId: c.relatedId ?? null } })
    if (g.phoneNumber && isAutoWhatsAppConfigured() && !(await (await import('./rhythm')).familyWaits(key))) await sendWhatsAppText(g.phoneNumber, c.titleAr ? daysInWords(`${c.titleAr}\n${c.messageAr ?? ''}`) : `${c.title}\n${c.message}`, { now: QUIET_EXEMPT.has(key), kind: MARKETING_EVENTS.has(key) ? 'MARKETING' : 'SERVICE', guardianId })
    return true
  } catch (err) {
    console.error('[NOTIFY_GUARDIAN]', key, err)
    return false
  }
}

/** Final test 14/11: Arabic verbs follow the child (جنى غابت / يوسف غاب). */
export const forChild = (s: { gender?: string | null }, boy: string, girl: string) => (s.gender === 'FEMALE' ? girl : boy)

/**
 * Parents (and optionally the student) of these students. One message per
 * student (the text may mention the student). WhatsApp too when configured.
 */
export async function notifyFamilies(
  studentIds: string[],
  key: EventKey,
  build: (s: { id: string; firstName: string; lastName: string; gender?: string | null }) => NotifyContent | null,
  opts: { includeStudent?: boolean; /** part of a message to many families: it goes through the slow queue */ bulk?: boolean } = {}
): Promise<number> {
  try {
    // S2665: nothing about a child who passed away; no offers to a family that wants no contact
    const ids = await (await import('@/lib/students/stop')).mayHear([...new Set(studentIds.filter(Boolean))], key)
    if (!ids.length || !(await isEventOn(key))) return 0
    const students = await prisma.student.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, gender: true, userId: true, guardians: { select: { id: true, userId: true, phoneNumber: true, isActive: true } } },
    })
    const rows: { userId: string; title: string; message: string; titleAr?: string; messageAr?: string | null; type: string; relatedId: string | null }[] = []
    const whatsapp: { phone: string; text: string }[] = []
    // X13: a parent whose area for this child is switched off (or not the payer, for money) is left out
    const { accessRowsOf, areasOfRow, mayNotify } = await import('@/lib/family/access')
    // S2663: a parent who must not collect the child gets no «come and collect» (also for a brother registered after the mark)
    const barred = PICKUP_EVENTS.has(key) ? await (await import('@/lib/pickup/blocked')).pickupBlocked(ids) : null
    for (const s of students) {
      const c = build(s)
      if (!c) continue
      const users = new Set<string>()
      const acc = await accessRowsOf(s.id)
      const areaOf = (gid: string) => ({ ...areasOfRow(acc.find((a) => a.guardianId === gid)), noPickup: !!barred?.get(s.id)?.has(gid) })
      for (const g of s.guardians) if (g.isActive !== false && mayNotify(key, areaOf(g.id), s.guardians.filter((o) => o.id !== g.id).map((o) => areaOf(o.id)))) { users.add(g.userId); if (g.phoneNumber) whatsapp.push({ phone: g.phoneNumber, text: c.titleAr ? daysInWords(`${c.titleAr}\n${c.messageAr ?? ''}`) : `${c.title}\n${c.message}` }) }
      if (opts.includeStudent && s.userId) users.add(s.userId)
      for (const userId of users) rows.push({ userId, title: clip(c.title), message: clip(c.message), ...arabic(c), type: key, relatedId: c.relatedId ?? null })
    }
    if (rows.length) await prisma.notification.createMany({ data: rows })
    if (whatsapp.length && isAutoWhatsAppConfigured() && !(await (await import('./rhythm')).familyWaits(key))) {
      for (const w of whatsapp) await sendWhatsAppText(w.phone, w.text, { now: QUIET_EXEMPT.has(key), kind: MARKETING_EVENTS.has(key) ? 'MARKETING' : 'SERVICE', bulk: opts.bulk || whatsapp.length > BULK_FROM })
    }
    return rows.length
  } catch (err) {
    console.error('[NOTIFY_FAMILIES]', key, err)
    return 0
  }
}

/** «يوسف وجنى وآدم» / "Youssef, Jana and Adam" */
export function joinNames(names: string[]): { en: string; ar: string } {
  const n = [...new Set(names.map((x) => x.trim()).filter(Boolean))]
  return { en: n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`, ar: n.join(' و') }
}

/** S1388: one message per PARENT with the names of all his children among these students (the same parent rights per child as notifyFamilies). */
export async function notifyFamiliesOnce(studentIds: string[], key: EventKey, build: (names: { en: string; ar: string }) => NotifyContent): Promise<number> {
  try {
    // S2665: nothing about a child who passed away; no offers to a family that wants no contact
    const ids = await (await import('@/lib/students/stop')).mayHear([...new Set(studentIds.filter(Boolean))], key)
    if (!ids.length || !(await isEventOn(key))) return 0
    const students = await prisma.student.findMany({ where: { id: { in: ids } }, orderBy: { dateOfBirth: 'asc' }, select: { id: true, firstName: true, guardians: { select: { id: true, isActive: true } } } })
    const { accessRowsOf, areasOfRow, mayNotify } = await import('@/lib/family/access')
    // S2663: a parent who must not collect the child gets no «come and collect» (also for a brother registered after the mark)
    const barred = PICKUP_EVENTS.has(key) ? await (await import('@/lib/pickup/blocked')).pickupBlocked(ids) : null
    const families = new Map<string, string[]>()
    for (const s of students) {
      const acc = await accessRowsOf(s.id)
      const areaOf = (gid: string) => ({ ...areasOfRow(acc.find((a) => a.guardianId === gid)), noPickup: !!barred?.get(s.id)?.has(gid) })
      for (const g of s.guardians) if (g.isActive !== false && mayNotify(key, areaOf(g.id), s.guardians.filter((o) => o.id !== g.id).map((o) => areaOf(o.id)))) families.set(g.id, [...(families.get(g.id) ?? []), s.firstName])
    }
    let sent = 0
    for (const [guardianId, names] of families) if (await notifyGuardian(guardianId, key, build(joinNames(names)))) sent++
    return sent
  } catch (err) {
    console.error('[NOTIFY_FAMILIES_ONCE]', key, err)
    return 0
  }
}

const MANAGER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] as const
const ALL_STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING'] as const

/** Staff (of that branch) whose role has this permission — e.g. complaint handlers. */
export async function usersWithPermission(resource: Parameters<typeof checkPermission>[1], action: Parameters<typeof checkPermission>[2], campusId?: string | null): Promise<string[]> {
  const roles = ALL_STAFF_ROLES.filter((r) => checkPermission(r, resource, action))
  const ids = roles.length ? await staffUserIds([...roles], campusId) : []
  // S2682: whoever stands in today with this very power hears it too
  const stand = action === 'approve' ? await prisma.staffDeputy.findMany({ where: { userId: { in: ids }, endedAt: null, fromDate: { lte: cairoToday() }, toDate: { gte: cairoToday() } }, select: { deputyId: true, powers: true } }).catch(() => []) : []
  return [...new Set([...ids, ...stand.filter((d) => Array.isArray(d.powers) && (d.powers as unknown[]).includes(`${resource}:${action}`)).map((d) => d.deputyId)])]
}
const BRANCH_STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'] as const

/** Staff users who manage a branch: Super Admin / Admin everywhere, branch managers of that branch. */
export async function managerUserIds(campusId?: string | null): Promise<string[]> {
  return staffUserIds([...MANAGER_ROLES], campusId)
}
/** Owner 9/12: the place's own front desk + branch manager (Super Admin / Admin only when the place has none). */
export async function placeDeskUserIds(campusId?: string | null): Promise<string[]> {
  const own = await staffUserIds(['BRANCH_MANAGER', 'SECRETARY'], campusId)
  return own.length ? own : managerUserIds(campusId)
}

/** Front-desk staff of a branch (managers + secretaries of that branch). */
export async function branchStaffUserIds(campusId?: string | null): Promise<string[]> {
  return staffUserIds([...BRANCH_STAFF_ROLES], campusId)
}

async function staffUserIds(roles: string[], campusId?: string | null): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { in: roles as never } },
    select: { id: true, role: true, admin: { select: { campusId: true } }, secretary: { select: { campusId: true } }, branchManager: { select: { campusId: true } } },
  })
  return users
    .filter((u) => {
      if (u.role === 'SUPER_ADMIN' || !campusId) return true
      const own = u.admin?.campusId ?? u.branchManager?.campusId ?? u.secretary?.campusId ?? null
      // No branch on the profile = works for all branches (same as campusScope).
      return !own || own === campusId
    })
    .map((u) => u.id)
}
