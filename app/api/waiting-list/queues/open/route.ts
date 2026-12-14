/**
 * Open a group from the queue (waiting_list:update + class_sections:create, own places).
 * GET ?key=&slots=  the plan: times with a free room and instructors, the name, the size (slots = a time the desk typed)
 * POST              the group + its times + its instructor + an offer to every chosen child
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { desk } from '@/lib/waiting/http'
import { openGroup, openPlan } from '@/lib/waiting/open'
import { openSchema, slotsSchema, type OpenInput, type TimeSlot } from '@/lib/waiting/times-rules'

export const dynamic = 'force-dynamic'

const json = (t: string | null) => { try { return t ? JSON.parse(t) : null } catch { return undefined } }

export const GET = (req: NextRequest) => desk(async (user) => {
  const sp = req.nextUrl.searchParams
  const slots = slotsSchema.nullable().safeParse(json(sp.get('slots')))
  if (!slots.success) return errors.validation(slots.error)
  return successResponse(await openPlan(user, sp.get('key') ?? '', { slots: slots.data as TimeSlot[] | null, seesMoney: checkPermission(user.role as Role, 'business_growth', 'read') }))
}, ['class_sections', 'create'])

export const POST = (req: NextRequest) => desk(async (user) => {
  const parsed = openSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return createdResponse(await openGroup(user, parsed.data as OpenInput, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' }))
}, ['class_sections', 'create'])
