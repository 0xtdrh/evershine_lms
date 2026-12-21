/** S1396: the report a sponsor / partner gets after the event. GET ?partnerId= · events:read */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { sponsorReport } from '@/lib/events/sponsor-report'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await sponsorReport(user!, (await params).id, (req.nextUrl.searchParams.get('partnerId') ?? '').slice(0, 40))) } catch (e) { return fail(e) }
}
