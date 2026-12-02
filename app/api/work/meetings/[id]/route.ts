/** S163: one meeting — notes, who came, its decisions (tasks) and the decisions of the meeting before it. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { getMeeting } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await getMeeting(user!, (await params).id)) } catch (e) { return fail(e) }
}
