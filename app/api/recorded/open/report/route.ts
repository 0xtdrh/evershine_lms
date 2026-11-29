/** 9-ب: GET ?levelId= — who started a free open course, how far, who then booked the paid course (recorded_courses:read). */

import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { recordedUser } from '@/lib/recorded/http'
import { openCourseReport } from '@/lib/recorded/open'
import { canSeeStudent } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const u = await recordedUser('read')
  if ('error' in u) return u.error
  const levelId = req.nextUrl.searchParams.get('levelId')
  if (!levelId) return errors.badRequest('levelId is required')
  const r = await openCourseReport(levelId)
  // the person's places only (names of students)
  const rows = []
  for (const x of r.rows) if (await canSeeStudent(u.user as never, x.studentId)) rows.push(x)
  const started = rows.length, finished = rows.filter((x) => (x.progress?.pct ?? 0) >= 100).length, booked = rows.filter((x) => x.booked).length
  return successResponse({ started, finished, booked, conversionPct: started ? Math.round((booked / started) * 100) : 0, rows })
}
