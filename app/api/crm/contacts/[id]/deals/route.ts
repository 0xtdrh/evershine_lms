/** 6-5: POST — a new deal for this contact or a change (title, value, stage, expected day). crm:update. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { saveDeal } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

const schema = z.object({ id: z.string().max(40).nullish(), title: z.string().trim().min(2).max(200), value: z.number().min(0).max(1e9).nullish(), stage: z.string().max(20).nullish(), expectedAt: z.string().max(30).nullish() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse({ id: await saveDeal(user!, (await params).id, schema.parse(await req.json()) as never) }) } catch (e) { return fail(e) }
}
