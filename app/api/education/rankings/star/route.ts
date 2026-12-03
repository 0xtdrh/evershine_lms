/** Owner 4/12 (S299): approve the «star of the month» of a branch (education_stats:approve) → passport stamp + appreciation certificate. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { eduUser } from '@/lib/education/http'
import { approveStar, StarError } from '@/lib/education/star'

const body = z.object({ studentId: z.string().min(1).max(40) })

export async function POST(request: NextRequest) {
  const { error, user } = await eduUser('approve')
  if (error) return error
  try {
    const b = body.safeParse(await request.json().catch(() => null))
    if (!b.success) return errors.badRequest('Pick a student / اختار طالب')
    return successResponse(await approveStar(user!, b.data.studentId))
  } catch (e) {
    if (e instanceof StarError) return e.code === 'FORBIDDEN' ? errors.forbidden() : e.code === 'NOT_FOUND' ? errors.notFound(e.ar) : errors.conflict(e.ar)
    console.error('[EDU_STAR]', e); return errors.internal()
  }
}
