/** 6-4 CRM settings: GET (crm:read) · PUT (crm:approve): first-contact hours, working hours, assignment rules. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { KINDS, crmSettings, saveCrmSettings } from '@/lib/crm/engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await crmSettings()) } catch (e) { return fail(e) }
}

const schema = z.object({
  firstContactHours: z.number().min(0.5).max(72).optional(),
  workHours: z.object({ days: z.array(z.number().int().min(0).max(6)).min(1), from: z.number().int().min(0).max(23), to: z.number().int().min(1).max(24) }).refine((w) => w.to > w.from, { message: 'The end must be after the start · النهاية لازم بعد البداية' }).optional(),
  bodyStages: z.array(z.object({ key: z.string().max(20).optional(), en: z.string().max(60).optional(), ar: z.string().max(60).optional(), chance: z.number().min(0).max(100) })).max(10).optional(),
  rules: z.array(z.object({ campusId: z.string().nullable(), kind: z.enum(KINDS).nullable(), userIds: z.array(z.string()).max(20) })).max(50).optional(),
})

export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await saveCrmSettings(user!.id, schema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
