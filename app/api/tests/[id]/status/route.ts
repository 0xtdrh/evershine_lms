/** 6-6: POST { status: PUBLISHED | CLOSED | DRAFT } — publish only when the test makes sense (tests:approve). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { setStatus } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('approve')
  if (error) return error
  try { const v = z.object({ status: z.enum(['PUBLISHED', 'CLOSED', 'DRAFT']), replace: z.boolean().optional() }).parse(await req.json()); return successResponse(await setStatus((await params).id, v.status, { replace: v.replace })) } catch (e) { return fail(e) }
}
