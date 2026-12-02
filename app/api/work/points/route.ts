/** S169: points for tasks done on time + the employee of last month (?days=30, work_tasks:read, their places). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { points } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await points(user!, Number(request.nextUrl.searchParams.get('days')) || 30)) } catch (e) { return fail(e) }
}
