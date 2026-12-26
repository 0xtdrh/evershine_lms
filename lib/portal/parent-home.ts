/**
 * Phase 2 (owner 28/11, mockup «مزيج أ + ب»): the parent's mobile home in ONE request.
 * - needs: what waits for the parent (money due in 7 days or late, «continuing next month?», session ratings, surveys,
 *   announcements to confirm) — each with the place to answer it.
 * - children: a card per child (course · level, cycle progress, next session, attendance %, stamps, open homework).
 * - timeline: today and tomorrow's sessions of all the children.
 * - news: the last 7 days (stamps, session reports sent).
 * Never money of other families, never instructor names (portal rule). Server-only. Pure maths: ./parent-home-calc.ts.
 */

import { prisma } from '@/lib/prisma'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { studentUpcomingSessions } from '@/lib/schedule/student-upcoming'
import { cycleProgress } from '@/lib/groups/renewal'
import { askedFamily, dueRatings } from '@/lib/course-rating/engine'
import { isYoungChild, pendingSessionRatings, pendingSurveys } from '@/lib/ratings/engine'
import { studentAssignments } from '@/lib/assignments/engine'
import { cairoMonthStart, cairoToday } from '@/lib/dates/cairo'
import { ageOn } from '@/lib/profile/rules'
import { getFinanceSettings } from '@/lib/fees/payment-settings'
import { attendancePercent, foldInvoices, helpTip, invoiceNeed, kidStatus, orderNeeds, type Need } from './parent-home-calc'
import { kidHighlight, kidNow, orderKidsFixed } from './kid-now'

const DAY = 86_400_000
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10)

