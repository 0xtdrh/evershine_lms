/**
 * F14 (owner 14/11 + 29/11): the monthly move is automatic again.
 *   - The daily job moves a group whose month ended (all its sessions recorded) to the NEXT MONTH OF THE SAME LEVEL,
 *     with every active student EXCEPT: «not continuing» answers, an open freeze / stop request, a fee that blocks moving.
 *     No answer = continuing (owner: «يتنقل»), the invoice is made, and the question stays open.
 *   - The LAST month of a level stays manual (results, certificates, choosing the next level).
 *   - Same function as the manual button (lib/groups/advance.ts), so every rule is the same.
 *   - Switch: renewal.settings.autoAdvance (default ON). Staff are told what moved and who was left out.
 *   - A late «not continuing» (after the move, before paying or attending) takes the student out of the new month and
 *     cancels the unpaid invoice (lateNotContinuing).
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { quietly } from '@/lib/errors/quiet'
import { prisma } from '@/lib/prisma'
import { getRenewalSettings } from './renewal'
import { syncGroupProgress } from './sync-progress'
import { getNextStep } from './next-step'
import { advanceGroupCycle } from './advance'
import { notifySeatFreed } from './capacity'
import { forChild, notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'

export const autoAdvanceOn = async () => ((await getRenewalSettings()) as { autoAdvance?: boolean }).autoAdvance !== false

export interface AutoMove { groupId: string; group: string; newGroupId: string | null; moved: number; leftOut: { studentId: string; why: 'NOT_CONTINUING' | 'OPEN_REQUEST' | 'FEE_UNPAID' }[]; error?: string }

export async function autoAdvanceGroups(opts: { onlyGroupId?: string } = {}): Promise<{ off?: boolean; moves: AutoMove[] }> {
  if (!(await autoAdvanceOn())) return { off: true, moves: [] }
  const actor = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!actor) return { moves: [] }
  const groups = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, kind: 'GROUP', levelId: { not: null }, startDate: { not: null }, ...(opts.onlyGroupId && { id: opts.onlyGroupId }) },
    select: { id: true, className: true, sectionName: true, campusId: true, currentCycleNumber: true, level: true },
    take: 500,
  })
  const moves: AutoMove[] = []
  for (const g of groups) {
    try {
      const p = await syncGroupProgress(g.id, actor.id)
      if (!p.isLastSessionOfCycle || !g.level) continue
      const next = await getNextStep(g.level as never, g.currentCycleNumber)
      if (next?.kind !== 'NEXT_MONTH') continue // the last month of a level stays with the staff
      const active = (await prisma.studentEnrollment.findMany({ where: { classSectionId: g.id, status: 'ACTIVE' }, select: { studentId: true } })).map((e) => e.studentId)
      const no = new Set((await prisma.renewalRequest.findMany({ where: { classSectionId: g.id, status: 'NO' }, select: { studentId: true } })).map((r) => r.studentId))
      const open = new Set((await prisma.studentRequest.findMany({ where: { studentId: { in: active }, kind: { in: ['FREEZE', 'STOP'] }, status: { in: ['PENDING', 'APPROVAL'] } }, select: { studentId: true } })).map((r) => r.studentId))
      const { blockedForNext } = await import('@/lib/fees-extra/engine')
      const blocked = new Set(await blockedForNext(active.filter((s) => !no.has(s) && !open.has(s))))
      const leftOut: AutoMove['leftOut'] = []
      const continuing: string[] = []
      for (const s of active) {
        if (no.has(s)) leftOut.push({ studentId: s, why: 'NOT_CONTINUING' })
        else if (open.has(s)) leftOut.push({ studentId: s, why: 'OPEN_REQUEST' })
        else if (blocked.has(s)) leftOut.push({ studentId: s, why: 'FEE_UNPAID' })
        else continuing.push(s)
      }
      const name = `${g.className} ${g.sectionName}`.trim()
      if (!continuing.length) { moves.push({ groupId: g.id, group: name, newGroupId: null, moved: 0, leftOut, error: 'nobody continues' }); continue } // staff decide (incomplete groups)
      const res = await advanceGroupCycle({ id: actor.id, role: 'SUPER_ADMIN', system: true }, g.id, { continuingStudentIds: continuing })
      const json = (await res.json().catch(() => null)) as { success?: boolean; data?: { newGroupId?: string; gathering?: 'HOLD' | 'RUN' }; error?: { message?: string } } | null
      if (!json?.success) { moves.push({ groupId: g.id, group: name, newGroupId: null, moved: 0, leftOut, error: json?.error?.message ?? 'failed' }); continue }
      const newGroupId = json.data?.newGroupId ?? null
      await prisma.groupCycleLog.updateMany({ where: { classSectionId: g.id, newClassSectionId: newGroupId }, data: { auto: true } }).catch(() => null)
      moves.push({ groupId: g.id, group: name, newGroupId, moved: continuing.length, leftOut })
      const held = json.data?.gathering === 'HOLD' // the group waits to be complete: its own message was sent, no invoice yet
      // families: moved + invoice made; «not continuing?» can still be answered (before paying / attending)
      // ش1 (16/12): a quiet partner group moves on without messaging the families
      const quiet = (await prisma.classSection.findUnique({ where: { id: g.id }, select: { familyMessages: true } }))?.familyMessages === false
      if (!held && !quiet) await notifyFamilies(continuing, 'RENEWAL_REQUEST', (st) => ({
        title: `${st.firstName} moved to next month`, titleAr: `${st.firstName} ${forChild(st, 'اتنقل', 'اتنقلت')} للشهر الجاي`,
        message: 'The new month\'s invoice is ready. Not continuing? Answer «not continuing» before paying.', messageAr: 'فاتورة الشهر الجديد طلعت. مش مكمّلين؟ رد «مش مكمّلين» قبل الدفع.',
      })).catch(() => null)
      const left = leftOut.length ? ` · ${leftOut.length} left out` : ''
      await notifyUsers(await usersWithPermission('class_sections', 'update', g.campusId), 'GROUP_AUTO_MOVED', {
        title: `${name}: moved to next month (${continuing.length})${left}`, titleAr: `${name}: اتنقل للشهر الجاي (${arCount(continuing.length, AR_NOUN.student)})${leftOut.length ? ` · ${leftOut.length} مااتنقلوش` : ''}`,
        message: leftOut.length ? 'Some students were left out (not continuing / open request / unpaid fee): check them.' : 'Everyone continued.',
        messageAr: leftOut.length ? 'فيه طلاب مااتنقلوش (مش مكمّلين / طلب مفتوح / رسوم مش مدفوعة): راجعهم.' : 'الكل كمّل.', relatedId: newGroupId ?? g.id,
      }).catch(() => null)
    } catch (e) {
      moves.push({ groupId: g.id, group: g.className, newGroupId: null, moved: 0, leftOut: [], error: String((e as Error).message).slice(0, 200) })
    }
  }
  return { moves }
}

/**
 * The family answers «not continuing» after the group already moved. Allowed while the student has not attended in the
 * new month and nothing of its invoice is paid: out of the new month, invoice cancelled, seat freed. Otherwise → a stop request.
 */
