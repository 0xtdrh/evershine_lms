/** 3-أ (S197): a supervisor watches a live lesson of his places — view only. GET ?content=1 (once) · POST = his quick marks. lesson_quality:approve. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { observe, watchLive } from '@/lib/lesson-plan/quality'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
const n = z.number().int().min(1).max(5).nullish()

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await watchLive({ id: session.user.id, role: String(session.user.role) }, (await params).id, request.nextUrl.searchParams.get('content') === '1')) } catch (e) { return liveFail(e) }
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try {
    const v = z.object({ explain: n, manage: n, follow: n, practice: n, note: z.string().trim().max(2000).nullish() }).parse(await request.json())
    return successResponse(await observe({ id: session.user.id, role: String(session.user.role) }, (await params).id, v))
  } catch (e) { return liveFail(e) }
}
