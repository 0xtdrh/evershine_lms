/**
 * a05 makeup sessions (staff).
 * GET ?student= — the sessions he missed + what is left · &from=&date= — the times he may join · ?settings=1
 * POST — book · PUT — settings
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { bookMakeup, makeupOptions, makeupSettings, missedSessions, saveMakeupSettings } from '@/lib/makeup/engine'
import { makeupSchema, makeupSettingsSchema } from '@/lib/makeup/rules'
import { isRealDay } from '@/lib/validation/day'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, student = sp.get('student'), from = sp.get('from'), date = sp.get('date')
  const g = await gate('read', student ? { studentId: student } : undefined, 'makeup_sessions')
  if (g.error) return g.error
  try {
    if (sp.get('settings')) return successResponse(await makeupSettings())
    if (!student) return errors.badRequest('Which child? · أنهي طفل؟')
    if (from && isRealDay(date ?? '')) return successResponse(await makeupOptions(student, from, date!))
    return successResponse(await missedSessions(student))
  } catch (e) { return failure(e) }
}

export async function POST(req: NextRequest) {
  const v = makeupSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const g = await gate('create', { studentId: v.data.studentId }, 'makeup_sessions')
  if (g.error) return g.error
  try { return successResponse(await bookMakeup(v.data, { id: g.user.id, source: 'STAFF' })) } catch (e) { return failure(e) }
}

export async function PUT(req: NextRequest) {
  const g = await gate('approve', undefined, 'makeup_sessions')
  if (g.error) return g.error
  const v = makeupSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await saveMakeupSettings(v.data, g.user.id)) } catch (e) { return failure(e) }
}
