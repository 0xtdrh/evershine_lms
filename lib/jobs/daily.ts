/**
 * Phase C: everything that runs once a day, from ONE cron (Vercel Hobby allows
 * only 2 crons: db-backup + this). Each part is independent and never stops
 * the others. Safe to run twice: birthdays are greeted once per person per
 * year, the morning summary once per day (AppSetting jobs.daily.summaryDate).
 * Portable: any scheduler can call GET /api/cron/daily with the CRON_SECRET.
 * Server-only.
 */

import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { lowBalanceAlerts } from '@/lib/wallet/engine'
import { runBirthdayJob } from '@/lib/birthdays/birthdays'
import { notifyUsers, isEventOn } from '@/lib/notifications/events'
import { managerMetrics } from '@/lib/insights/insights'

/** Managers get today's key numbers once a day (Super Admin / Admin: their scope; branch managers: their branch). */
export async function morningSummary(force = false) {
  const today = cairoToday()
  if (!force && (await getSetting<string>('jobs.daily.summaryDate', '')) === today) return { skipped: true, sent: 0 }
  if (!(await isEventOn('MORNING_SUMMARY'))) return { skipped: true, sent: 0 }
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] } },
    select: { id: true, role: true, admin: { select: { campusId: true } }, branchManager: { select: { campusId: true } } },
  })
  const cache = new Map<string, string>()
  let sent = 0
  for (const u of users) {
    const campusId = u.role === 'SUPER_ADMIN' ? null : u.admin?.campusId ?? u.branchManager?.campusId ?? null
    const k = campusId ?? 'ALL'
    if (!cache.has(k)) {
      const m = await managerMetrics(campusId)
      const pick = (key: string) => m.find((x) => x.key === key)
      // Short: a notification holds 190 characters.
      const s = pick('sessions')
      const lines = [
        `Sessions today: ${s?.value ?? 0}${s?.hint && !s.hint.startsWith('all') ? ` (${s.hint})` : ''}`,
        `Overdue invoices: ${pick('overdue')?.value ?? 0}`,
        `Waiting for you: ${pick('waiting')?.value ?? 0}`,
        `Collected: ${pick('collection')?.value ?? '—'}`,
      ]
      cache.set(k, lines.join(' · '))
      // owner 5/12: the Arabic text too (the bell shows it when the screen is Arabic)
      cache.set(`${k}:ar`, [
        `حصص النهارده: ${s?.value ?? 0}${s?.hintAr && !s.hint?.startsWith('all') ? ` (${s.hintAr})` : ''}`,
        `فواتير متأخرة: ${pick('overdue')?.value ?? 0}`,
        `مستنياك: ${pick('waiting')?.value ?? 0}`,
        `المحصّل: ${pick('collection')?.value ?? '—'}`,
      ].join(' · '))
    }
    sent += await notifyUsers([u.id], 'MORNING_SUMMARY', { title: `Good morning — ${today}`, titleAr: `صباح الخير — ${today}`, message: cache.get(k)!, messageAr: cache.get(`${k}:ar`), relatedId: null })
  }
  await setSetting('jobs.daily.summaryDate', today)
  return { skipped: false, sent }
}

