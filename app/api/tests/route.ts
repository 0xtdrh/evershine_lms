/** 6-6: GET — the tests (tests:read) · POST { kind: TRACK | LEVEL } — a new one from the sample, or { draft } = a first draft of a Nova test (tests:create). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createFromDraft, createTest, listTests } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'

const body = z.object({ kind: z.enum(['TRACK', 'LEVEL']).default('TRACK'), draft: z.string().max(20).optional() })
const make = (userId: string, v: z.infer<typeof body>) => (v.draft ? createFromDraft(userId, v.draft) : createTest(userId, v.kind as 'TRACK' | 'LEVEL'))

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await listTests()) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse({ id: await make(user!.id, body.parse(await req.json())) }) } catch (e) { return fail(e) }
}
