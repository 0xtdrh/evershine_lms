/** Item 8-أ: the instructor's remote. GET = steps, wall of devices, waiting names, attendance draft. PATCH = step / lock / approve / refuse / end. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { controlLive, liveForStaff } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'
import { requestIp } from '@/lib/rate-limit-db'

export const dynamic = 'force-dynamic'
const who = (s: { user: { id: string; role?: string | null } }) => ({ id: s.user.id, role: String(s.user.role), campusId: (s.user as { campusId?: string | null }).campusId ?? null })

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  try { return successResponse(await liveForStaff(who(session!), (await params).id, requestIp(request))) } catch (e) { return liveFail(e) }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const v = z.object({ step: z.number().int().min(0).max(500).optional(), locked: z.boolean().optional(), approve: z.string().max(40).optional(), refuse: z.string().max(40).optional(), end: z.boolean().optional(), attendanceSaved: z.boolean().optional(), feedback: z.number().int().min(1).max(3).optional(), feedbackNote: z.string().max(2000).nullable().optional() }).parse(await request.json())
    return successResponse(await controlLive(who(session!), (await params).id, v))
  } catch (e) { return liveFail(e) }
}
