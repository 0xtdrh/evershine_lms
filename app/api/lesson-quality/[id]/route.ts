/** 3-أ (S196): the report of one live lesson. Managers of the place; an instructor = his own (setting). */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { qualityOne } from '@/lib/lesson-plan/quality'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse(await qualityOne({ id: session.user.id, role: String(session.user.role) }, (await params).id)) } catch (e) { return liveFail(e) }
}
