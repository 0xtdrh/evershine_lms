/**
 * The one-time workshop for the children of a queue (waiting_list:update, own places).
 * POST { key, title, date, time, minutes, maxKids?, note? } · PATCH { id, studentId, coming } | { id, studentId, came } | { id, cancel: true }
 */
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { workshopSchema, type WorkshopInput } from '@/lib/waiting/follow-rules'
import { desk } from '@/lib/waiting/http'
import { answerWorkshop, cancelWorkshop, makeWorkshop, markCame } from '@/lib/waiting/workshop'

export const dynamic = 'force-dynamic'

const id = z.string().min(5).max(40)
const patchSchema = z.union([z.object({ id, studentId: id, coming: z.boolean() }), z.object({ id, studentId: id, came: z.boolean() }), z.object({ id, cancel: z.literal(true) })])

export const POST = (req: NextRequest) => desk(async (user) => {
  const parsed = workshopSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return successResponse(await makeWorkshop(user, parsed.data as WorkshopInput))
})

export const PATCH = (req: NextRequest) => desk(async (user) => {
  const parsed = patchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data as { id: string; studentId?: string; coming?: boolean; came?: boolean }
  if (v.coming !== undefined) return successResponse(await answerWorkshop({ id: v.id, studentId: v.studentId!, yes: v.coming, userId: user.id, students: null }, user))
  return successResponse(v.came !== undefined ? await markCame(user, v.id, v.studentId!, v.came) : await cancelWorkshop(user, v.id))
})
