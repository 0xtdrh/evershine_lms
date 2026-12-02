/** 6-7-ب: POST { approve, note } — refund (whole net paid, child leaves the group) or reject a «not happy» answer (guarantee:approve). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { decide } from '@/lib/guarantee/engine'
import { fail, staff } from '@/lib/guarantee/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('approve')
  if (error) return error
  try {
    const v = z.object({ approve: z.boolean(), note: z.string().trim().max(1000).nullish() }).parse(await req.json())
    return successResponse(await decide(user!.id, (await params).id, v.approve, v.note))
  } catch (e) { return fail(e) }
}
