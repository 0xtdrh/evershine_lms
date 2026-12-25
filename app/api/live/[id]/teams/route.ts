/** 3-أ (S203): the activity board of the instructor. GET = teams, who asks, who is stuck · POST = confirm, help, stars, move a child… */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { boardAct, teamBoard, type BoardAct } from '@/lib/lesson-plan/teams'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
const id40 = z.string().max(40)
const schema = z.object({ action: z.enum(['SPLIT', 'YES', 'NOT_YET', 'HELPED', 'SCORE', 'LATER', 'MOVE', 'FILE']), teamId: id40.optional(), studentId: id40.optional(), score: z.record(z.number()).optional(), later: z.enum(['HOME', 'NEXT']).nullish(), fileId: id40.optional(), ok: z.boolean().optional() })

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await teamBoard({ id: session.user.id, role: String(session.user.role) }, (await params).id)) } catch (e) { return liveFail(e) }
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await boardAct({ id: session.user.id, role: String(session.user.role) }, (await params).id, schema.parse(await request.json()) as BoardAct)) } catch (e) { return liveFail(e) }
}
