/** 6-6: GET ?kind=TRACK — the published test the registration page offers («not sure? take the test»). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { defaultTest } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

export async function GET(req: NextRequest) {
  try { return successResponse(await defaultTest(req.nextUrl.searchParams.get('kind') === 'LEVEL' ? 'LEVEL' : 'TRACK')) } catch (e) { return fail(e) }
}
