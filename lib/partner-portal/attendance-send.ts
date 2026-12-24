/**
 * S2406 (owner 24/12 «قبل الاطلاق»): the attendance sheet of a session goes to the partner (school / nursery…) by itself.
 * When = partner settings `attendance.mode`: AFTER_SESSION (when attendance is saved), NEXT_MORNING (the daily job sends
 * yesterday's sessions), OFF. To the partner's managers + coordinators, and a class teacher (VIEWER) given that group.
 * First names only (setting `attendance.names`; the partner's «children without names» switch always wins); never a parent's
 * name or number. Once per group and day (PartnerAttendanceSend); later corrections are seen in the portal.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { companyPrefs, partnerPrefs } from '@/lib/partners/settings'
import { attendanceMessage } from '@/lib/partners/settings-rules'

import { partnerOfGroup, tellGroupReaders } from './notices'

export interface SheetResult { classSectionId: string; day: string; told: number; whatsapp: number; present: number; total: number }

/** Send one group's sheet for one day. `mode` = the caller's moment; it must match the partner's setting (unless force). */
export async function sendAttendanceSheet(classSectionId: string, day: string, opts: { mode?: 'AFTER_SESSION' | 'NEXT_MORNING'; force?: boolean } = {}): Promise<SheetResult | null> {
  const g = await partnerOfGroup(classSectionId)
  if (!g) return null
  const prefs = (await partnerPrefs(g.partnerId)).attendance
  if (!opts.force && (prefs.mode === 'OFF' || prefs.mode !== opts.mode)) return null
  const date = new Date(`${day}T00:00:00Z`)
  const records = await prisma.enrollmentAttendanceRecord.findMany({
    where: { attendanceDate: date, studentEnrollment: { classSectionId } },
    select: { status: true, studentEnrollment: { select: { student: { select: { firstName: true } } } } },
  })
  if (!records.length) return null
  const present = records.filter((r) => r.status === 'PRESENT').length
  const late = records.filter((r) => r.status === 'LATE').length
  const sw = (await prisma.partner.findUnique({ where: { id: g.partnerId }, select: { switches: true } }))?.switches as { noNames?: boolean } | null
  const names = prefs.names && !sw?.noNames
  const absentNames = names ? records.filter((r) => r.status !== 'PRESENT' && r.status !== 'LATE').map((r) => r.studentEnrollment.student.firstName).sort((a, b) => a.localeCompare(b, 'ar')) : null
  const msg = attendanceMessage({ group: g.name, day, dayAr: sessionDay(day, true), present, late, total: records.length, absentNames })

  // the row first: a second save / a second run never sends the same day twice
  try {
    await prisma.partnerAttendanceSend.create({ data: { partnerId: g.partnerId, classSectionId, day, present: present + late, total: records.length } })
  } catch {
    if (!opts.force) return null
  }
  const { told, whatsapp } = await tellGroupReaders(g.partnerId, classSectionId, 'PARTNER_ATTENDANCE', msg, prefs.whatsapp)
  await prisma.partnerAttendanceSend.update({ where: { classSectionId_day: { classSectionId, day } }, data: { told, whatsapp, sentAt: new Date() } }).catch(() => null)
  return { classSectionId, day, told, whatsapp, present: present + late, total: records.length }
}

/** Called after attendance is saved (never breaks the save). */
export async function afterAttendanceForPartner(classSectionId: string, day: string) {
  try { await sendAttendanceSheet(classSectionId, day.slice(0, 10), { mode: 'AFTER_SESSION' }) } catch (err) { console.error('[PARTNER_ATTENDANCE]', err) }
}

/** Daily job: yesterday's sessions of partners on NEXT_MORNING. */
export async function partnerAttendanceJob(today = cairoToday()) {
  const y = new Date(`${today}T00:00:00Z`); y.setUTCDate(y.getUTCDate() - 1)
  const day = y.toISOString().slice(0, 10)
  const company = await companyPrefs()
  const groups = await prisma.enrollmentAttendanceRecord.findMany({
    where: { attendanceDate: y, studentEnrollment: { classSection: { campus: { partnerId: { not: null } } } } },
    select: { studentEnrollment: { select: { classSectionId: true, classSection: { select: { campus: { select: { partnerId: true } } } } } } },
    distinct: ['studentEnrollmentId'],
  })
  const byGroup = new Map<string, string>()
  for (const r of groups) byGroup.set(r.studentEnrollment.classSectionId, r.studentEnrollment.classSection.campus!.partnerId!)
  const modeOf = new Map<string, string>()
  let sent = 0
  for (const [gid, pid] of byGroup) {
    if (!modeOf.has(pid)) modeOf.set(pid, (await partnerPrefs(pid, company)).attendance.mode)
    if (modeOf.get(pid) !== 'NEXT_MORNING') continue
    if (await sendAttendanceSheet(gid, day, { mode: 'NEXT_MORNING' })) sent++
  }
  return { day, groups: byGroup.size, sent }
}
