/** S162: projects the system suggests — GET the list · POST { key, action: START | DISMISS } (work_tasks:create). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { actOnSuggestion, suggestions } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await suggestions(user!)) } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ key: z.string().max(120), action: z.enum(['START', 'DISMISS']) }).parse(await request.json())
    return successResponse(await actOnSuggestion(user!, v.key!, v.action!))
  } catch (e) { return fail(e) }
}
