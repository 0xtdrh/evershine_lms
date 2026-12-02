/** 6-6: GET — who took the test and their results (tests:read). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { testResults } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await testResults((await params).id)) } catch (e) { return fail(e) }
}
