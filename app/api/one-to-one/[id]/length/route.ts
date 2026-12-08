/** a02 M3 batch 3, staff: POST { date, minutes } — the length of one coming session; minutes null = back to normal. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { assertOneToOne } from '@/lib/one-to-one/engine'
import { oneToOneError, oneToOneUser } from '@/lib/one-to-one/http'
import { setSessionLength } from '@/lib/one-to-one/sessions'
import { realDay } from '@/lib/validation/day'

const schema = z.object({ date: realDay(), minutes: z.number().int().min(10).max(300).nullable() })

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await oneToOneUser('update')
  if ('error' in u) return u.error
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const { id } = await params
  try {
    await assertOneToOne(u.user, id)
    await setSessionLength(u.user.id, id, parsed.data.date!, parsed.data.minutes ?? null)
    return successResponse({ done: true })
  } catch (e) { return oneToOneError(e) }
}
