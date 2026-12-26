/**
 * 5-C "Your work today": the count of every task in lib/today/catalog.ts for one person, limited to their places (M0)
 * or, for instructors, to their own groups. Only tasks the person may see are counted; zero tasks are dropped.
 * A counter that fails returns 0 (never breaks the dashboard). Server-only.
 */

import { PENDING_PROOF } from '@/lib/fees/pending-proof'
import { Prisma } from '@prisma/client'
import { getSessionReportSettings } from '@/lib/session-reports/engine'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoToday } from '@/lib/dates/cairo'
import { loadPlaces, visibleGroupIds, visibleStudentIds } from '@/lib/places/server'
import { campusWhere, invoiceWhere, teacherWhere, type Places } from '@/lib/places/rules'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { occurrencesFor, type GroupOccurrences } from '@/lib/groups/occurrences'
import { birthdayPeople } from '@/lib/birthdays/birthdays'
import { pendingAcks } from '@/lib/announcements/engine'
import { getTreasurySettings } from '@/lib/treasury/engine'

/** Money accounts this person sees (their branches; company accounts only with every place). */
async function accountIds(c: { places: Places }) {
  return (await prisma.moneyAccount.findMany({ where: c.places.all ? {} : { campusId: { in: c.places.campusIds.length ? c.places.campusIds : ['__none__'] } }, select: { id: true } })).map((a) => a.id)
}
import { tasksFor, taskHref, type TaskDef, type TaskKey } from './catalog'

export interface TodayTask { key: TaskKey; en: string; ar: string; href: string; urgent: boolean; count: number }

const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
const day = (d: string) => new Date(`${d}T00:00:00.000Z`)

interface Ctx {
  user: { id: string; role: string }
  places: Places
  today: string
  teacherId: string | null
  /** the instructor's own groups (instructors only) */
  myGroups: string[]
  groups: () => Promise<string[] | null>
  students: () => Promise<string[] | null>
  occ: () => Promise<GroupOccurrences[]>
}

const memo = <T,>(f: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= f()) }
const inIds = (ids: string[] | null) => (ids ? { in: ids.length ? ids : ['__none__'] } : undefined)

