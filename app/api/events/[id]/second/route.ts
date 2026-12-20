/** A second date of the same event (S1201): { date, tell } — the waiting families hear first. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { secondDate } from '@/lib/events/money'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return successResponse(await secondDate(user!, (await params).id, await req.json().catch(() => null)), 'Made') } catch (e) { return fail(e) }
}
