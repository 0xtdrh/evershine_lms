/**
 * Moving a group to its next cycle (each cycle is a NEW group). Shared by the manual step
 * (POST /api/groups/[id]/advance-cycle — staff choose who continues) and F14 (owner 29/11): the daily job moves a group
 * whose month ended by itself, with everyone except the families who answered «not continuing».
 * Moved out of the route file unchanged (owner rule: one system).
 */

import { followQueue } from '@/lib/waiting/engine'
import { cyclePrice } from '@/lib/pricing/group-price'
import { canSeeGroup } from '@/lib/places/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { onCycleClosed } from '@/lib/groups/cycle-closed'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { createCycleInvoice, syncGroupProgress } from '@/lib/groups/sync-progress'
import { packageLabel } from '@/lib/groups/generate-invoices'
import { KIND_ONE_TO_ONE } from '@/lib/one-to-one/rules'
import { oneToOneCarry, oneToOneLevelDone, oneToOneNextName, sessionsToCarry } from '@/lib/one-to-one/engine'
import { canCarryNow } from '@/lib/one-to-one/request-rules'
import { cairoToday } from '@/lib/dates/cairo'
import { findGroupInstructorOffering } from '@/lib/groups/instructor'
import { getNextStep } from '@/lib/groups/next-step'
import { nextMonthName } from './next-name'


export const bodySchema = z.object({
  continuingStudentIds: z.array(z.string()).default([]).transform((a) => [...new Set(a)]), // hunt 18/12: the same id twice broke the loop half way
  className: z.string().min(1).max(50).optional(),
  sectionName: z.string().min(1).max(10).optional(),
  /** a02 M3 One-to-One: its month has passed; the sessions not used go on to the next cycle */
  carry: z.boolean().optional(),
  /** Super Admin only: close the cycle before all its sessions happened. */
  force: z.boolean().optional(),
})

export interface AdvanceActor { id: string; role: string; campusId?: string | null; system?: boolean }

/**
 * Night hunt 7/12: a double click (or the button + the daily auto-advance at the same moment) ran the whole close twice → two
 * «next» groups and two invoices per student. One run at a time per group (a MySQL named lock on its own connection, like
 * withSeatLock); the second run waits, then finds the group COMPLETED and gets the normal 409.
 */
export async function advanceGroupCycle(actor: AdvanceActor, id: string, body: unknown) {
  return withNamedLock(`tn-advance:${id}`, () => advanceOnce(actor, id, body),
    () => errors.conflict('This group is being closed right now, please wait · الجروب بيتقفل دلوقتي، استنى شوية'))
}

