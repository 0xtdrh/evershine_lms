/** S1332: the student card scanned at the event's door → checked in + this event's passport stamp. Body { code }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { stampByCard } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = z.object({ code: z.string().trim().min(4).max(300) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await stampByCard(user!, (await params).id, v.data.code)) } catch (e) { return fail(e) }
}
