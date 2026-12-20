/** The run sheet of the day (S1263) + the safety list (S1254) + piece votes (S1262). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { runSheetFor } from '@/lib/events/template-engine'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await runSheetFor(user!, (await params).id, req.nextUrl.searchParams.get('date'))) } catch (e) { return fail(e) }
}
