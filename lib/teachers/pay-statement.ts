/**
 * Instructor pay statement — gathers one calendar month's facts from the system and runs the pure maths
 * (lib/teachers/pay-statement-calc.ts). Rules are explained there. Read-only.
 */

import { leavingRule, RULE_FIELDS } from '@/lib/teachers/leaving-rule'
import { shareFacts, shareOf } from '@/lib/teachers/group-share'
import { levelInvoices, levelShares } from './level-share'
import { groupsHeHad } from '@/lib/attendance/session-credit'
import { prisma } from '@/lib/prisma'
import { bodyPeriods } from '@/lib/partners/body-teacher'
import { bodyPaidRule, paidByTechNovaBetween, paidByTechNovaOn, pickPayRule } from '@/lib/teachers/employment'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import {
  dividedAmount, formerDays, monthBounds, preDiscountValue, round2, statementGroup, statementTotals,
  type PayRule, type StatementAdjustment, type StatementGroup, type StatementGroupFacts, type StatementSession, type StatementTotals,
} from './pay-statement-calc'
import { groupIsOnline, modeOfDay, onlineFrom } from './online-pay'
import { noShowDays } from '@/lib/one-to-one/request-rules'
import { getOneToOneSettings } from '@/lib/one-to-one/settings'

export interface PayStatement {
  teacher: { id: string; userId: string; name: string; employeeId: string | null }
  month: string
  scope: { campusId: string | null; groupId: string | null; label: string | null }
  groups: StatementGroup[]
  general: StatementAdjustment[]
  totals: StatementTotals
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const num = (v: unknown) => (v != null ? Number(v) : null)

/** The pay rule of one instructor in one group: group override → his rate in the group's place → his default. */
async function ruleFor(groupId: string, campusId: string, teacherId: string, teacherDefault: PayRule, former = false): Promise<PayRule> {
  const [offering, placeRow] = await Promise.all([
    // a former instructor: the rule he had when he left — the group's row now belongs to someone else
    former ? leavingRule(groupId, teacherId) : prisma.subjectOffering.findFirst({ where: { classSectionId: groupId, teacherId }, orderBy: { createdAt: 'desc' }, select: RULE_FIELDS }),
    prisma.teacherPlacePay.findUnique({ where: { teacherId_campusId: { teacherId, campusId } } }),
  ])
  const picked = pickPayRule<PayRule>(
    offering ? { fixed: num(offering.overrideFixedAmount), percent: num(offering.overridePercentOfStudentPayment), perSession: num(offering.overridePerSessionAmount), ...onlineFrom(offering.overrideOnlineFixedAmount, offering.overrideOnlinePercent, offering.overrideOnlinePerSessionAmount, offering.overrideOneToOnePerSession) } : null,
    placeRow ? { fixed: num(placeRow.fixedAmount), percent: num(placeRow.percentOfStudentPayment), perSession: num(placeRow.perSessionAmount), ...onlineFrom(placeRow.onlineFixedAmount, placeRow.onlinePercent, placeRow.onlinePerSessionAmount, placeRow.oneToOnePerSession) } : null,
    teacherDefault,
  )
  const r = picked.rule
  const out: PayRule = { fixed: num(r?.fixed), percent: num(r?.percent), perSession: num(r?.perSession), onlineFixed: r?.onlineFixed ?? null, onlinePercent: r?.onlinePercent ?? null, onlinePerSession: r?.onlinePerSession ?? null, oneToOnePerSession: r?.oneToOnePerSession ?? null }
  // ش1 (16/12): the body pays → his per-session rate instead of a percentage of nothing
  const billed = (await prisma.classSection.findUnique({ where: { id: groupId }, select: { familyBilled: true } }))?.familyBilled
  return bodyPaidRule(out, billed, [num(offering?.overridePerSessionAmount), num(placeRow?.perSessionAmount), teacherDefault.perSession])
}

/**
 * @param groupFilter extra Prisma where for ClassSection (places of the person asking)
 */
export async function teacherPayStatement(
  teacherIdOrUserId: string,
  month: string,
  opts: { campusId?: string | null; groupId?: string | null; groupFilter?: Record<string, unknown> } = {},
): Promise<PayStatement | null> {
  const bounds = monthBounds(month)
  if (!bounds) return null
  const { from, to } = bounds
  const teacher = await prisma.teacher.findFirst({
    where: { OR: [{ id: teacherIdOrUserId }, { userId: teacherIdOrUserId }] },
    select: { id: true, userId: true, firstName: true, lastName: true, employeeId: true, defaultFixedAmount: true, defaultPercentOfStudentPayment: true, defaultPerSessionAmount: true, defaultOnlineFixedAmount: true, defaultOnlinePercent: true, defaultOnlinePerSessionAmount: true, defaultOneToOnePerSession: true },
  })
  if (!teacher) return null
  const tId = teacher.id
  const teacherDefault: PayRule = { fixed: num(teacher.defaultFixedAmount), percent: num(teacher.defaultPercentOfStudentPayment), perSession: num(teacher.defaultPerSessionAmount), ...onlineFrom(teacher.defaultOnlineFixedAmount, teacher.defaultOnlinePercent, teacher.defaultOnlinePerSessionAmount, teacher.defaultOneToOnePerSession) }
  // schools part و: the body's own instructor is never paid by TechNova
  const periods = bodyPeriods(await prisma.teacherEmployment.findMany({ where: { teacherId: tId }, select: { employer: true, kind: true, fromDate: true, toDate: true } }), (await prisma.teacher.findUnique({ where: { id: tId }, select: { partnerId: true } }))?.partnerId)

  const scopeWhere: Record<string, unknown>[] = []
  if (opts.groupId) scopeWhere.push({ id: opts.groupId })
  if (opts.campusId) scopeWhere.push({ campusId: opts.campusId })
  if (opts.groupFilter && Object.keys(opts.groupFilter).length) scopeWhere.push(opts.groupFilter)
  const groupSelect = {
    id: true, className: true, sectionName: true, campusId: true, startDate: true, expectedEndDate: true, scheduleSlots: true, cycleSessions: true, kind: true,
    campus: { select: { name: true, kind: true } },
    level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } },
  } as const

  // his own groups + groups where he covered a session this month (substitute bonus)
  const [own, subAdj] = await Promise.all([
    prisma.classSection.findMany({ where: { AND: [{ subjectOfferings: { some: { teacherId: tId } } }, ...scopeWhere] }, select: groupSelect }),
    prisma.teacherPayAdjustment.findMany({
      where: { teacherId: tId, substituteAssignmentId: { not: null }, substituteAssignment: { date: { gte: from, lt: to } } },
      select: { amount: true, reason: true, classSectionId: true, substituteAssignment: { select: { date: true } } },
    }),
  ])
  const ownIds = new Set(own.map((g) => g.id))
  // S2581: sessions he gave this month in groups that went to someone else since
  const [taughtRows, taughtLogs, subDays] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({
      where: { attendanceDate: { gte: from, lt: to }, OR: [{ taughtByTeacherId: tId }, { taughtByTeacherId: null, markedByTeacherId: tId }] },
      select: { attendanceDate: true, taughtByTeacherId: true, studentEnrollment: { select: { classSectionId: true } } },
    }),
    prisma.groupSessionLog.findMany({ where: { status: 'HELD', sessionDate: { gte: from, lt: to }, taughtByTeacherId: tId }, select: { classSectionId: true, sessionDate: true } }),
    prisma.substituteAssignment.findMany({ where: { substituteTeacherId: tId, status: 'CONFIRMED', date: { gte: from, lt: to } }, select: { classSectionId: true, date: true } }),
  ])
  // S2576: lists the office saved were written in the first instructor's name: without «he taught it», a group he never had is not his
  const had = await groupsHeHad(tId, [...new Set(taughtRows.map((r) => r.studentEnrollment.classSectionId))].filter((g) => !ownIds.has(g)))
  const formerOf = formerDays(
    [...taughtRows.filter((r) => r.taughtByTeacherId === tId || had.has(r.studentEnrollment.classSectionId)).map((r) => ({ groupId: r.studentEnrollment.classSectionId, day: ymd(r.attendanceDate) })), ...taughtLogs.map((l) => ({ groupId: l.classSectionId, day: ymd(l.sessionDate) }))],
    ownIds, subDays.map((s) => ({ groupId: s.classSectionId, day: ymd(s.date) })),
  )
  // S2668: a group he gave away in an earlier month may still bring him money (a family paid later) or a correction
  const older = await prisma.enrollmentAttendanceRecord.findMany({
    where: { attendanceDate: { gte: new Date(from.getTime() - 120 * 86_400_000), lt: from }, OR: [{ taughtByTeacherId: tId }, { taughtByTeacherId: null, markedByTeacherId: tId }] },
    select: { studentEnrollment: { select: { classSectionId: true } } },
  })
  for (const id of await groupsHeHad(tId, [...new Set(older.map((o) => o.studentEnrollment.classSectionId))].filter((x) => !ownIds.has(x) && !formerOf.has(x)))) formerOf.set(id, new Set())
  const before = formerOf.size ? await prisma.classSection.findMany({ where: { AND: [{ id: { in: [...formerOf.keys()] } }, ...scopeWhere] }, select: groupSelect }) : []
  const coverIds = [...new Set(subAdj.map((a) => a.classSectionId).filter((x): x is string => !!x && !ownIds.has(x) && !formerOf.has(x)))]
  const covered = coverIds.length ? await prisma.classSection.findMany({ where: { AND: [{ id: { in: coverIds } }, ...scopeWhere] }, select: groupSelect }) : []
  const groupsAll = [...own.map((g) => ({ g, coveredOnly: false, former: null as Set<string> | null })), ...before.map((g) => ({ g, coveredOnly: false, former: formerOf.get(g.id) ?? null })), ...covered.map((g) => ({ g, coveredOnly: true, former: null }))]

  const teacherNames = new Map<string, string>()
  const nameOf = async (id: string | null) => {
    if (!id) return null
    if (!teacherNames.has(id)) {
      const t = await prisma.teacher.findUnique({ where: { id }, select: { firstName: true, lastName: true } })
      teacherNames.set(id, t ? `${t.firstName} ${t.lastName}`.trim() : '—')
    }
    return teacherNames.get(id)!
  }

  const facts: StatementGroupFacts[] = []
  for (const { g, coveredOnly, former } of groupsAll) {
    const rule = coveredOnly ? { fixed: null, percent: null, perSession: null } : await ruleFor(g.id, g.campusId, tId, teacherDefault, !!former)

    // sessions: every held day of the group up to the end of the month (for numbering), credited teacher per day
    const [records, logs] = await Promise.all([
      prisma.enrollmentAttendanceRecord.findMany({
        where: { studentEnrollment: { classSectionId: g.id }, attendanceDate: { lt: to } },
        select: { attendanceDate: true, taughtByTeacherId: true, markedByTeacherId: true, status: true },
        orderBy: { attendanceDate: 'asc' },
      }),
      prisma.groupSessionLog.findMany({ where: { classSectionId: g.id, status: 'HELD', sessionDate: { lt: to } }, select: { sessionDate: true, taughtByTeacherId: true } }),
    ])
    const byDay = new Map<string, string | null>()
    for (const r of records) { const k = ymd(r.attendanceDate); if (!byDay.has(k)) byDay.set(k, r.taughtByTeacherId ?? r.markedByTeacherId ?? null) }
    for (const l of logs) { const k = ymd(l.sessionDate); if (!byDay.has(k)) byDay.set(k, l.taughtByTeacherId ?? null) }
    const days = [...byDay.keys()].sort()
    const noShows = g.kind === 'ONE_TO_ONE' ? noShowDays(records.map((r) => ({ date: ymd(r.attendanceDate), status: r.status }))) : new Set<string>()
    const noShowFactor = noShows.size ? (await getOneToOneSettings()).noShowPayPct / 100 : undefined
    // a02 M1 batch 6: the way each session was taught
    const modeRows = await prisma.sessionModeOverride.findMany({ where: { classSectionId: g.id, date: { gte: from, lt: to } }, select: { date: true, mode: true } })
    const modeOverrides = new Map(modeRows.map((m) => [ymd(m.date), m.mode]))
    const of = g.level ? sessionsPerCycle(g.level, g.cycleSessions) : null
    const sessions: StatementSession[] = []
    for (const [i, d] of days.entries()) {
      const date = new Date(`${d}T00:00:00Z`)
      if (date < from) continue
      const who = byDay.get(d) ?? null
      const mine = who === tId
      const paid = paidByTechNovaOn(periods, date)
      if (coveredOnly && !mine) continue
      if (former && !former.has(d)) continue
      sessions.push({ date: d, n: i + 1, of, counted: mine && paid, otherTeacher: mine ? null : await nameOf(who), notPaidByTechNova: mine && !paid, mode: modeOfDay(d, g.scheduleSlots, modeOverrides), ...(noShows.has(d) && { noShowFactor }) })
    }

    // percent: money paid in the month on this group's invoices (before discount) minus refunds approved in the month
    // S2668: more than one instructor had the group → divided by the sessions each one gave
    const sf = coveredOnly ? null : await shareFacts(g.id), split = !!sf?.former.size
    const now = split ? shareOf(sf!, tId, ymd(to)) : { part: former ? 0 : 1, mine: 0, of: 0 }, was = split ? shareOf(sf!, tId, ymd(from)).part : now.part
    const students: { student: string; preDiscountPaid: number }[] = []
    if (rule.percent || rule.onlinePercent) {
      const acc = new Map<string, { student: string; v: number; before: number }>()
      const start = split && now.part !== was ? new Date(0) : from, whole = await levelInvoices(g.id)
      const [pays, refunds, freeInvoices] = await Promise.all([
        prisma.feePayment.findMany({
          where: { status: 'COMPLETED', paymentDate: { gte: start, lt: to }, invoice: { classSectionId: g.id, id: { notIn: whole } } },
          select: { amount: true, paymentDate: true, invoice: { select: { subtotal: true, totalAmount: true, student: { select: { id: true, firstName: true, lastName: true } } } } },
        }),
        // Refund has no relation to its invoice: match by the group's invoice ids
        prisma.feeInvoice.findMany({ where: { classSectionId: g.id, id: { notIn: whole } }, select: { id: true, subtotal: true, totalAmount: true, student: { select: { id: true, firstName: true, lastName: true } } } })
          .then(async (invs) => {
            const byId = new Map(invs.map((i) => [i.id, i]))
            const rows = invs.length ? await prisma.refund.findMany({ where: { status: 'APPROVED', approvedAt: { gte: start, lt: to }, invoiceId: { in: [...byId.keys()] } }, select: { amount: true, approvedAt: true, invoiceId: true } }) : []
            return rows.map((r) => ({ ...r, invoice: byId.get(r.invoiceId)! }))
          }),
        // a 100% discount counts as fully paid (preDiscountCollected), in the month the invoice was made
        prisma.feeInvoice.findMany({
          where: { classSectionId: g.id, id: { notIn: whole }, totalAmount: { lte: 0 }, status: { not: 'CANCELLED' }, createdAt: { gte: start, lt: to } },
          select: { subtotal: true, createdAt: true, student: { select: { id: true, firstName: true, lastName: true } } },
        }),
      ])
      const add = (s: { id: string; firstName: string; lastName: string }, v: number, at: Date) => {
        const cur = acc.get(s.id) ?? { student: `${s.firstName} ${s.lastName}`.trim(), v: 0, before: 0 }
        if (at < from) cur.before = round2(cur.before + v)
        else cur.v = round2(cur.v + v)
        acc.set(s.id, cur)
      }
      for (const p of pays) if (paidByTechNovaOn(periods, p.paymentDate)) add(p.invoice.student, preDiscountValue(Number(p.amount), Number(p.invoice.subtotal), Number(p.invoice.totalAmount)), p.paymentDate)
      for (const r of refunds) if (r.approvedAt && paidByTechNovaOn(periods, r.approvedAt)) add(r.invoice.student, -preDiscountValue(Number(r.amount), Number(r.invoice.subtotal), Number(r.invoice.totalAmount)), r.approvedAt)
      for (const f of freeInvoices) if (paidByTechNovaOn(periods, f.createdAt)) add(f.student, Number(f.subtotal), f.createdAt)
      // S2801: the whole level was paid at once → this month's part only, on the full monthly price
      for (const l of await levelShares(g.id)) {
        if (!paidByTechNovaOn(periods, l.startDate)) continue
        const before = l.at(from), v = round2(l.at(to) - before)
        if (!v && !(split && now.part !== was && before)) continue
        const cur = acc.get(l.student.id) ?? { student: `${l.student.firstName} ${l.student.lastName}`.trim(), v: 0, before: 0 }
        acc.set(l.student.id, { ...cur, v: round2(cur.v + v), before: round2(cur.before + before) })
      }
      for (const v of acc.values()) {
        const his = split ? dividedAmount(v.v, v.before, now.part, was) : round2(v.v * now.part)
        if (his || (!split && !former)) students.push({ student: v.student, preDiscountPaid: his })
      }
    }

    const paidFixed = (!!rule.fixed || !!rule.onlineFixed) && !coveredOnly && !!g.startDate && g.startDate < to
      && paidByTechNovaBetween(periods, g.startDate, g.expectedEndDate ?? g.startDate)
    const startsNow = paidFixed && g.startDate! >= from
    const fixedPart = paidFixed ? Math.round((startsNow ? now.part : now.part - was) * 1e6) / 1e6 : 0
    const fixedCounts = fixedPart !== 0

    const manual = await prisma.teacherPayAdjustment.findMany({
      where: { teacherId: tId, classSectionId: g.id, substituteAssignmentId: null, createdAt: { gte: from, lt: to } },
      select: { amount: true, reason: true, createdAt: true },
    })
    const adjustments: StatementAdjustment[] = [
      ...manual.map((a) => ({ amount: Number(a.amount), reason: a.reason, date: ymd(a.createdAt), kind: 'MANUAL' as const })),
      ...subAdj.filter((a) => a.classSectionId === g.id).map((a) => ({ amount: Number(a.amount), reason: a.reason, date: ymd(a.substituteAssignment!.date), kind: 'SUBSTITUTE' as const })),
    ].sort((a, b) => a.date.localeCompare(b.date))

    if (!sessions.length && !students.length && !fixedCounts && !adjustments.length) continue
    facts.push({
      id: g.id, label: `${g.className} ${g.sectionName}`.trim(), place: g.campus?.name ?? '', campusId: g.campusId, coveredOnly, ...(former && { former: true }),
      online: groupIsOnline(g.campus?.kind, g.scheduleSlots), oneToOne: g.kind === 'ONE_TO_ONE',
      rule, fixedCounts, fixedPart, ...(split && { share: { mine: now.mine, of: now.of } }), sessions, students, adjustments,
    })
  }

  // general adjustments (not tied to a group) only when the statement covers all his groups
  const general: StatementAdjustment[] = !opts.campusId && !opts.groupId
    ? (await prisma.teacherPayAdjustment.findMany({ where: { teacherId: tId, classSectionId: null, createdAt: { gte: from, lt: to } }, select: { amount: true, reason: true, createdAt: true } }))
      .map((a) => ({ amount: Number(a.amount), reason: a.reason, date: ymd(a.createdAt), kind: 'MANUAL' as const }))
    : []

  const groups = facts.map(statementGroup).sort((a, b) => Number(a.coveredOnly) - Number(b.coveredOnly) || a.label.localeCompare(b.label))
  let scopeLabel: string | null = null
  if (opts.groupId) scopeLabel = groupsAll.find((x) => x.g.id === opts.groupId)?.g ? `${groupsAll.find((x) => x.g.id === opts.groupId)!.g.className} ${groupsAll.find((x) => x.g.id === opts.groupId)!.g.sectionName}`.trim() : null
  else if (opts.campusId) scopeLabel = (await prisma.campus.findUnique({ where: { id: opts.campusId }, select: { name: true } }))?.name ?? null
  return {
    teacher: { id: tId, userId: teacher.userId, name: `${teacher.firstName} ${teacher.lastName}`.trim(), employeeId: teacher.employeeId ?? null },
    month,
    scope: { campusId: opts.campusId ?? null, groupId: opts.groupId ?? null, label: scopeLabel },
    groups,
    general,
    totals: statementTotals(groups, general),
  }
}
