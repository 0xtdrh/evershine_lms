/** «What we learned» after the event, also kept on its template (S1242). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { addLessons } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await addLessons(user!, (await params).id, String(((await req.json().catch(() => ({}))) as { text?: string }).text ?? ''))) } catch (e) { return fail(e) }
}
