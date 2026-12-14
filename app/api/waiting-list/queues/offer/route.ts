/** POST { key, groupId, invite[], skipped? } — keep the free seats of an open group for these children and ask their families (waiting_list:update). */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { desk } from '@/lib/waiting/http'
import { offerSeats } from '@/lib/waiting/open'
import { offerSchema, type InviteInput } from '@/lib/waiting/times-rules'

export const dynamic = 'force-dynamic'

export const POST = (req: NextRequest) => desk(async (user) => {
  const parsed = offerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return successResponse(await offerSeats(user, parsed.data as InviteInput & { key: string; groupId: string }))
})
