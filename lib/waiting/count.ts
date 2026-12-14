/**
 * The one number «waiting» (docs/design-waiting-list.md, WQ45): a child once per queue (course level + place), children who left
 * TechNova never. Every screen that says «N waiting» counts with this: the queues, the home, the reports, the branch, the export.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

const ONCE = ['studentId', 'campusId', 'subjectId', 'levelId'] as const
export const waitingWhere = (where: Prisma.WaitingListEntryWhereInput = {}): Prisma.WaitingListEntryWhereInput => ({ AND: [{ status: 'WAITING', student: { isActive: true } }, where] })

/** The waits themselves, the first day of each. */
export const waitingRows = (where?: Prisma.WaitingListEntryWhereInput) =>
  prisma.waitingListEntry.findMany({ where: waitingWhere(where), orderBy: { createdAt: 'asc' }, distinct: [...ONCE], select: { studentId: true, campusId: true, subjectId: true, levelId: true, createdAt: true } })
export const waitingCount = async (where?: Prisma.WaitingListEntryWhereInput) => (await waitingRows(where)).length
