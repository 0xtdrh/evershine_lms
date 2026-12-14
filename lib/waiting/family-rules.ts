/** What a family may do with its place in the waiting list (docs/design-waiting-list.md, batch 3). Pure; engine: family.ts. */
import { z } from 'zod'
import { BANDS } from '@/lib/register/wish'
import type { LeaveReason } from './rules'

/** Why a family leaves the list: the first is «not interested», the others help us to know what to fix. */
export const FAMILY_LEAVE_REASONS = ['NOT_INTERESTED', 'TIME', 'PRICE', 'ELSEWHERE'] as const satisfies readonly LeaveReason[]

export const timesSchema = z.object({ days: z.array(z.number().int().min(0).max(6)).min(1).max(7), band: z.enum(BANDS) })
export type FamilyTimes = z.infer<typeof timesSchema>

const id = z.string().min(5).max(45)
export const familyStepSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('TIMES'), entryId: id, times: timesSchema }),
  /** a free seat of another branch, shown on his card */
  z.object({ do: z.literal('SEAT'), entryId: id, groupId: id }),
  /** he would like to start with the recorded course: the branch calls */
  z.object({ do: z.literal('RECORDED'), entryId: id }),
  /** coming to the workshop of those who wait, or not */
  z.object({ do: z.literal('WORKSHOP'), entryId: id, workshopId: id, coming: z.boolean() }),
  z.object({ do: z.literal('LEAVE'), entryId: id, reason: z.enum(FAMILY_LEAVE_REASONS) }),
])
export type FamilyStep = z.infer<typeof familyStepSchema>

/** The answer to a seat: take it (or give it to a sibling who waits too) · this time does not suit (+ the times that do) · not interested. */
export const seatAnswerSchema = z.object({
  offerId: id, take: z.boolean(),
  forStudentId: z.string().min(5).max(40).optional(),
  no: z.enum(['TIME', 'NOT_INTERESTED']).optional(),
  times: timesSchema.optional(),
})
export type SeatAnswer = z.infer<typeof seatAnswerSchema>

type Seat = { id: string; studentId: string }
/**
 * One card for the seats of one group: which seat goes to which chosen child. A chosen child keeps his own seat; a sibling gets
 * the seat of a child who was not chosen; a seat nobody takes goes back to the queue.
 */
export function shareSeats(seats: Seat[], chosen: string[]): { take: { seat: Seat; studentId: string }[]; back: Seat[] } {
  const own = seats.filter((s) => chosen.includes(s.studentId))
  const free = seats.filter((s) => !chosen.includes(s.studentId))
  const others = chosen.filter((c) => !seats.some((s) => s.studentId === c))
  return {
    take: [...own.map((seat) => ({ seat, studentId: seat.studentId })), ...others.slice(0, free.length).map((studentId, i) => ({ seat: free[i], studentId }))],
    back: free.slice(others.length),
  }
}
