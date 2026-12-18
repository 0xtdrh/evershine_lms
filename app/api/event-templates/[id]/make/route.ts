/** «Make it and announce it» (S1267): { preview: true } shows what will be made; without it the event is made. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { makeFromTemplate, makePreview } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('create')
  if (error) return error
  try {
    const body = (await req.json().catch(() => ({}))) as Parameters<typeof makePreview>[2] & { preview?: boolean }
    const id = (await params).id
    return successResponse(body.preview ? await makePreview(user!, id, body) : await makeFromTemplate(user!, id, body))
  } catch (e) { return fail(e) }
}