async function advanceOnce(actor: AdvanceActor, id: string, body: unknown) {
  const group = await prisma.classSection.findUnique({
    where: { id },
    include: { level: { include: { subject: true } } },
  })
  if (!group) return errors.notFound('Group')
  if (!group.level) return errors.conflict('This group has no level set')
  if (group.status === 'COMPLETED') return errors.conflict('This group is already completed')

  // M0: the group's place (or a single group given to this person); the daily job (system) sees every group
  if (!actor.system && !(await canSeeGroup(actor as never, id))) return errors.forbidden()

  const parsed = bodySchema.safeParse(body ?? {})
  if (!parsed.success) return errors.validation(parsed.error)

  const activeYear = await getActiveAcademicYear()
  if (!activeYear) return errors.conflict('No active academic year is set')
  const academicYearName = activeYear.name

  // The cycle may only be closed once all its sessions happened. The Groups
  // page hid the button, but the server itself did not check: a stale tab or a
  // wrong click closed a group after 2 of 4 sessions with nobody continuing.
  const progress = await syncGroupProgress(id, actor.id)
  const cycleStartDay = (group.currentCycleStartDate ?? group.startDate)?.toISOString().slice(0, 10) ?? null
  const carrying = group.kind === KIND_ONE_TO_ONE && !!parsed.data.carry && canCarryNow(cycleStartDay, cairoToday(), progress.sessionsPerCycle - progress.checkedSessionsInCycle)
  if (!progress.isLastSessionOfCycle && !carrying && !(parsed.data.force && actor.role === 'SUPER_ADMIN')) {
    return errors.conflict(
      `This cycle is not finished yet: ${progress.checkedSessionsInCycle} of ${progress.sessionsPerCycle} sessions recorded.`
    )
  }

  // Only students actually in this group can continue (any id used to be accepted).
  const activeIds = new Set(
    (await prisma.studentEnrollment.findMany({ where: { classSectionId: id, status: 'ACTIVE' }, select: { studentId: true } }))
      .map((e) => e.studentId)
  )
  const outsiders = parsed.data.continuingStudentIds.filter((sid) => !activeIds.has(sid))
  if (outsiders.length) return errors.badRequest('Some selected students are not active in this group')
  // FIN-2: an unpaid fee set to "cannot move to the next month / level"
  {
    const { blockedForNext } = await import('@/lib/fees-extra/engine')
    const blocked = await blockedForNext(parsed.data.continuingStudentIds)
    if (blocked.length) {
      const names = (await prisma.student.findMany({ where: { id: { in: blocked } }, select: { firstName: true, lastName: true } })).map((s) => `${s.firstName} ${s.lastName}`)
      return errorResponse('FEES_UNPAID', `Pay the fee first (cannot move on): ${names.join(', ')}`, 409)
    }
  }

  const level = group.level

  // Work out what's next: another month of the same level, or the next
  // level/course, or nothing (shared rule: lib/groups/next-step.ts).
  // a02 M3: a One-to-One finishes its level by sessions, not by months (plans differ); until then it stays on the level
  const isOneToOne = group.kind === KIND_ONE_TO_ONE
  const nextStep = !isOneToOne
    ? await getNextStep(level, group.currentCycleNumber)
    : !carrying && oneToOneLevelDone(group, level) // sessions still to take: he stays on this level
      ? await getNextStep({ ...level, pricingType: 'FULL_LEVEL' }, group.currentCycleNumber)
      : { kind: 'NEXT_MONTH' as const, level, cycleNumber: group.currentCycleNumber + 1 }
  const cycleLogType: 'MONTH_COMPLETED' | 'LEVEL_COMPLETED' = nextStep?.kind === 'NEXT_MONTH' ? 'MONTH_COMPLETED' : 'LEVEL_COMPLETED'

  if (!nextStep) {
    // Nothing comes next — the group (and the track, for this group) is done.
    await prisma.$transaction([
      prisma.classSection.update({ where: { id }, data: { status: 'COMPLETED', completedAt: new Date() } }),
      prisma.groupCycleLog.create({
        data: { classSectionId: id, type: 'LEVEL_COMPLETED', levelId: group.levelId, cycleNumber: group.currentCycleNumber, completedBy: actor.id },
      }),
    ])
    await (await import('./gather-join')).followJoin(id, null).catch((e) => console.error('[ADVANCE] a group waiting for this one', e))
    await followQueue(id).catch((e) => console.error('[ADVANCE] its waiting list', e))
    return successResponse({ action: 'GROUP_COMPLETED', newGroupId: null })
  }
  // WHY the level's own subject: when moving to the next course, invoice
  // labels used to show the previous course's name.
  const nextLevel = nextStep.level
  const nextCycleNumber = nextStep.cycleNumber

  // Find the current instructor (if any) to carry over, along with any
  // group-specific pay override.
  const currentOffering = await findGroupInstructorOffering(id, activeYear.id)

  // S1315: a close that stopped half-way (time limit, a crash) already made the next group — continue from it: no second
  // group, no second enrolment / invoice for a student who already has one there.
  const resumed = group.advancedToId
    ? await prisma.classSection.findFirst({ where: { id: group.advancedToId, isActive: true, levelId: nextLevel.id } })
    : null

  // Guarantee a unique (campus, batch, shift, className, sectionName)
  // combination regardless of why a collision might happen — check first,
  // and add a growing suffix until it's free, instead of hoping the
  // computed name is unique.
  const newGroup = resumed ?? await makeNextGroup()
  async function makeNextGroup() {
  const baseClassName = (parsed.data.className ?? (isOneToOne ? await oneToOneNextName(id, nextLevel.name, group.className) : nextMonthName(group.className, nextLevel.name, nextCycleNumber))).slice(0, 50)
  const sectionName = parsed.data.sectionName ?? group.sectionName
  let finalClassName = baseClassName
  let suffix = 2
  while (
    await prisma.classSection.findFirst({
      where: { campusId: group.campusId, batchId: group.batchId, shiftId: group.shiftId, className: finalClassName, sectionName },
      select: { id: true },
    })
  ) {
    finalClassName = `${baseClassName.slice(0, 46)} #${suffix}`
    suffix++
  }

  const made = await prisma.classSection.create({
    data: {
      campusId: group.campusId,
      batchId: group.batchId,
      shiftId: group.shiftId,
      className: finalClassName,
      sectionName,
      levelId: nextLevel.id,
      currentCycleNumber: nextCycleNumber,
      // Both left unset on purpose — the group hasn't actually started
      // until its first real session happens (see lib/groups/cycle-start.ts
      // and the backfill in lib/groups/sync-progress.ts), so there's no
      // real date yet to count expectedEndDate from either.
      currentCycleStartDate: null,
      startDate: null,
      expectedEndDate: null,
      scheduleSlots: group.scheduleSlots ?? undefined,
      requireFullPaymentToStart: group.requireFullPaymentToStart,
      partialPaymentCounts: group.partialPaymentCounts,
      installmentsAllowed: group.installmentsAllowed,
      // Partners part 1: the next cycle keeps the group's own price (same level only) and its no-names class size
      // ش1 (16/12): a partner group keeps its own price on the NEXT level too (the body agreed one price for the programme),
      // its programme and who pays — before, the next level fell back to the level price and lost the programme
      ...(group.priceOverride !== null && (nextLevel.id === group.levelId || group.programmeId) && { priceOverride: group.priceOverride }),
      programmeId: group.programmeId,
      familyPackageId: group.familyPackageId,
      intensive: group.intensive,
      familyBilled: group.familyBilled,
      payTo: group.payTo,
      familyMessages: group.familyMessages,
      unnamedHeadcount: group.unnamedHeadcount,
      // final test 15–20/11: the next month kept losing the group's own settings — the size limit (a full 6-seat group
      // became unlimited), the way it is taught (online / hybrid), its meeting link and session length
      maxStudents: group.maxStudents,
      deliveryMode: group.deliveryMode,
      onlineMeetingUrl: group.onlineMeetingUrl,
      sessionMinutes: group.sessionMinutes,
      deliveryTemplateId: group.deliveryTemplateId,
      ...(nextLevel.id === group.levelId && { curriculumVariantId: group.curriculumVariantId }),
      // LMS L2: the next month of the SAME level keeps reading the same curriculum version and the same way of
      // opening lessons; a new level starts fresh (pinned to its newest published version when it starts).
      ...(nextLevel.id === group.levelId && { curriculumEditionId: group.curriculumEditionId, lessonUnlockMode: group.lessonUnlockMode }),
      ...(isOneToOne && (await oneToOneCarry(group!, nextLevel, carrying ? await sessionsToCarry(id) : 0))),
    },
  })
  // S1315: written at once, so a stopped close continues from this group
  await prisma.classSection.update({ where: { id }, data: { advancedToId: made.id } })
  return made
  }

  // final test 20/11: the group's own entry / minimum policy and its written rules belong to the group, not to one month
  if (!resumed) await carryGroupScoped(group.id, newGroup.id).catch((e) => console.error('[ADVANCE] group policy / rules not carried', e))

  // hunt 18/12: a stopped instructor is never copied onto the next month (the new group shows «no instructor» instead)
  const carryTeacher = currentOffering?.teacherId ? (await prisma.teacher.findUnique({ where: { id: currentOffering.teacherId }, select: { isActive: true } }))?.isActive !== false : false
  if (currentOffering?.teacherId && carryTeacher && !resumed) {
    await prisma.subjectOffering.create({
      data: {
        academicYearId: activeYear.id,
        classSectionId: newGroup.id,
        subjectId: nextLevel.subjectId,
        teacherId: currentOffering.teacherId,
        overrideFixedAmount: currentOffering.overrideFixedAmount,
        overridePercentOfStudentPayment: currentOffering.overridePercentOfStudentPayment,
        overridePerSessionAmount: currentOffering.overridePerSessionAmount,
        overrideOnlineFixedAmount: currentOffering.overrideOnlineFixedAmount,
        overrideOnlinePercent: currentOffering.overrideOnlinePercent,
        overrideOnlinePerSessionAmount: currentOffering.overrideOnlinePerSessionAmount,
        overrideOneToOnePerSession: currentOffering.overrideOneToOnePerSession,
      },
    })
  }

  // owner 13/12: fewer continuing students than the minimum → the families wait with NO invoice (or, one seat missing,
  // the month starts and the seat is filled meanwhile). lib/groups/gathering.ts
  const gathering = await import('./gathering')
  const { plan, min } = isOneToOne ? { plan: 'NORMAL' as const, min: null } : await gathering.planMonthEnd(newGroup.id, parsed.data.continuingStudentIds.length, newGroup.unnamedHeadcount)
  const gatheringOpen = resumed ? await prisma.groupGathering.count({ where: { groupId: newGroup.id } }) : 0
  if (plan !== 'NORMAL' && !gatheringOpen) await gathering.openGathering({ groupId: newGroup.id, campusId: newGroup.campusId, levelId: nextLevel.id, min: min!, count: parsed.data.continuingStudentIds.length, plan })

  // Discounts follow the group into its next cycle (each cycle is a new group):
  // group-wide ones move to the new group; a student's discount for this group
  // moves with them if they continue, otherwise it ends. Done BEFORE the new
  // invoices are created so they get the discounts.
  await prisma.discountAssignment.updateMany({
    where: { classSectionId: id, studentId: null, status: { in: ['ACTIVE', 'PENDING'] } },
    data: { classSectionId: newGroup.id },
  })
  await prisma.discountAssignment.updateMany({
    where: { classSectionId: id, studentId: { in: parsed.data.continuingStudentIds }, status: { in: ['ACTIVE', 'PENDING'] } },
    data: { classSectionId: newGroup.id },
  })
  await prisma.discountAssignment.updateMany({
    where: { classSectionId: id, studentId: { notIn: parsed.data.continuingStudentIds }, status: 'ACTIVE' },
    data: { status: 'ENDED', endedAt: new Date(), endedById: actor.id },
  })

  // S2735 / S2740: the children keep their package (or move to the one asked for) before the new month is billed
  const packages = await import('@/lib/family-packages/engine')
  await packages.carryPackages(id, newGroup.id, parsed.data.continuingStudentIds)
  await (await import('@/lib/makeup/engine')).carryGuests(id, newGroup.id) // a05: guests booked with this group go on with it

  let rollSeed = 1000
  for (const studentId of parsed.data.continuingStudentIds) {
    // S1315: a resumed close skips what the first run already did for this student
    const already = resumed ? await prisma.studentEnrollment.findFirst({ where: { studentId, classSectionId: newGroup.id }, select: { id: true } }) : null
    if (!already) await prisma.studentEnrollment.create({
      data: {
        studentId,
        academicYearId: activeYear.id,
        classSectionId: newGroup.id,
        rollNumber: String(rollSeed++),
        status: 'ACTIVE',
      },
    })
    if (plan === 'HOLD') continue // billed when the group is complete (closeGathering)
    if (resumed && (await prisma.feeInvoice.count({ where: { studentId, classSectionId: newGroup.id, status: { not: 'CANCELLED' } } }))) continue
    const pkg = await packages.packageBill(studentId, newGroup.id, actor.id)
    const invoiceId = await createCycleInvoice({
      studentId,
      classSectionId: newGroup.id,
      levelId: nextLevel.id,
      cycleNumber: nextLevel.pricingType === 'MONTHLY' ? nextCycleNumber : null,
      amount: pkg ? pkg.amount : await cyclePrice(nextLevel, newGroup.campusId, newGroup.priceOverride),
      academicYearName,
      issuedBy: actor.id,
      label: (nextLevel.pricingType === 'MONTHLY'
        ? `${nextLevel.subject.name} — ${nextLevel.name} — Month ${nextCycleNumber}`
        : `${nextLevel.subject.name} — ${nextLevel.name}`) + packageLabel(pkg),
    })
    await packages.levelInvoiced(pkg, invoiceId)
  }

  await prisma.classSection.update({ where: { id }, data: { status: 'COMPLETED', completedAt: new Date() } })
  await prisma.groupCycleLog.create({
    data: {
      classSectionId: id,
      type: cycleLogType,
      levelId: group.levelId,
      cycleNumber: cycleLogType === 'MONTH_COMPLETED' ? group.currentCycleNumber : null,
      completedBy: actor.id,
      newClassSectionId: newGroup.id,
    },
  })
  await onCycleClosed(id)
  await (await import('./gather-join')).followJoin(id, newGroup.id).catch((e) => console.error('[ADVANCE] a group waiting for this one', e))
  if (plan !== 'NORMAL') await gathering.announceGathering(newGroup.id)
  // 14/12: who waited for this full group waits for its next month
  await followQueue(id).catch((e) => console.error('[ADVANCE] its waiting list', e))

  return successResponse({ action: cycleLogType, newGroupId: newGroup.id, ...(plan !== 'NORMAL' && { gathering: plan }), ...(resumed && { resumed: true }) })
}

/** Copies the rows made for this one group (GROUP scope): its entry / minimum policy and its written group rules. */
async function carryGroupScoped(fromId: string, toId: string) {
  const [policy, rules] = await Promise.all([
    prisma.groupPolicy.findFirst({ where: { scopeType: 'GROUP', scopeId: fromId } }),
    prisma.groupRule.findMany({ where: { scope: 'GROUP', scopeId: fromId, isActive: true }, orderBy: { sortOrder: 'asc' } }),
  ])
  if (policy) {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = policy
    await prisma.groupPolicy.create({ data: { ...rest, scopeId: toId } })
  }
  for (const r of rules) {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = r
    await prisma.groupRule.create({ data: { ...rest, scopeId: toId } })
  }
}