const COUNTERS: Record<TaskKey, (c: Ctx) => Promise<number>> = {
  // 6-1 forms: new / waiting answers in the forms of my places, and the ones given to me
  crmLate: async (c) => (await (await import('@/lib/crm/engine')).todayCounts(c.user)).late,
  crmMine: async (c) => { await (await import('@/lib/register/funnel')).followUpThrottled(); await (await import('@/lib/register/follow-engine')).followThrottled(); return (await (await import('@/lib/crm/engine')).todayCounts(c.user)).mine },
  schoolsToMove: async (c) => (await import('@/lib/schools/board')).schoolsToMove(c.user),
  crmTasks: async (c) => (await (await import('@/lib/crm/engine')).todayCounts(c.user)).tasks,
  trialsToFill: async (c) => (await (await import('@/lib/trials/engine')).todayCounts(c.user)).toFill,
  trialsToSend: async (c) => (await (await import('@/lib/trials/engine')).todayCounts(c.user)).toSend,
  trialsNoTeacher: async (c) => (await (await import('@/lib/trials/engine')).todayCounts(c.user)).noTeacher,
  guaranteeToDecide: async (c) => (await import('@/lib/guarantee/engine')).pendingCount(c.user),
  communityToReview: async (c) => (await import('@/lib/community/engine')).toReviewCount(c.user),
  workMine: async (c) => { await (await import('@/lib/work/auto-engine')).autoTasksThrottled(); return (await (await import('@/lib/work/engine')).todayCounts(c.user)).mine },
  workTeamLate: async (c) => (await (await import('@/lib/work/engine')).todayCounts(c.user)).teamLate,
  staffContractsEnding: async (c) => (checkPermission(c.user.role as never, 'account_management', 'update') ? (await import('@/lib/staff/hr-engine')).endingSoonCount(c.user) : 0),
  // fix batch part د (22/12): the WhatsApp API lists (0 while the keys are missing — nothing is written then)
  whatsappManual: async (c) => (await import('@/lib/whatsapp/engine')).manualCount(c.user),
  whatsappReplies: async (c) => (await import('@/lib/whatsapp/engine')).openReplies(c.user),
  deskFixList: async (c) => (await (await import('@/lib/health/checks')).deskFixList(c.user)).items,
  certificatesToApprove: async (c) => (await import('@/lib/certificates/policy-engine')).waitingApprovalCount(c.user),
  backupCheckDue: async (c) => (c.user.role === 'SUPER_ADMIN' ? (await (await import('@/lib/backup/fresh')).backupIsLate()) || (await (await import('@/lib/backup/restore-check')).restoreCheckNeedsLook()) : 0),
  accessReviewDue: async (c) => (c.user.role === 'SUPER_ADMIN' && (await (await import('@/lib/staff/hr-engine')).reviewIsDue()) ? 1 : 0),
  // S638: children still waiting after «session over» today (office roles; the instructor uses his attendance screen)
  pickupWaiting: async (c) => {
    if (['TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(c.user.role)) return 0
    const { cairoToday } = await import('@/lib/dates/cairo')
    return prisma.pickupLog.count({ where: { day: cairoToday(), handedAt: null, ...(c.places.all ? {} : { campusId: { in: c.places.campusIds.length ? c.places.campusIds : ['__none__'] } }) } })
  },
  idCardsToDo: async (c) => {
    if (['TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(c.user.role)) return 0
    const ids = await visibleStudentIds(c.places)
    const m = await import('@/lib/cards/phone')
    return (await m.pendingPhotos(ids)).length + (await m.cardsToPrint(ids)).length
  },
  buildPhotos: async (c) => ['TEACHER', 'SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'].includes(c.user.role) ? (await (await import('@/lib/videos/build-engine')).buildQueue(c.user)).length : 0,
  crmAtRisk: async (c) => (await (await import('@/lib/crm/bodies-engine')).familiesHealth(c.user, true)).counts.RISK,
  crmOffersAnswered: async (c) => prisma.crmQuote.count({ where: { status: { in: ['ACCEPTED', 'DECLINED'] }, decidedAt: { gte: new Date(Date.now() - 3 * 86_400_000) }, createdById: c.user.id } }),
  formAnswers: async (c) => (await import('@/lib/forms/engine')).openAnswersCount(c.user),
  formAnswersMine: async (c) => prisma.formResponse.count({ where: { assignedToId: c.user.id, status: { in: ['NEW', 'PENDING'] } } }),
  studentMerges: async (c) => prisma.studentMerge.count({ where: { status: 'PENDING', ...(c.places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: c.places.campusIds ?? [] } }] }) } }),
  studentRequests: async (c) => prisma.studentRequest.count({ where: { OR: [{ status: 'PENDING' }, { status: 'DONE', backAskedAt: { not: null }, returnedAt: null }], ...(c.places.all ? {} : { studentId: { in: (await visibleStudentIds(c.places)) ?? [] } }) } }),
  discountsToApprove: async (c) => (await (await import('@/lib/discounts/hand-approval')).waitingDiscounts(c.places)).length,
  stopsToConfirm: async (c) => (await (await import('@/lib/students/stop')).pendingStops(c.places)).length,
  studentRequestsApproval: async (c) => prisma.studentRequest.count({ where: { status: 'APPROVAL', ...(c.places.all ? {} : { studentId: { in: (await visibleStudentIds(c.places)) ?? [] } }) } }),
  systemErrors: async () => prisma.errorEvent.count({ where: { resolvedAt: null } }),
  admissions: async (c) => prisma.admissionRequest.count({ where: { status: 'PENDING', ...(c.places.all ? {} : { OR: [{ preferredCampusId: null }, campusWhere(c.places, 'preferredCampusId')] }) } }),
  leads: async () => prisma.landingInquiry.count({ where: { status: 'NEW' } }),
  bookingsToReview: async (c) => prisma.courseBooking.count({ where: { status: { in: ['REVIEW', 'PLACEMENT'] }, ...(c.places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: c.places.campusIds } }] }) } }),
  bookingsUnpaid: async (c) => prisma.courseBooking.count({ where: { status: 'HOLD', holdUntil: { lt: new Date(Date.now() + 86_400_000) }, ...(c.places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: c.places.campusIds } }] }) } }),
  eventsUnpaid: async (c) => (await import('@/lib/events/engine')).eventsTomorrowUnpaid(c.places.all ? null : c.places.campusIds),
  eventsToClose: async (c) => { const ev = await import('@/lib/events/engine'); await ev.remindDue().catch(() => 0); await (await import('@/lib/events/marketing')).sweepPosts().catch(() => 0); await (await import('@/lib/events/invites')).inviteSweep().catch(() => null); await (await import('@/lib/events/sweep')).crewSweep().catch(() => null); return ev.eventsToClose(c.places.all ? null : c.places.campusIds) },
  eventParties: async (c) => (await import('@/lib/events/private')).partiesToAnswer(c.places.all ? null : c.places.campusIds),
  incidentsOpen: async (c) => (await import('@/lib/incidents/engine')).incidentsDue(c.user),
  sessionPhotos: async (c) => (await import('@/lib/albums/engine')).photosToCheck(c.user),
  eventIncidents: async (c) => (await import('@/lib/events/crew')).openIncidents(c.places.all ? null : c.places.campusIds),
  eventBoxes: async (c) => (await import('@/lib/events/booking-extras')).boxesToSend(c.places.all ? null : c.places.campusIds, cairoToday()),
  eventGuestsHot: async (c) => { const g = await import('@/lib/events/guest-staff'); await g.sweepGuests().catch(() => null); return (await g.guestCounts(c.places.all ? null : c.places.campusIds)).hot.length },
  eventGuestsToSend: async (c) => (await (await import('@/lib/events/guest-staff')).guestCounts(c.places.all ? null : c.places.campusIds)).toSend,
  eventPartnerAsks: async () => (await import('@/lib/events/partner-desk')).proposalsToAnswer(),
  eventSeason: async () => (await (await import('@/lib/events/template-engine')).seasonsDue()).length,
  recordedNotWatching: async (c) => (await (await import('@/lib/videos/watch-engine')).inactiveRecordedStudents(c.places.all ? {} : { campusId: { in: c.places.campusIds } })).length,
  invLowStock: async (c) => (await import('@/lib/inventory/overview')).todayLowStock(c.places),
  lessonsNoPlan: async (c) => (await import('@/lib/lesson-plan/quality')).noPlanWaiting(c.places),
  courseWords: async (c) => (await import('@/lib/course-rating/engine')).wordsReady(c.user),
  weeklyCheckin: async (c) => (await (await import('@/lib/weekly/engine')).weeklyCounts(c.user)).mine,
  weeklyStuck: async (c) => (await (await import('@/lib/weekly/engine')).weeklyCounts(c.user)).stuck,
  meetingReady: async (c) => (await (await import('@/lib/weekly/engine')).weeklyCounts(c.user)).meetings,
  gamesToReview: async () => (await import('@/lib/daily/trial')).gamesToReview(),
  lessonQuestions: async (c) => (await import('@/lib/ask/engine')).openCount(c.user),
  lessonAdditions: async () => (await import('@/lib/lesson-plan/quality')).additionsWaiting(),
  guideAlerts: async (c) => (await (await import('@/lib/guide-access/engine')).wrongScans(c.places)).length,
  invRentAsks: async (c) => (await import('@/lib/inventory/overview')).todayRentAsks(c.places),
  invUnitsToFix: async (c) => (await import('@/lib/inventory/overview')).todayMissingParts(c.places),
  invMaintenance: async (c) => (await import('@/lib/inventory/overview')).todayMaintenance(c.places),
  invOverdue: async (c) => (await import('@/lib/inventory/overview')).todayOverdue(c.places),
  invCountsToApprove: async (c) => (await import('@/lib/inventory/overview')).todayCountsToApprove(c.places),
  invCountDue: async (c) => (await import('@/lib/inventory/overview')).todayCountMissing(c.places),
  invGroupsShort: async (c) => (await import('@/lib/inventory/overview')).todayGroupsShort(c.places),
  invBagTomorrow: async (c) => (c.user.role === 'TEACHER' ? (await import('@/lib/inventory/schedule')).bagCount(c.user.id) : 0),
  periodTimesMissing: async (c) => (await import('@/lib/periods/engine')).groupsWithoutPeriodTimes(c.user),
  groupsBelowMinimum: async (c) => prisma.classSection.count({ where: { startAlertedAt: { not: null }, startDate: null, cancelledAt: null, startConfirmedAt: null, status: 'ACTIVE', ...(c.places.all ? {} : { campusId: { in: c.places.campusIds } }) } }),
  packageTasks: async (c) => (await import('@/lib/family-packages/engine')).packageTasksDue(c.user, c.places),
  packageMoves: async (c) => (await import('@/lib/family-packages/engine')).packageMovesWaiting(c.places),
  makeupsToMark: async (c) => (await import('@/lib/makeup/engine')).makeupsToMark(c.user, c.places),
  groupsLosing: async (c) => (await (await import('@/lib/loss/engine')).riskGroups(c.places)).length,
  branchExpensesMissing: async (c) => (await (await import('@/lib/loss/engine')).branchesMissingExpenses(c.places)).length,
  groupsAtRisk: async (c) => { const g = await import('@/lib/groups/gathering'); await g.gatheringThrottled(); return (await g.atRiskGroups(c.user, null, { countOnly: true })).length },
  gatheringsDue: async (c) => prisma.groupGathering.count({ where: { status: 'OPEN', held: true, waitUntil: { lt: c.today }, ...(c.places.all ? {} : { campusId: { in: c.places.campusIds } }) } }),
  studentsAwaitingPayment: async (c) => prisma.studentEnrollment.count({ where: { status: 'AWAITING_PAYMENT', ...(c.places.all ? {} : { classSection: { campusId: { in: c.places.campusIds } } }) } }),
  familiesNoChild: async (c) => prisma.guardian.count({ where: { signupSource: { not: null }, students: { none: {} }, createdAt: { gte: day(addDays(c.today, -30)) } } }),
  followUps: async (c) => prisma.contactLog.count({ where: { followUpAt: { lt: day(addDays(c.today, 1)) }, followUpDoneAt: null, ...campusWhere(c.places), studentId: { notIn: await (await import('@/lib/students/stop')).deceasedIds() } } }),
  proofs: async (c) => prisma.feeInvoice.count({ where: { ...PENDING_PROOF, ...invoiceWhere(c.places) } }),
  topUps: async (c) => prisma.walletTopUp.count({ where: { status: 'PENDING', ...(await studentIn(c)) } }),
  withdrawals: async (c) => prisma.walletWithdrawal.count({ where: { status: 'PENDING', ...(await studentIn(c)) } }),
  refunds: async (c) => prisma.refund.count({ where: { status: 'PENDING', ...(await studentIn(c)) } }),
  reportsNotRated: async (c) => {
    if (!(await getSessionReportSettings()).enabled) return 0
    const g = await c.groups()
    return prisma.sessionReport.count({ where: { sessionDate: { gte: new Date(Date.now() - 7 * 86_400_000) }, ...(g ? { classSectionId: { in: g } } : {}), students: { none: { scores: { not: Prisma.DbNull } } } } })
  },
  paymentVoids: async (c) => prisma.paymentVoid.count({ where: { status: 'PENDING', requestedById: { not: c.user.id }, ...(await studentIn(c)) } }),
  discounts: async (c) => {
    const [s, g] = [await c.students(), await c.groups()]
    return prisma.discountAssignment.count({ where: { status: 'PENDING', ...(s && g ? { OR: [{ studentId: inIds(s) }, { classSectionId: inIds(g) }] } : {}) } })
  },
  excuses: async (c) => prisma.absenceExcuse.count({ where: { status: 'PENDING', ...(await groupIn(c)) } }),
  complaintsLate: async (c) => prisma.complaint.count({ where: { status: { in: ['NEW', 'IN_PROGRESS'] }, kind: { in: ['COMPLAINT', 'TECH', 'MONEY', 'ADMIN'] }, dueAt: { lt: new Date() }, ...(c.places.all ? {} : { OR: [{ campusId: null }, campusWhere(c.places)] }) } }),
  complaintsMine: async (c) => prisma.complaint.count({ where: { status: { in: ['NEW', 'IN_PROGRESS'] }, assignedToId: c.user.id } }),
  absenceRequests: async (c) => prisma.teacherAbsence.count({ where: { status: 'PENDING', date: { gte: day(c.today) }, ...(c.places.all ? {} : { teacher: teacherWhere(c.places) }) } }),
  noSubstitute: async (c) => {
    const absences = await prisma.teacherAbsence.findMany({
      where: { status: 'APPROVED', date: { gte: day(c.today), lte: day(addDays(c.today, 7)) }, ...(c.places.all ? {} : { teacher: teacherWhere(c.places) }) },
      select: { teacherId: true, date: true, scope: true, classSectionId: true },
    })
    if (!absences.length) return 0
    let n = 0
    for (const a of absences) {
      const date = a.date.toISOString().slice(0, 10)
      const groupIds = a.scope === 'SINGLE_SESSION' && a.classSectionId ? [a.classSectionId] : await getTeacherClassSectionIds(a.teacherId)
      if (!groupIds.length) continue
      const occ = await occurrencesFor({ groupIds }, date, date)
      const subs = await prisma.substituteAssignment.findMany({ where: { classSectionId: { in: groupIds }, date: a.date, status: 'CONFIRMED' }, select: { classSectionId: true } })
      const covered = new Set(subs.map((s) => s.classSectionId))
      for (const g of occ) n += g.occurrences.filter((o) => o.date === date && (o.status === 'SCHEDULED' || o.status === 'NOT_STARTED') && !covered.has(g.id)).length
    }
    return n
  },
  leaves: async (c) => prisma.leaveRequest.count({ where: { status: 'PENDING', ...(c.places.all ? {} : { applicantId: { in: (await prisma.user.findMany({ where: (await import('@/lib/places/rules')).userWhere(c.places, ''), select: { id: true } })).map((u) => u.id) } }) } }),
  missingAttendance: async (c) => {
    const y = addDays(c.today, -1)
    return (await c.occ()).reduce((s, g) => s + g.occurrences.filter((o) => o.date === y && o.status === 'MISSING').length, 0)
  },
  groupsToAdvance: async (c) => (await c.occ()).filter((g) => g.occurrences.some((o) => o.isLastOfCycle && o.status === 'HELD')).length,
  // only running groups, like the renewals screen (a finished group's old question can no longer be answered — 5/12)
  renewalsUnanswered: async (c) => {
    const asked = (await prisma.renewalRequest.findMany({ where: { status: 'PENDING' }, select: { classSectionId: true }, distinct: ['classSectionId'] })).map((r) => r.classSectionId)
    const running = (await prisma.classSection.findMany({ where: { id: { in: asked }, status: 'ACTIVE', isActive: true }, select: { id: true } })).map((g) => g.id)
    const mine = await c.groups()
    return prisma.renewalRequest.count({ where: { status: 'PENDING', classSectionId: inIds(mine ? running.filter((id) => mine.includes(id)) : running) } })
  },
  waitingReady: async (c) => (await import('@/lib/waiting/queues')).readyQueues(c.places),
  waitingList: async (c) => (await import('@/lib/waiting/count')).waitingCount(campusWhere(c.places)),
  waitingCalls: async (c) => (await import('@/lib/waiting/follow')).callsDue(c.places),
  overdueInvoices: async (c) => prisma.feeInvoice.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: day(c.today) }, paidAtPartner: false, ...invoiceWhere(c.places) } }),
  lessonsLocked: async (c) => (await import('@/lib/fees-extra/lock-desk')).deskLocksToCall(c.places),
  lateInstallments: async (c) => (await import('@/lib/installments/engine')).lateInstallments(invoiceWhere(c.places)),
  birthdays: async (c) => (await birthdayPeople({ days: 0, kinds: ['STUDENT'], ...(c.places.all ? {} : { groupIds: await c.groups() }) })).length,
  partnerStatements: async (c) => prisma.partnerStatement.count({ where: { status: 'DRAFT', ...(c.places.all ? {} : { OR: [{ campusId: null }, campusWhere(c.places)] }) } }),
  partnerContracts: async (c) => {
    const rows = await prisma.partnerContract.findMany({ where: { endDate: { gte: day(c.today), lte: day(addDays(c.today, 366)) } }, select: { endDate: true, alertDaysBefore: true } })
    return rows.filter((r) => r.endDate && r.endDate.toISOString().slice(0, 10) <= addDays(c.today, r.alertDaysBefore)).length
  },
  // partners B1: S803 + the check before the start (people who see every place only: a partner is company-wide)
  partnersAsleep: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/staff')).sleepStates()).filter((s) => s.asleep).length : 0),
  // partners B2 (company-wide numbers: people who see every place)
  partnerObjections: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/money')).moneyCounts()).objections : 0),
  partnerProofs: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/money')).moneyCounts()).proofs : 0),
  partnersLongLate: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/money')).moneyCounts()).longLate : 0),
  // partners B4
  partnersAtRisk: async (c) => (c.places.all ? (await (await import('@/lib/partners/health')).healthCounts()).red : 0),
  partnerRenewals: async (c) => (c.places.all ? (await (await import('@/lib/partners/health')).healthCounts()).renewals : 0),
  // partners B3
  partnerLeads: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/growth')).growthCounts()).leads : 0),
  partnerWaitingGroups: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/growth')).growthCounts()).waitingGroups : 0),
  // partners B2-b
  partnerRequests: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/ops')).opsCounts()).requests : 0),
  partnerIssues: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/ops')).opsCounts()).issues : 0),
  partnerCollections: async (c) => (c.places.all ? (await (await import('@/lib/partner-portal/ops')).opsCounts()).collections : 0),
  partnersNotReady: async (c) => {
    if (!c.places.all) return 0
    const { setupState } = await import('@/lib/partner-portal/staff')
    const rows = await prisma.partner.findMany({ where: { isActive: true, setupRequired: true }, select: { id: true }, take: 50 })
    let n = 0
    for (const r of rows) if (!(await setupState(r.id))?.ready) n++
    return n
  },
  curriculumReview: async () => prisma.curriculumEdition.count({ where: { status: 'IN_REVIEW' } }),
  announcementsToApprove: async (c) => prisma.announcement.count({ where: { status: 'PENDING', isActive: true, createdBy: { not: c.user.id }, ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }) } }),
  announcementsToConfirm: async (c) => pendingAcks(c.user.id),
  boxDiffsToDecide: async (c) => (await import('@/lib/treasury/paid-from-decide')).boxDiffsToDecide(c.user),
  cashCountsToApprove: async (c) => prisma.cashCount.count({ where: { status: 'PENDING', countedById: { not: c.user.id }, accountId: { in: await accountIds(c) } } }),
  expensesToApprove: async (c) => prisma.expense.count({ where: { isApproved: false, isDeleted: false, ...campusWhere(c.places), ...(c.user.role === 'SUPER_ADMIN' ? {} : { OR: [{ recordedByUserId: null }, { recordedByUserId: { not: c.user.id } }] }) } }),
  transfersToApprove: async (c) => prisma.moneyTransfer.count({ where: { status: 'PENDING', createdById: { not: c.user.id }, fromAccountId: { in: await accountIds(c) } } }),
  cashBoxesNotCounted: async (c) => {
    const s = await getTreasurySettings()
    const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }))
    if (!s.dailyCloseRequired || hour < s.closeAfterHour) return 0
    const boxes = await prisma.moneyAccount.findMany({ where: { kind: 'CASH', isActive: true, id: { in: await accountIds(c) } }, select: { id: true } })
    if (!boxes.length) return 0
    const done = await prisma.cashCount.findMany({ where: { accountId: { in: boxes.map((b) => b.id) }, date: day(c.today) }, select: { accountId: true } })
    return boxes.filter((b) => !done.some((d) => d.accountId === b.id)).length
  },
  budgetOver: async (c) => (await import('@/lib/budget/engine')).overBudgetCount(c.user),
  cashForecastLow: async (c) => (await import('@/lib/finance/engine')).forecastNegativeCount(c.user),
  bankNotReconciled: async (c) => prisma.moneyMovement.count({ where: { reconciledAt: null, date: { lt: new Date(Date.now() - 7 * 86_400_000), gte: new Date(Date.now() - 90 * 86_400_000) }, account: { kind: { not: 'CASH' }, ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }) } } }),
  payrollToDecide: async (c) => (await import('@/lib/payroll/engine')).payrollToDecide(c.user),
  needInstructor: async (c) => (await import('@/lib/teachers/needed')).neededCount(c.places),
  candidatesDue: async () => (await import('@/lib/hiring/engine')).candidatesDue(),
  visitsToWrite: async (c) => (await import('@/lib/quality/engine')).visitsToWrite(c.user.id),
  printsBad: async () => (await import('@/lib/prints/engine')).badPapers(),
  exitsOpen: async () => (await import('@/lib/staff/exit')).exitsOpen(),
  payrollReady: async (c) => (await import('@/lib/payroll/engine')).payrollReady(c.user),
  monthNotClosed: async (c) => (await import('@/lib/month-close/engine')).lastMonthOpenCount(c.user),
  oneToOneRequests: async (c) => prisma.oneToOneRequest.count({ where: { state: 'NO_TEACHER', ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }) } }),
  oneToOneEvents: async (c) => {
    const rows = await prisma.oneToOneEvent.findMany({ where: { state: { in: ['OPEN', 'WAITING_SUB'] } }, select: { classSectionId: true } })
    if (!rows.length || c.places.all) return rows.length
    const ok = new Set((await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId) }, campusId: inIds(c.places.campusIds) }, select: { id: true } })).map((g) => g.id))
    return rows.filter((r) => ok.has(r.classSectionId)).length
  },
  oneToOneNoTeacher: async (c) => prisma.classSection.count({ where: { kind: 'ONE_TO_ONE', status: 'ACTIVE', isActive: true, ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }), subjectOfferings: { some: { teacher: { isActive: false } } } } }),
  videoSuspicious: async () => (await (await import('@/lib/videos/engine')).suspiciousViewers()).length,
  recordedEnding: async (c) => prisma.classSection.count({ where: { kind: 'RECORDED', isActive: true, accessPlan: 'SUBSCRIPTION', accessEndsAt: { gte: new Date(), lt: new Date(Date.now() + 7 * 86_400_000) }, ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }) } }),
  oneToOneOffers: async (c) => (c.teacherId ? prisma.oneToOneRequest.count({ where: { state: 'OFFERED', teacherId: c.teacherId } }) : 0),
  sessionsWithoutRoom: async (c) => {
    const places = await prisma.campus.findMany({ where: { roomMode: 'FIXED', isActive: true, ...(c.places.all ? {} : { id: inIds(c.places.campusIds) }) }, select: { id: true } })
    const { bookingsAt } = await import('@/lib/rooms/engine')
    let n = 0
    for (const p of places) n += (await bookingsAt(p.id)).filter((b) => !b.roomId).length
    return n
  },
  moneyNotPlaced: async (c) => prisma.moneyMovement.count({ where: { accountId: null, ...(c.places.all ? {} : { campusId: inIds(c.places.campusIds) }) } }),
  mySessionsToday: async (c) => (await c.occ()).reduce((s, g) => s + g.occurrences.filter((o) => o.date === c.today && ['SCHEDULED', 'NOT_STARTED', 'HELD'].includes(o.status)).length, 0),
  // G2: «we did it» claims of children in the person's groups (instructor) / places (staff), only while «نوفا» is on
  novaClaims: async (c) => {
    if (!(await (await import('@/lib/nova/engine')).novaOn())) return 0
    const claims = await prisma.novaChallengeEntry.findMany({ where: { status: 'CLAIMED' }, select: { studentId: true }, take: 500 })
    if (!claims.length) return 0
    const groups = c.teacherId ? c.myGroups : await c.groups()
    const kids = new Set((await prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', studentId: { in: claims.map((x) => x.studentId) }, ...(groups ? { classSectionId: { in: groups } } : {}) }, select: { studentId: true } })).map((x) => x.studentId))
    return claims.filter((x) => kids.has(x.studentId)).length
  },
  // G3: store rewards a child took, waiting to be handed over (children in the person's groups / places)
  novaToHand: async (c) => {
    if (!(await (await import('@/lib/nova/engine')).novaOn())) return 0
    const w = await prisma.novaRedeem.findMany({ where: { status: 'REQUESTED' }, select: { studentId: true }, take: 500 })
    if (!w.length) return 0
    const groups = c.teacherId ? c.myGroups : await c.groups()
    const kids = new Set((await prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', studentId: { in: w.map((x) => x.studentId) }, ...(groups ? { classSectionId: { in: groups } } : {}) }, select: { studentId: true } })).map((x) => x.studentId))
    return w.filter((x) => kids.has(x.studentId)).length
  },
  // G1 (S1619): a group held today with no star yet (only while «نوفا» is on)
  novaNoStar: async (c) => {
    if (!c.teacherId || !(await (await import('@/lib/nova/engine')).novaOn())) return 0
    const held = (await c.occ()).filter((g) => g.occurrences.some((o) => o.date === c.today && o.status === 'HELD')).map((g) => g.id)
    if (!held.length) return 0
    const starred = new Set((await prisma.novaPoint.findMany({ where: { groupId: { in: held }, day: c.today, source: 'STAR', voidedAt: null }, select: { groupId: true } })).map((r) => r.groupId))
    return held.filter((id) => !starred.has(id)).length
  },
  myMissingAttendance: async (c) => (await c.occ()).reduce((s, g) => s + g.occurrences.filter((o) => o.status === 'MISSING').length, 0),
  homeworkToGrade: async (c) => prisma.assignmentSubmission.count({ where: { status: 'SUBMITTED', classSectionId: inIds(c.teacherId ? c.myGroups : await c.groups()) ?? undefined } }),
  substituteRequests: async (c) => (c.teacherId ? prisma.substituteAssignment.count({ where: { substituteTeacherId: c.teacherId, status: 'PENDING_SUBSTITUTE_APPROVAL', date: { gte: day(c.today) } } }) : 0),
}

async function studentIn(c: Ctx) {
  const s = await c.students()
  return s ? { studentId: inIds(s) } : {}
}
async function groupIn(c: Ctx) {
  const g = await c.groups()
  return g ? { classSectionId: inIds(g) } : {}
}

/** The person's tasks for today (count > 0), urgent first. */
export async function todayTasks(user: { id: string; role: string }): Promise<TodayTask[]> {
  const role = user.role
  const defs: TaskDef[] = tasksFor(role, (r, a) => checkPermission(role, r, a))
  if (!defs.length) return []
  const today = cairoToday()
  const places = await loadPlaces(user)
  const teacher = role === 'TEACHER' ? await getTeacherByUserId(user.id) : null
  const myGroups = teacher ? await getTeacherClassSectionIds(teacher.id) : []
  const groups = memo(() => (teacher ? Promise.resolve(myGroups) : visibleGroupIds(places)))
  const ctx: Ctx = {
    user, places, today, teacherId: teacher?.id ?? null, myGroups, groups,
    students: memo(() => visibleStudentIds(places)),
    // sessions from 7 days ago to today: missing attendance (instructor: the last week), finished months, today's sessions
    occ: memo(async () => {
      const ids = await groups()
      if (ids && !ids.length) return []
      return occurrencesFor(ids ? { groupIds: ids } : {}, addDays(today, -7), today)
    }),
  }
  const out: TodayTask[] = []
  for (const d of defs) {
    let count = 0
    try { count = await COUNTERS[d.key](ctx) } catch (err) { console.error('[TODAY]', d.key, err) }
    if (count > 0) out.push({ key: d.key, en: d.en, ar: d.ar, href: taskHref(d, role), urgent: !!d.urgent, count })
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent))
}