export async function lateNotContinuing(oldGroupId: string, studentId: string): Promise<{ ok: boolean; status?: number; message?: string }> {
  const log = await prisma.groupCycleLog.findFirst({ where: { classSectionId: oldGroupId, newClassSectionId: { not: null } }, orderBy: { completedAt: 'desc' }, select: { newClassSectionId: true } })
  const newId = log?.newClassSectionId
  if (!newId) return { ok: false, status: 409, message: 'This month is already closed · الشهر ده اتقفل' }
  const en = await prisma.studentEnrollment.findFirst({ where: { classSectionId: newId, studentId, status: 'ACTIVE' }, select: { id: true } })
  if (!en) return { ok: true } // not in the new month: nothing to undo
  const attended = await prisma.enrollmentAttendanceRecord.count({ where: { studentEnrollmentId: en.id } })
  const inv = await prisma.feeInvoice.findFirst({ where: { classSectionId: newId, studentId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, select: { id: true, paidAmount: true } })
  if (attended > 0 || Number(inv?.paidAmount ?? 0) > 0) return { ok: false, status: 409, message: 'The new month has started (attended or paid): ask to stop from «My requests» · الشهر الجديد بدأ (حضر أو اتدفع): اطلب إيقاف من «طلباتي»' }
  await prisma.studentEnrollment.update({ where: { id: en.id }, data: { status: 'WITHDRAWN', withdrawalReason: 'NOT_CONTINUING' } })
  if (inv) await prisma.feeInvoice.updateMany({ where: { id: inv.id, paidAmount: 0 }, data: { status: 'CANCELLED', notes: 'Not continuing (answered after the move) · مش مكمّل (رد بعد النقل)' } })
  await notifySeatFreed(newId).catch(quietly('next month → seat freed', null))
  return { ok: true }
}