export async function runDailyJobs(opts: { forceSummary?: boolean } = {}) {
  const out: Record<string, unknown> = { date: cairoToday() }
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      out[name] = await fn()
    } catch (err) {
      console.error(`[DAILY_JOB:${name}]`, err)
      out[name] = { error: true }
    }
  }
  await step('walletAlerts', () => lowBalanceAlerts())
  await step('birthdays', () => runBirthdayJob())
  await step('morningSummary', () => morningSummary(opts.forceSummary))
  // owner 5/12: the owner's WhatsApp summary (when switched on, owner board → «ملخص الصبح»)
  await step('ownerSummary', async () => (await import('@/lib/owner-summary/engine')).sendOwnerSummary())
  await step('complaints', async () => (await import('@/lib/complaints/engine')).sweepComplaints(true))
  await step('assignments', async () => (await import('@/lib/assignments/engine')).assignmentReminders())
  await step('profileRecaps', async () => (await import('@/lib/profile/engine')).anniversaryRecaps())
  await step('passport', async () => (await import('@/lib/passport/engine')).evaluateRecentStudents())
  await step('sessionReports', async () => (await import('@/lib/session-reports/engine')).sweepSessionReports(true))
  await step('partnerContracts', async () => (await import('@/lib/partners/engine')).partnerContractAlerts())
  // S803: a partner whose people stopped opening the portal
  await step('partnerSleep', async () => (await import('@/lib/partner-portal/staff')).partnerSleepJob())
  // partners B2: monthly statement, approve after N days with no objection, late reminders
  await step('partnerMoney', async () => (await import('@/lib/partner-portal/money')).partnerMoneyJob())
  // S2405 + S2413 (owner 24/12): the month's report to every partner by itself, with the statement made just above in ONE message
  await step('partnerReports', async () => (await import('@/lib/partner-portal/report-send')).partnerReportJob())
  await step('partnerAttendance', async () => (await import('@/lib/partner-portal/attendance-send')).partnerAttendanceJob())
  await step('treasury', async () => (await import('@/lib/treasury/sync')).syncMovements(true))
  await step('announcements', async () => (await import('@/lib/announcements/engine')).deliverDue(true))
  await step('oneToOneOffers', async () => (await import('@/lib/one-to-one/requests')).sweepOffers())
  await step('oneToOneHolds', async () => (await import('@/lib/one-to-one/sessions')).sweepHolds())
  await step('videos', async () => (await import('@/lib/videos/engine')).videoDailyJob())
  await step('studentFreezes', async () => (await import('@/lib/student-requests/engine')).freezeSweep())
  await step('guarantee', async () => (await import('@/lib/guarantee/engine')).guaranteeDailyJob())
  // owner 5/12: welcome, «how was it?» and the day-7 summary for new families
  await step('firstWeek', async () => (await import('@/lib/first-week/engine')).firstWeekDailyJob())
  // batch B 5/12: instalment schedules, due dates follow the next part, reminders before each part
  // step 4 (owner 4/12): tell people whose temporary permission ends within a day
  await step('temporaryGrants', async () => (await import('@/lib/permissions/temporary')).temporaryGrantsJob())
  await step('installments', async () => (await import('@/lib/installments/engine')).installmentsDailyJob())
  // S659 (owner 9/12): one morning push for families who got notifications during the quiet hours
  await step('quietSummary', async () => (await import('@/lib/quiet/engine')).quietSweep(new Date(), true))
  await step('whatsappQueue', async () => (await import('@/lib/whatsapp/engine')).waQueueSweep(true))
  await step('novaChallenges', async () => (await import('@/lib/nova/challenges')).challengesSweep())
  await step('novaEvents', async () => (await import('@/lib/nova/learning')).eventPointsSweep()) // S2050
  await step('dailyMonth', async () => (await import('@/lib/daily/insights')).monthlySweep())
  await step('dailySales', async () => (await import('@/lib/daily/sales')).salesDailyJob())
  // S661 (owner 9/12): two days before an ordinary invoice is due — the exact amount left after the wallet
  // S963 (owner 14/12): 3 days and 1 day before an unpaid platform fee closes the lessons
  // S971 (on since the owner's yes 15/12; a switch in Fees & charges): the wallet pays first, then whoever is left is warned
  await step('walletBeforeLock', async () => (await import('@/lib/fees-extra/lock')).walletBeforeLockJob())
  await step('lessonsLock', async () => (await import('@/lib/fees-extra/lock')).lockWarningsJob())
  await step('invoiceDueSoon', async () => (await import('@/lib/fees/due-reminders')).invoiceDueRemindersJob())
  await step('community', async () => (await import('@/lib/community/engine')).communityDailyJob())
  await step('leaves', async () => (await import('@/lib/leaves/engine')).leavesDailyJob())
  await step('lastDays', async () => (await import('@/lib/staff/engine')).lastDaysDailyJob())
  await step('staffFile', async () => (await import('@/lib/staff/hr-engine')).staffFileDailyJob())
  await step('work', async () => (await import('@/lib/work/engine')).workDailyJob())
  await step('learningFollowUp', async () => (await import('@/lib/followup/engine')).followUpSweep())
  // S1720 / S1725 (owner 21/12): each group's loss check (before the automatic tasks, which read it) + the monthly «record the expenses»
  await step('groupLoss', async () => (await import('@/lib/loss/engine')).lossSweep())
  await step('branchExpenses', async () => (await import('@/lib/loss/engine')).expensesReminderJob())
  // S2771: an exam left open past its time is closed with what was answered
  await step('lessonExams', async () => (await import('@/lib/exam/engine')).closeLateExams())
  // 3-أ: forgotten live lessons are closed, planned sessions taught without the live screen are written down
  await step('lessonQuality', async () => (await import('@/lib/lesson-plan/quality')).qualityDaily())
  await step('workAuto', async () => (await import('@/lib/work/auto-engine')).autoTasksSweep())
  await step('workReminders', async () => (await import('@/lib/work/extras-engine')).remindersJob())
  await step('weekly', async () => { const w = await import('@/lib/weekly/engine'); return { ...(await w.checkinReminder()), ...(await w.weeklySweep(true)) } })
  await step('workWeekly', async () => (await import('@/lib/work/extras-engine')).weeklySummary())
  await step('giftRewards', async () => (await import('@/lib/recorded/gift-engine')).giftRewards())
  await step('registerFollowUp', async () => (await import('@/lib/register/funnel')).followUpUnfinished())
  // د6: «finish your registration» (S417) + seat offers that ended go to the next family in the queue (S421)
  await step('registerFollow', async () => (await import('@/lib/register/follow-engine')).followDaily())
  // 1-ج: temporary times — tell families N days before, the day before, and «back to normal» after the period
  await step('inventory', async () => (await import('@/lib/inventory/overview')).inventoryDailyJob())
  // S2738: what the packages promise becomes tasks; a05: makeup sessions nobody marked
  await step('familyPackages', async () => (await import('@/lib/family-packages/engine')).packagesDailyJob())
  await step('schedulePeriods', async () => (await import('@/lib/periods/engine')).periodsDailyJob())
  // events (owner 18/12): the 24 h reminders of tomorrow's events (the 3 h one runs from the badge poll)
  await step('eventReminders', async () => (await import('@/lib/events/engine')).remindDue(new Date(), true))
  await step('eventGuests', async () => (await import('@/lib/events/guest-staff')).sweepGuests(new Date(), true))
  // events batch 5: the team's evening message, the show day, ratings, the weather, «make a second date»
  await step('eventCrew', async () => (await import('@/lib/events/sweep')).crewSweep(new Date(), true))
  // events batch 4 (S1397, S1400): kept seats about to end, a partner that did not rate us
  await step('eventPartners', async () => (await import('@/lib/events/partners')).partnerSweep(new Date()))
  // S1402: passes past their day end; a week before, the family hears what is left
  await step('eventPasses', async () => (await import('@/lib/events/passes')).passSweep())
  // S1404: camps paid in parts — a late part is reminded once, an unpaid booking is cancelled the day before
  await step('eventParts', async () => (await import('@/lib/events/parts')).partsSweep())
  await step('eventGo', async () => (await import('@/lib/events/go')).goSweep(new Date(), true))
  // events batch 3: «few seats» and «offer ends» posts, then each event to the children living its moment (S1272, S1293)
  await step('eventPosts', async () => (await import('@/lib/events/marketing')).sweepPosts(new Date(), true))
  await step('eventInvites', async () => (await import('@/lib/events/invites')).inviteSweep(new Date(), true))
  await step('crm', async () => (await import('@/lib/crm/engine')).crmDailyJob())
  await step('bookings', async () => (await import('@/lib/bookings/engine')).syncBookings(true))
  await step('scheduleWishes', async () => (await import('@/lib/register/wish-engine')).matchWishes())
  await step('groupEntry', async () => (await import('@/lib/groups/entry')).releaseAllAwaiting())
  await step('groupStart', async () => (await import('@/lib/groups/start')).startAlerts())
  await step('nextMonth', async () => (await import('@/lib/groups/start')).nextMonthDeadlines())
  // F14: finished months move by themselves (switch in Renewals)
  await step('autoAdvance', async () => (await import('@/lib/groups/auto-advance')).autoAdvanceGroups())
  // owner 13/12: incomplete next months — ended seat offers go to the next family, a wait that ended goes to the managers
  await step('gatherings', async () => (await import('@/lib/groups/gathering')).gatheringSweep())
  await step('recordedCourses', async () => (await import('@/lib/recorded/engine')).recordedDailyJob())
  // 9-ب: families are told once when a free course opens for their child
  await step('openCourses', async () => (await import('@/lib/recorded/open')).announceOpenCourses())
  // S73: tell the family the day a lesson of a recorded course opens
  await step('dripLessons', async () => (await import('@/lib/recorded/drip-job')).dripDailyJob())
  // S905 (owner 12/12): a lesson coming out today — the families are told the time in the morning
  await step('releaseLessons', async () => (await import('@/lib/recorded/release-engine')).releaseDayJob())
  // 9-ب batch 2: certificates hidden for an unpaid invoice come out once the group is paid
  await step('certificatesPaid', async () => (await import('@/lib/certificates/policy-engine')).releasePaid())
  // owner 11/12: event certificates waiting for their ceremony day are shown on that day
  await step('certificateCeremonies', async () => (await import('@/lib/certificates/policy-engine')).revealDueCeremonies())
  // S711: a manager is reminded of certificates waiting for approval longer than the setting
  await step('certificateApprovalReminder', async () => (await import('@/lib/certificates/reminders')).remindApprovals())
  // S714: instructor certificates ending soon → reminder; ended qualifications drop from the qualified list
  await step('staffCertificates', async () => (await import('@/lib/certificates/staff-certs')).staffCertDailyJob())
  // night 25/12: the saved answers of «one press = one save» are kept two days
  await step('requestKeys', async () => (await import('@/lib/http/once')).cleanOldRequests())
  await step('websiteIps', async () => (await import('@/lib/site/analytics')).wipeOldVisitorIps())
  await step('monthClose', async () => (await import('@/lib/month-close/engine')).autoCloseLastMonth())
  // S1 (owner 7/12): the money rules every night; any broken rule → a security alert to every Super Admin
  await step('moneyCheck', async () => (await import('@/lib/health/money-check')).nightlyMoneyCheck())
  // S2433 (owner 24/12): LAST — the notifications set to «the owner gets a summary only» go out as ONE summary
  // S1731: the weekly summary (once, on the day chosen in the schools board settings)
  await step('schoolsWeekly', async () => (await import('@/lib/schools/board')).weeklySummary())
  // S2764: one message for the team — the instructor's week (Saturday) and everybody's month (the 2nd)
  await step('teamWeek', async () => (await import('@/lib/notifications/team-rhythm')).instructorWeek())
  await step('teamMonth', async () => (await import('@/lib/notifications/team-rhythm')).monthMessages())
  await step('newStudentCredits', async () => (await import('@/lib/payroll/engine')).syncCredits())
  await step('makeups', async () => (await import('@/lib/makeup/engine')).makeupDailyJob())
  await step('ownerDigest', async () => (await import('@/lib/notifications/recipients')).ownerDigestJob())
  return out
}
