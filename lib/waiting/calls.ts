/**
 * «كلّمت العيلة» from the waiting list (docs/design-waiting-list.md §5, العملاء): one call, written once in the queue's log, the
 * child's contact log and the family's customer file. The answer also moves the queue: a child whose two offers passed with no
 * answer is offered a seat again once the family was reached.
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { logContact } from '@/lib/contacts/contact-log'
import { logWaiting } from './engine'

export const CALL_OUTCOMES = ['INTERESTED', 'LATER', 'NO_ANSWER'] as const
export type CallOutcome = (typeof CALL_OUTCOMES)[number]
export const callSchema = z.object({ outcome: z.enum(CALL_OUTCOMES), note: z.string().trim().max(500).optional() })

const SUMMARY: Record<CallOutcome, string> = {
  INTERESTED: 'Waiting list: still interested · قايمة الانتظار: لسه مهتمين',
  LATER: 'Waiting list: not this week · قايمة الانتظار: مش الأسبوع ده',
  NO_ANSWER: 'Waiting list: no answer · قايمة الانتظار: ماردوش',
}

export async function logCall(i: { entryId: string; studentId: string; outcome: CallOutcome; note?: string; userId: string; channel?: 'CALL' | 'WHATSAPP'; /** written in the customer file already */ fromCrm?: boolean }) {
  // a double press is one call, also when both arrive at the same moment: the row of the wait is the lock
  const first = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM WaitingListEntry WHERE id = ${i.entryId} FOR UPDATE`
    const last = await tx.waitingEvent.findFirst({ where: { entryId: i.entryId, kind: 'CALL', userId: i.userId, createdAt: { gte: new Date(Date.now() - 60_000) } }, orderBy: { createdAt: 'desc' }, select: { detail: true } })
    const before = last?.detail as { outcome?: string; note?: string } | null | undefined
    if (before && before.outcome === i.outcome && (before.note ?? '') === (i.note ?? '')) return false
    await logWaiting([{ entryId: i.entryId, studentId: i.studentId, kind: 'CALL', detail: { outcome: i.outcome, ...(i.note && { note: i.note }) }, userId: i.userId }], tx)
    return true
  })
  if (!first) return { logged: true }
  // interested = may be offered at once; later = his turn comes again after the usual days
  if (i.outcome !== 'NO_ANSWER') await prisma.waitingListEntry.updateMany({ where: { studentId: i.studentId, status: 'WAITING', OR: [{ offerUntil: null }, { offerUntil: { lte: new Date() } }] }, data: { missedOffers: 0, offeredAt: i.outcome === 'LATER' ? new Date() : null } })
  await logContact({ studentId: i.studentId, channel: i.channel ?? 'CALL', reason: 'WAITING', summary: [SUMMARY[i.outcome], i.note].filter(Boolean).join(' — '), userId: i.userId, outcome: i.outcome === 'NO_ANSWER' ? 'NO_ANSWER' : 'ANSWERED', fromCrm: i.fromCrm })
  return { logged: true }
}
