/**
 * S144: parents. GET — what each child wrote (every state) + closed or not. PUT { studentId, blocked, reason? } — close /
 * open the community for a child (owner 2/12: no approval needed first, but the parent can close it).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { familyActivity, setBlocked } from '@/lib/community/engine'
import { fail, signedIn } from '@/lib/community/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await signedIn()
  if (error) return error
  try { return successResponse(await familyActivity(user!)) } catch (e) { return fail(e) }
}

export async function PUT(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const v = z.object({ studentId: z.string().max(40), blocked: z.boolean(), reason: z.string().max(300).nullable().optional() }).parse(await request.json())
    return successResponse(await setBlocked(user!, v.studentId!, !!v.blocked, v.reason ?? null))
  } catch (e) { return fail(e) }
}
