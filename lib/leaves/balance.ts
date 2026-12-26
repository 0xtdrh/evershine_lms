/** S2731 (server): the leave balance of people, what one leave costs, and who else of the same job is away. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { balanceOf, LEAVE_DEFAULTS, leaveDays, leaveSettingsSchema, type Balance, type LeaveSettings } from './balance-rules'

const KEY = 'leaves.settings', ymd = (d: Date) => d.toISOString().slice(0, 10)
export async function leaveSettings(): Promise<LeaveSettings> {
  const v = leaveSettingsSchema.safeParse(await getSetting<unknown>(KEY, LEAVE_DEFAULTS))
  return v.success ? v.data : LEAVE_DEFAULTS
}
export const saveLeaveSettings = (v: LeaveSettings, userId: string) => setSetting(KEY, v, userId)

/** Company holidays of a year, day by day. */
async function holidayDays(year: string): Promise<Set<string>> {
  const rows = await prisma.holiday.findMany({ where: { campusId: null, date: { gte: new Date(`${year}-01-01T00:00:00Z`), lte: new Date(`${year}-12-31T00:00:00Z`) } }, select: { date: true } })
  return new Set(rows.map((h) => ymd(h.date)))
}
export async function balances(userIds: string[], year = cairoToday().slice(0, 4)): Promise<Map<string, Balance>> {
  if (!userIds.length) return new Map()
  const [s, off, files, rows] = await Promise.all([
    leaveSettings(), holidayDays(year),
    prisma.staffFile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, hireDate: true, leaveDays: true } }),
    prisma.leaveRequest.findMany({ where: { applicantId: { in: userIds }, onBehalfOfStudentId: null, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: new Date(`${year}-12-31T23:59:59Z`) }, endDate: { gte: new Date(`${year}-01-01T00:00:00Z`) } }, select: { applicantId: true, leaveType: true, startDate: true, endDate: true, status: true } }),
  ])
  return new Map(userIds.map((id) => {
    const f = files.find((x) => x.userId === id)
    return [id, balanceOf(rows.filter((r) => r.applicantId === id).map((r) => ({ type: r.leaveType, from: ymd(r.startDate), to: ymd(r.endDate), status: r.status })), { year, days: f?.leaveDays ?? s.yearDays, hireDate: f?.hireDate ?? null }, s, off)]
  }))
}
/** For the person who decides: what it takes, what is left, who else of the same job and place is away then, who stands in. */
export async function leaveFacts(leaveId: string) {
  const l = await prisma.leaveRequest.findUnique({ where: { id: leaveId } })
  if (!l || l.onBehalfOfStudentId) return null
  const year = ymd(l.startDate).slice(0, 4), s = await leaveSettings()
  const [bal, off, others, deputy] = await Promise.all([
    balances([l.applicantId], year), holidayDays(year),
    prisma.leaveRequest.findMany({ where: { id: { not: l.id }, applicantId: { not: l.applicantId }, applicantRole: l.applicantRole, onBehalfOfStudentId: null, status: 'APPROVED', startDate: { lte: l.endDate }, endDate: { gte: l.startDate } }, select: { applicantId: true, applicantName: true, startDate: true, endDate: true }, take: 20 }),
    prisma.staffDeputy.findFirst({ where: { userId: l.applicantId, endedAt: null, fromDate: { lte: ymd(l.endDate) }, toDate: { gte: ymd(l.startDate) } }, select: { deputyId: true } }),
  ])
  const { loadPlaces } = await import('@/lib/places/server')
  const place = async (id: string) => loadPlaces({ id, role: l.applicantRole } as never)
  const mine = await place(l.applicantId), near = []
  for (const o of others) { const p = await place(o.applicantId); if (mine.all || p.all || p.campusIds.some((c: string) => mine.campusIds.includes(c))) near.push({ name: o.applicantName, from: ymd(o.startDate), to: ymd(o.endDate) }) }
  const { staffNames } = await import('@/lib/contacts/contact-log')
  return { days: leaveDays({ from: ymd(l.startDate), to: ymd(l.endDate) }, year, s, off), counted: s.counted.includes(l.leaveType as never), balance: bal.get(l.applicantId)!, sameJob: near, deputy: deputy ? (await staffNames([deputy.deputyId])).get(deputy.deputyId) ?? '' : null }
}
