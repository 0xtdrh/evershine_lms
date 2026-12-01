/** 6-5: POST { result: WON | LOST, reason? } — close a deal (crm:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { closeDeal } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

const schema = z.object({ result: z.enum(['WON', 'LOST']), reason: z.string().max(16).nullish() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; dealId: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const { id, dealId } = await params
  try {
    const v = schema.parse(await req.json())
    return successResponse(await closeDeal(user!, id, dealId, v.result, v.reason))
  } catch (e) { return fail(e) }
}
