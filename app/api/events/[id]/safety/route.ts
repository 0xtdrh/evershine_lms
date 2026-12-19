/** Tick the safety list (every line) before the door opens (S1254). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { tickSafety } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await tickSafety(user!, (await params).id, Number(((await req.json().catch(() => ({}))) as { ticked?: number }).ticked ?? 0))) } catch (e) { return fail(e) }
}
