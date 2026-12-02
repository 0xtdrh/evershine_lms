/** 6-6: GET — the tests (tests:read) · POST { kind: TRACK | LEVEL } — a new one from the sample (tests:create). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createTest, listTests } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await listTests()) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse({ id: await createTest(user!.id, z.object({ kind: z.enum(['TRACK', 'LEVEL']) }).parse(await req.json()).kind) }) } catch (e) { return fail(e) }
}
