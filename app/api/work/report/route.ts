/** S156 / S175: the team report — each person's on-time % and «why are we late» (?days=30, work_tasks:read, their places). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { teamReport } from '@/lib/work/extras-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await teamReport(user!, Number(request.nextUrl.searchParams.get('days')) || 30)) } catch (e) { return fail(e) }
}
