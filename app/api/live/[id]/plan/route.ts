/** 3-أ: the plan on the instructor's remote. GET = where the class is (?last=1 = what the last session left) · POST = start / skip / wait / resume / add. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { lastForStaff, planAct, planForStaff, type PlanAct } from '@/lib/lesson-plan/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
const schema = z.object({ action: z.enum(['START', 'SKIP', 'WAIT', 'RESUME', 'ADD', 'DONE', 'SEEN_LEFT']), partId: z.string().max(20).optional(), reason: z.string().max(20).optional(), note: z.string().max(2000).optional(), title: z.string().max(200).optional(), safetyOk: z.boolean().optional() })

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const who = { id: session.user.id, role: String(session.user.role) }, { id } = await params
  try { return successResponse(request.nextUrl.searchParams.get('last') === '1' ? await lastForStaff(who, id) : await planForStaff(who, id)) } catch (e) { return liveFail(e) }
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await planAct({ id: session.user.id, role: String(session.user.role) }, (await params).id, schema.parse(await request.json()) as PlanAct)) } catch (e) { return liveFail(e) }
}
