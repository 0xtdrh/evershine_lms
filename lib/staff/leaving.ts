/**
 * Somebody leaves (S2678, staff review 25/12): what is still in their hands, their coming covers, and a last working day
 * written in advance (the account stops by itself the morning after it). Plans live in AppSetting `staff.lastDays`.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import type { EndService } from './rules'

const KEY = 'staff.lastDays'
export type LastDayPlan = Omit<EndService, 'lastDay'> & { lastDay: string; byId: string; at: string }
type Plans = Record<string, LastDayPlan>

const plans = () => getSetting<Plans>(KEY, {})
export const plannedEnd = async (userId: string): Promise<LastDayPlan | null> => (await plans())[userId] ?? null
export async function savePlannedEnd(userId: string, plan: LastDayPlan | null, byId: string) {
  const { [userId]: _old, ...rest } = await plans()
  await setSetting(KEY, plan ? { ...rest, [userId]: plan } : rest, byId)
}
/** The plans whose last day is over. */
export const duePlans = async (): Promise<[string, LastDayPlan][]> => Object.entries(await plans()).filter(([, p]) => p.lastDay < cairoToday())

export interface InHands { kits: string[]; slips: { month: string; net: number; status: string }[]; covers: number; complaints: number }

/** Kits they hold, slips not paid yet, sessions they promised to cover, complaints they answer. */
export async function inHands(userId: string, teacherId: string | null): Promise<InHands> {
  const today = new Date(`${cairoToday()}T00:00:00.000Z`)
  const [units, slips, covers, complaints] = await Promise.all([
    prisma.invUnit.findMany({ where: { locType: 'TEACHER', holderId: userId }, select: { code: true, item: { select: { nameAr: true } } }, take: 50 }),
    prisma.salarySlip.findMany({ where: { employeeId: userId, isDeleted: false, OR: [{ status: 'ISSUED' }, { status: 'PAID', approvalStatus: 'PENDING' }] }, select: { month: true, netSalary: true, approvalStatus: true }, orderBy: { salaryPeriodStart: 'desc' }, take: 12 }),
    teacherId ? prisma.substituteAssignment.count({ where: { substituteTeacherId: teacherId, date: { gte: today }, status: { not: 'DECLINED' } } }) : 0,
    prisma.complaint.count({ where: { assignedToId: userId, status: { in: ['NEW', 'IN_PROGRESS'] as never } } }),
  ])
  return { kits: units.map((u) => `${u.item.nameAr} (${u.code})`), slips: slips.map((s) => ({ month: s.month, net: Number(s.netSalary), status: s.approvalStatus })), covers, complaints }
}

/** A stopped instructor covers nobody: the sessions show as «no substitute» again (today's tasks), instead of looking covered. */
export async function releaseCovers(userId: string): Promise<number> {
  await (await import('@/lib/approvals/engine')).closeDeputiesOf(userId) // S2682
  return (await prisma.substituteAssignment.updateMany({
    where: { substituteTeacher: { userId }, date: { gte: new Date(`${cairoToday()}T00:00:00.000Z`) }, status: { not: 'DECLINED' } }, data: { status: 'DECLINED', respondedAt: new Date() },
  })).count
}
