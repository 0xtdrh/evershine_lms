/** S73: the daily job — tell the family (and the student) the day a new lesson of a recorded course opens. */

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyFamilies } from '@/lib/notifications/events'
import { opensToday, parseDrip } from './drip'
import { KIND_RECORDED } from './rules'

export async function dripDailyJob() {
  const courses = await prisma.recordedCourse.findMany({ where: { isActive: true, drip: { not: Prisma.DbNull } }, select: { levelId: true, drip: true } }).catch(() => [])
  const today = cairoToday()
  let told = 0
  for (const c of courses) {
    const cfg = parseDrip(c.drip)
    if (!cfg || cfg.notify === false) continue
    const ed = await prisma.curriculumEdition.findFirst({ where: { levelId: c.levelId, status: 'PUBLISHED' }, orderBy: { number: 'desc' }, select: { id: true } })
    const total = ed ? await prisma.curriculumSession.count({ where: { editionId: ed.id } }) : 0
    if (!total) continue
    const holidays = cfg.skipHolidays ? new Set((await prisma.holiday.findMany({ where: { campusId: null }, select: { date: true } })).map((h) => h.date.toISOString().slice(0, 10))) : new Set<string>()
    const enr = await prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSection: { kind: KIND_RECORDED, levelId: c.levelId, status: 'ACTIVE' } }, select: { studentId: true, createdAt: true } })
    const due: string[] = []
    for (const e of enr) if (opensToday(cfg, cairoToday(e.createdAt), total, today, holidays).length) due.push(e.studentId)
    if (!due.length) continue
    told += await notifyFamilies(due, 'LESSON_OPENED', (s) => ({
      title: `A new lesson opened for ${s.firstName}`, titleAr: `درس جديد اتفتح لـ ${s.firstName}`,
      message: 'Open «My lessons» to watch it.', messageAr: 'افتح «دروسي» وابدأ.',
    }), { includeStudent: true })
  }
  return told
}
