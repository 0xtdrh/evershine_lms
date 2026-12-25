/** S547: GET = the incidents I may see (?status=LIVE|OPEN|FOLLOW_UP|CLOSED&kind&campusId&studentId&from&to&q&id) · POST = a new report. */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { listIncidents, report } from '@/lib/incidents/engine'
import { failed, reporter } from '@/lib/incidents/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { error, user } = await reporter()
  if (error) return error
  const p = req.nextUrl.searchParams, g = (k: string) => p.get(k)?.trim().slice(0, 100) || undefined
  try { return successResponse(await listIncidents(user!, { status: g('status'), kind: g('kind'), campusId: g('campusId'), studentId: g('studentId'), from: g('from'), to: g('to'), q: g('q'), id: g('id') })) } catch (e) { return failed(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await reporter()
  if (error) return error
  const limited = await rateLimit(`incident:${user!.id}`, 20, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return createdResponse(await report(user!, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
