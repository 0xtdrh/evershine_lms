/** The week's days and hours (questions, meetings, Friday board). GET — staff; PUT — whoever runs the whole company. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, worker } from '@/lib/work/http'
import { canSetWeekly, saveWeeklySettings, weeklySettings } from '@/lib/weekly/engine'
import { prisma } from '@/lib/prisma'
import { loadPlaces } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  try {
    const p = await loadPlaces(user!)
    const [settings, canEdit, places] = await Promise.all([weeklySettings(), canSetWeekly(user!), prisma.campus.findMany({ where: { isActive: true, ...(p.all ? {} : { id: { in: p.campusIds } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' } })])
    return successResponse({ settings, canEdit, places, company: p.all })
  } catch (e) { return fail(e) }
}

export async function PUT(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await saveWeeklySettings(user!, await request.json())) } catch (e) { return fail(e) }
}
