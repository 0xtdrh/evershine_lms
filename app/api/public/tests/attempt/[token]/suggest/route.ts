/** 6-6 (S129): GET ?campusId= — the best groups with seats for the child's age and the result's course. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { resultSuggestions } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try { return successResponse(await resultSuggestions((await params).token, req.nextUrl.searchParams.get('campusId'))) } catch (e) { return fail(e) }
}