export async function parentHome(userId: string) {
  const kids = await getChildrenForGuardianUser(userId)
  const today = cairoToday()
  const tomorrow = addDays(today, 1)
  if (!kids.length) return { today, children: [], needs: [] as Need[], timeline: [], news: [], contact: null }
  const ids = kids.map((k) => k.id)
  const name = new Map(kids.map((k) => [k.id, k.firstName]))
  // X13: areas the branch switched off for this parent (separated parents)
  const { childrenWithout } = await import('@/lib/family/access')
  const [noMoney, noReq, noLearn, noMedia] = await Promise.all([childrenWithout(userId, 'MONEY'), childrenWithout(userId, 'REQUESTS'), childrenWithout(userId, 'LEARNING'), childrenWithout(userId, 'MEDIA')])
  const only = (off: string[]) => ids.filter((i) => !off.includes(i))

  const [students, invoices, renewals, recips, stamps, reports, stampCounts] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, gender: true, profilePicture: true, dateOfBirth: true, schoolName: true, regularSchoolGrade: true, campusId: true } }),
    prisma.feeInvoice.findMany({
      where: { studentId: { in: only(noMoney) }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
      select: { id: true, studentId: true, totalAmount: true, paidAmount: true, dueDate: true },
      orderBy: { dueDate: 'asc' }, take: 40,
    }),
    prisma.renewalRequest.findMany({ where: { studentId: { in: only(noReq) }, status: { in: ['PENDING', 'YES', 'NO'] } }, select: { id: true, studentId: true, classSectionId: true, discountAssignmentId: true, status: true } }),
    prisma.announcementRecipient.findMany({ where: { userId, ackAt: null, announcement: { requireAck: true, status: 'PUBLISHED' } }, select: { id: true, announcement: { select: { id: true, title: true, titleAr: true } } }, take: 5 }),
    prisma.studentStamp.findMany({ where: { studentId: { in: ids }, awardedAt: { gte: new Date(Date.now() - 7 * DAY) } }, orderBy: { awardedAt: 'desc' }, take: 8, include: { stamp: { select: { nameEn: true, nameAr: true, icon: true } } } }),
    prisma.sessionReportStudent.findMany({ where: { studentId: { in: only(noLearn) }, report: { status: 'SENT', sentAt: { gte: new Date(Date.now() - 7 * DAY) } } }, orderBy: { updatedAt: 'desc' }, take: 8, select: { id: true, studentId: true, readAt: true, report: { select: { id: true, sentAt: true } } } }),
    prisma.studentStamp.groupBy({ by: ['studentId'], where: { studentId: { in: ids } }, _count: { _all: true } }),
  ])
  // S2663: a parent who must not collect a child sees no «waiting for you» (nor who collected him)
  const noPickup = await (await import('@/lib/pickup/blocked')).blockedForUser(userId, ids)
  // S75 reports: interactive activities finished in the last 7 days (videos, HTML lesson files, H5P)
  const acts = await prisma.h5PResult.findMany({ where: { studentId: { in: only(noLearn) }, completed: true, updatedAt: { gte: new Date(Date.now() - 7 * DAY) } }, orderBy: { updatedAt: 'desc' }, take: 6, select: { id: true, studentId: true, blockId: true, score: true, maxScore: true, flag: true, updatedAt: true } })
  const actBlocks = acts.length ? await prisma.curriculumBlock.findMany({ where: { id: { in: acts.map((a) => a.blockId) } }, select: { id: true, type: true, titleEn: true, titleAr: true } }) : []

  // ── what waits for the parent ──
  const needs: Need[] = []
  for (const inv of invoices) {
    const n = invoiceNeed({ id: inv.id, studentId: inv.studentId, total: Number(inv.totalAmount), paid: Number(inv.paidAmount), dueDate: inv.dueDate }, today, name.get(inv.studentId) ?? '')
    if (n) needs.push(n)
  }
  // only questions of groups still running (same rule as /api/guardian-portal/renewals)
  const liveGroups = new Set((await prisma.classSection.findMany({ where: { id: { in: renewals.map((r) => r.classSectionId) }, status: 'ACTIVE' }, select: { id: true } })).map((g) => g.id))
  // S596 (owner 9/12): an answer can still change while the month is open — shown as a line in the child's card
  // final test 12/12: a child with an open question (a newer group) shows no older answer next to «محتاج ردك»
  const stillAsked = new Set(renewals.filter((x) => liveGroups.has(x.classSectionId) && x.status === 'PENDING').map((r) => r.studentId))
  const answered = new Map(renewals.filter((x) => liveGroups.has(x.classSectionId) && x.status !== 'PENDING' && !stillAsked.has(x.studentId)).map((r) => [r.studentId, r.status as 'YES' | 'NO']))
  for (const r of renewals.filter((x) => liveGroups.has(x.classSectionId) && x.status === 'PENDING')) needs.push({ kind: 'RENEWAL', id: r.id, studentId: r.studentId, child: name.get(r.studentId) ?? '', early: !!r.discountAssignmentId })
  const perChild = await Promise.all(ids.map(async (id) => {
    const [ratings, surveys, upcoming, homework, held, enrol] = await Promise.all([
      // the parent rates sessions only for young children (older ones rate their own) — same rule as /api/ratings/parent
      isYoungChild(id).then((young) => (young ? pendingSessionRatings(id) : [])).catch(() => []),
      Promise.all([pendingSurveys(id), dueRatings(id), askedFamily(id)]).then((x) => x.flat() as unknown[]).catch(() => [] as unknown[]),
      studentUpcomingSessions(id, { days: 14, limit: 6 }).catch(() => null),
      studentAssignments(id).catch(() => []),
      // S2552: «no group yet» stood under the welcome card of the very group whose seat is held
      prisma.studentEnrollment.count({ where: { studentId: id, status: 'AWAITING_PAYMENT', classSection: { status: 'ACTIVE' } } }).then((n) => n > 0),
      // C03 (11/12): a live group first; a recorded course (no sessions) only when it is the child's only one
      prisma.studentEnrollment.findMany({
        where: { studentId: id, status: 'ACTIVE', classSection: { status: 'ACTIVE' } }, orderBy: { createdAt: 'desc' }, take: 10,
        select: { classSectionId: true, classSection: { select: { kind: true, currentCycleNumber: true, level: { select: { name: true, numberOfMonths: true, subject: { select: { name: true } } } } } } },
      }).then((rows) => rows.find((r) => r.classSection.kind !== 'RECORDED') ?? rows[0] ?? null),
    ])
    return { id, ratings, surveys, upcoming, homework, held, enrol }
  }))
  for (const c of perChild) {
    if (c.ratings.length) needs.push({ kind: 'RATING', id: `rate-${c.id}`, studentId: c.id, child: name.get(c.id) ?? '', count: c.ratings.length })
    if (c.surveys.length) needs.push({ kind: 'SURVEY', id: `survey-${c.id}`, studentId: c.id, child: name.get(c.id) ?? '', count: c.surveys.length })
  }
  for (const a of recips) needs.push({ kind: 'ANNOUNCEMENT', id: a.announcement.id, studentId: null, child: '', title: a.announcement.title, titleAr: a.announcement.titleAr })

  // ── the children's cards ──
  const attendance = await Promise.all(ids.map(async (id) => {
    const rows = await prisma.enrollmentAttendanceRecord.groupBy({ by: ['status'], where: { studentEnrollment: { studentId: id, status: 'ACTIVE' } }, _count: { _all: true } })
    return [id, attendancePercent(rows.map((r) => ({ status: r.status, count: r._count._all })))] as const
  }))
  const attOf = new Map(attendance)
  // S605 (9/12): absences this Cairo month (learning hidden from this parent → not counted)
  const absRows = only(noLearn).length ? await prisma.enrollmentAttendanceRecord.groupBy({
    by: ['studentEnrollmentId'],
    where: { status: 'ABSENT', attendanceDate: { gte: cairoMonthStart(today.slice(0, 7)) }, studentEnrollment: { studentId: { in: only(noLearn) } } },
    _count: { _all: true },
  }) : []
  const enrOf = absRows.length ? new Map((await prisma.studentEnrollment.findMany({ where: { id: { in: absRows.map((r) => r.studentEnrollmentId) } }, select: { id: true, studentId: true } })).map((e) => [e.id, e.studentId])) : new Map<string, string>()
  const absentOf = new Map<string, number>()
  for (const r of absRows) { const sid = enrOf.get(r.studentEnrollmentId); if (sid) absentOf.set(sid, (absentOf.get(sid) ?? 0) + r._count._all) }
  const stampsOf = new Map(stampCounts.map((s) => [s.studentId, s._count._all]))
  // S65 (28/11): a running freeze / stop of each child (the card says «frozen until …» + «ask to come back»)
  const paused = await prisma.studentRequest.findMany({
    where: { studentId: { in: ids }, kind: { in: ['FREEZE', 'STOP'] }, status: { in: ['PENDING', 'APPROVAL', 'DONE'] }, returnedAt: null },
    orderBy: { createdAt: 'desc' }, select: { studentId: true, kind: true, status: true, returnDate: true, effectiveAt: true, expiredAt: true, backAskedAt: true, classSectionId: true },
  })
  // started = the child is really out of that group (an end-of-month freeze starts when the month ends) — same rule as the requests page
  const activeIn = new Set((await prisma.studentEnrollment.findMany({ where: { studentId: { in: ids }, status: 'ACTIVE', classSection: { status: 'ACTIVE' } }, select: { studentId: true, classSectionId: true } })).map((e) => `${e.studentId}|${e.classSectionId}`))
  // ── piece 3 (owner 9/12): today's attendance + pickup, excuses already sent, this week's lesson + work photo ──
  const clockOf = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' })
  const [todayRecs, pickups, sentExcuses, weekReports, weekPhotos] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: new Date(`${today}T00:00:00Z`), studentEnrollment: { studentId: { in: ids } } }, select: { status: true, createdAt: true, studentEnrollment: { select: { studentId: true } } } }),
    prisma.pickupLog.findMany({ where: { day: today, studentId: { in: ids } }, orderBy: { endedAt: 'desc' }, select: { studentId: true, endedAt: true, handedAt: true, handedToName: true, walkedAlone: true } }),
    prisma.absenceExcuse.findMany({ where: { studentId: { in: ids }, sessionDate: { gte: new Date(`${today}T00:00:00Z`) }, status: { in: ['PENDING', 'APPROVED'] } }, select: { studentId: true, classSectionId: true, sessionDate: true } }),
    prisma.sessionReportStudent.findMany({ where: { studentId: { in: only(noLearn) }, report: { status: 'SENT', sentAt: { gte: new Date(Date.now() - 7 * DAY) }, sessionNumber: { not: null } } }, orderBy: { report: { sessionDate: 'desc' } }, select: { studentId: true, report: { select: { id: true, classSectionId: true, sessionNumber: true } } } }),
    prisma.buildPhoto.findMany({ where: { studentId: { in: only(noLearn).filter((i) => !noMedia.includes(i)) }, status: 'APPROVED', createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, orderBy: { createdAt: 'desc' }, select: { id: true, studentId: true } }),
  ])
  const lessonOf = new Map<string, { en: string; ar: string; reportId: string }>()
  for (const r of weekReports) {
    if (lessonOf.has(r.studentId)) continue
    const { groupLessons } = await import('@/lib/lms/engine')
    const gl = await groupLessons(r.report.classSectionId).catch(() => null)
    const cur = gl?.sessions.find((x) => x.number === gl.range.from - 1 + (r.report.sessionNumber ?? 0))
    if (cur && (cur.titleAr || cur.titleEn)) lessonOf.set(r.studentId, { en: cur.titleEn || cur.titleAr, ar: cur.titleAr || cur.titleEn, reportId: r.report.id })
  }
  const pauseOf = new Map<string, (typeof paused)[number]>()
  for (const p of paused) if (!pauseOf.has(p.studentId)) pauseOf.set(p.studentId, p)
  const children = await Promise.all(students.map(async (s) => {
    const c = perChild.find((x) => x.id === s.id)!
    const g = c.enrol?.classSection
    const recordedOnly = g?.kind === 'RECORDED'
    const prog = c.enrol && !recordedOnly ? await cycleProgress(c.enrol.classSectionId).catch(() => null) : null
    const next = c.upcoming?.sessions.find((x) => x.status === 'SCHEDULED') ?? null
    const nextAfterToday = c.upcoming?.sessions.find((x) => x.status === 'SCHEDULED' && x.date > today) ?? null
    const rec = todayRecs.find((r) => r.studentEnrollment.studentId === s.id)
    const pk = noPickup.has(s.id) ? undefined : pickups.find((p) => p.studentId === s.id)
    const excuseFor = (d: string, gid: string) => sentExcuses.some((e) => e.studentId === s.id && e.classSectionId === gid && e.sessionDate.toISOString().slice(0, 10) === d)
    const hwItems = noLearn.includes(s.id) ? [] : c.homework.flatMap((g2) => g2.items).filter((i) => (i.status === 'TODO' || i.status === 'DRAFT' || i.status === 'RETURNED') && i.dueAt)
    const dueDay = (i: { dueAt: Date | string | null }) => new Date(i.dueAt as Date).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
    const now = kidNow({
      clock: clockOf(new Date()),
      today: (c.upcoming?.sessions ?? []).filter((x) => x.date === today).map((x) => ({ time: x.time, status: x.status })),
      next: nextAfterToday ? { date: nextAfterToday.date, time: nextAfterToday.time } : null,
      attendance: rec && !noLearn.includes(s.id) ? { status: rec.status, at: rec.status === 'PRESENT' || rec.status === 'LATE' ? clockOf(rec.createdAt) : null } : null,
      pickup: pk ? { endedAt: clockOf(pk.endedAt), handedAt: pk.handedAt ? clockOf(pk.handedAt) : pk.walkedAlone ? clockOf(pk.endedAt) : null, by: pk.handedToName ?? null } : null,
      excuseNext: next && excuseFor(next.date, next.groupId) ? { date: next.date, time: next.time } : null,
      homeworkDueToday: hwItems.filter((i) => dueDay(i) === today).length,
      homeworkDueTomorrow: hwItems.filter((i) => dueDay(i) === tomorrow).length,
    })
    // S589: the next session the parent can still say «will be absent» for — not started yet, not already excused
    const notStarted = !!next && (next.date > today || next.time > clockOf(new Date()))
    const absentFor = next && notStarted && !excuseFor(next.date, next.groupId) && !noReq.includes(s.id) && !(rec && next.date === today) ? { groupId: next.groupId, date: next.date, time: next.time } : null
    const lesson = lessonOf.get(s.id)
    const photo = weekPhotos.find((p) => p.studentId === s.id)
    return {
      now, absentFor, renewal: answered.get(s.id) ?? null,
      // S587: «this week» — the lesson of the last report sent + an approved photo of the child's work
      week: lesson || photo ? { lessonEn: lesson?.en ?? null, lessonAr: lesson?.ar ?? null, photo: photo ? `/api/videos/interactive/build/${photo.id}` : null, reportId: lesson?.reportId ?? null } : null,
      id: s.id, firstName: s.firstName, girl: s.gender === 'FEMALE', photo: s.profilePicture, school: s.schoolName ?? null, schoolGrade: s.regularSchoolGrade ?? null,
      age: s.dateOfBirth ? ageOn(s.dateOfBirth, new Date()) || null : null,
      course: g?.level?.subject?.name ?? null, level: g?.level?.name ?? null,
      month: g && !recordedOnly ? { now: g.currentCycleNumber, of: g.level?.numberOfMonths ?? null } : null,
      recordedOnly,
      cycle: prog ? { held: prog.held, per: prog.per, remaining: prog.remaining } : null,
      next: next ? { date: next.date, time: next.time, mode: next.mode, course: next.course } : null,
      held: c.held,
      waiting: c.upcoming?.waiting?.[0] ? { state: c.upcoming.waiting[0].state, expectedStartDate: c.upcoming.waiting[0].expectedStartDate } : null,
      // X13: attendance belongs to «learning» — hidden from a parent the branch switched it off for
      attendancePct: noLearn.includes(s.id) ? null : attOf.get(s.id) ?? null,
      stamps: stampsOf.get(s.id) ?? 0,
      // X13: learning switched off for this parent → no homework count either
      homeworkOpen: noLearn.includes(s.id) ? 0 : c.homework.reduce((n, g2) => n + g2.items.filter((i) => i.status === 'TODO' || i.status === 'DRAFT' || i.status === 'RETURNED').length, 0),
      needs: needs.filter((n) => n.studentId === s.id).length,
      // piece 1 (9/12): what the child still owes (any due date) — null when the branch hid money from this parent (X13)
      due: noMoney.includes(s.id) ? null : Math.round(invoices.filter((i) => i.studentId === s.id).reduce((n, i) => n + Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)), 0)),
      newStamps: stamps.filter((x) => x.studentId === s.id).length,
      // «أولادي» (9/12): the child's money line (S613), absences this month (S605) and what this parent may see (X13 / S617)
      dueLate: needs.some((n) => n.kind === 'INVOICE' && n.studentId === s.id && n.late),
      payInvoiceId: noMoney.includes(s.id) ? null : invoices.find((i) => i.studentId === s.id)?.id ?? null,
      absentMonth: absentOf.get(s.id) ?? 0,
      areas: { money: !noMoney.includes(s.id), learning: !noLearn.includes(s.id), media: !noMedia.includes(s.id), requests: !noReq.includes(s.id) },
      pause: (() => {
        const p = pauseOf.get(s.id)
        if (!p) return null
        const state = p.status !== 'DONE' ? 'ASKED' : p.kind === 'STOP' || p.expiredAt ? 'STOPPED' : 'FROZEN'
        const started = p.status === 'DONE' && !(p.classSectionId ? activeIn.has(`${s.id}|${p.classSectionId}`) : false)
        return { state, from: p.effectiveAt, until: p.kind === 'FREEZE' && !p.expiredAt ? p.returnDate : null, backAsked: !!p.backAskedAt, started }
      })(),
    }
  }))

  // ── today and tomorrow, all the children ──
  const timeline = perChild.flatMap((c) => (c.upcoming?.sessions ?? [])
    .filter((x) => x.date === today || x.date === tomorrow)
    .map((x) => ({ studentId: c.id, child: name.get(c.id) ?? '', date: x.date, time: x.time, course: x.course, group: x.group, groupId: x.groupId, mode: x.mode, status: x.status, isToday: x.date === today })))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

  // ── the last 7 days ──
  // more than 2 new stamps for one child = one line «N new stamps» (the list stays short on a phone)
  const stampsBy = new Map<string, typeof stamps>()
  for (const s of stamps) stampsBy.set(s.studentId, [...(stampsBy.get(s.studentId) ?? []), s])
  type NewsItem = { kind: 'STAMP' | 'STAMPS' | 'REPORT' | 'ACTIVITY' | 'FAMILY'; id: string; studentId: string; child: string; at: Date; en: string; ar: string; icon: string; href: string; count?: number; unread?: boolean }
  const stampNews: NewsItem[] = [...stampsBy.entries()].flatMap(([sid, list]): NewsItem[] => list.length > 2
    ? [{ kind: 'STAMPS' as const, id: `stamps-${sid}`, studentId: sid, child: name.get(sid) ?? '', at: list[0].awardedAt, en: `${list.length} new stamps`, ar: `${list.length} أختام جديدة`, icon: list[0].stamp.icon, href: `/dashboard/passport?s=${sid}`, count: list.length }]
    : list.map((s) => ({ kind: 'STAMP' as const, id: s.id, studentId: s.studentId, child: name.get(s.studentId) ?? '', at: s.awardedAt, en: s.stamp.nameEn, ar: s.stamp.nameAr || s.stamp.nameEn, icon: s.stamp.icon, href: `/dashboard/passport?s=${s.studentId}` })))
  // S71: what the other parent did (paid / topped up / accepted rules / answered «continuing?»)
  const { familyDone } = await import('./family-done')
  const fam = await familyDone(userId, ids, name, { noMoney, noReq })
  const news: NewsItem[] = [
    ...fam,
    ...stampNews,
    ...acts.map((a) => {
      const b = actBlocks.find((x) => x.id === a.blockId)
      const p = a.maxScore && a.score != null && !a.flag ? Math.round((a.score / a.maxScore) * 100) : null
      const did = students.find((k) => k.id === a.studentId)?.gender === 'FEMALE' ? 'خلّصت' : 'خلّص'
      const what: [string, string] = b?.type === 'VIDEO' ? ['finished an interactive video', `${did} فيديو تفاعلي`] : ['finished a lesson activity', `${did} نشاط في الدرس`]
      const t = b ? [b.titleEn ?? '', b.titleAr || b.titleEn || ''] : ['', '']
      return { kind: 'ACTIVITY' as const, id: a.id, studentId: a.studentId, child: name.get(a.studentId) ?? '', at: a.updatedAt, en: `${what[0]}${t[0] ? `: ${t[0]}` : ''}${p != null ? ` — ${p}%` : ''}`, ar: `${what[1]}${t[1] ? `: ${t[1]}` : ''}${p != null ? ` — ${p}%` : ''}`, icon: b?.type === 'VIDEO' ? '🎬' : '🧩', href: `/dashboard/my-children?child=${a.studentId}&tab=results` }
    }),
    ...reports.map((r) => ({ kind: 'REPORT' as const, id: r.id, studentId: r.studentId, child: name.get(r.studentId) ?? '', at: r.report.sentAt ?? new Date(), en: 'Session report', ar: 'تقرير الحصة', icon: '📝', unread: !r.readAt, href: `/reports/session/${r.report.id}?student=${r.studentId}` })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 6)

  // S590: «call the branch» — the branch of the first child (WhatsApp number, else the phone)
  // S588 (owner 9/12): a FIXED order (oldest first) — a child with something today is highlighted, never moved
  const ordered = orderKidsFixed(children.map((k) => ({ ...k, status: kidStatus(k), tip: helpTip(k), highlight: kidHighlight(k) })))
  const campusId = ordered[0] ? students.find((x) => x.id === ordered[0].id)?.campusId : null
  // a PARTNER place's number is the school / centre, not us → the company number (Settings → Payments) instead
  const campus = campusId ? await prisma.campus.findUnique({ where: { id: campusId }, select: { name: true, phone: true, whatsapp: true, kind: true } }) : null
  const own = campus && campus.kind !== 'PARTNER' && (campus.whatsapp?.trim() || campus.phone?.trim()) ? campus : null
  const company = own ? null : (await getFinanceSettings()).companyPhone?.trim() || null
  const contact = own
    ? { branch: own.name, phone: own.phone?.trim() || null, whatsapp: own.whatsapp?.trim() || own.phone?.trim() || null }
    : company ? { branch: 'TechNova', phone: company, whatsapp: company } : null
  const self = !!(await prisma.guardian.findFirst({ where: { userId }, select: { selfAccount: true } }))?.selfAccount
  return { self, today, children: ordered, needs: foldInvoices(orderNeeds(needs)), timeline, news, contact }
}
