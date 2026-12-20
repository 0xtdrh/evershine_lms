/** S1235: may partners pick this template when they propose an event? { on } (managers). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { offerTemplate } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await offerTemplate(user!, (await params).id, ((await req.json().catch(() => null)) as { on?: unknown } | null)?.on === true)) } catch (e) { return fail(e) }
}
