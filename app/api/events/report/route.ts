/** The events report (S1289): ?period=YYYY-MM or YYYY. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { eventsReport } from '@/lib/events/money'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await eventsReport(user!, req.nextUrl.searchParams.get('period') ?? '')) } catch (e) { return fail(e) }
}
