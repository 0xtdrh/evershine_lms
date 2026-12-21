/** S1399: a school / company / place's children list for its private event. GET · POST { text } or { xlsx: base64 } · DELETE ?bookingId= · events:update */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { addHostList, hostList, removeFromHostList } from '@/lib/events/host-list'

type P = { params: Promise<{ id: string }> }
export async function GET(_: NextRequest, { params }: P) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await hostList(user!, (await params).id)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { text?: string; xlsx?: string }
    return successResponse(await addHostList(user!, (await params).id, { text: typeof b.text === 'string' ? b.text : null, xlsx: typeof b.xlsx === 'string' ? b.xlsx : null }), 'Saved')
  } catch (e) { return fail(e) }
}
export async function DELETE(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await removeFromHostList(user!, (await params).id, (req.nextUrl.searchParams.get('bookingId') ?? '').slice(0, 40))) } catch (e) { return fail(e) }
}
