/** Batch 4: the partners of one event. GET · PUT add / change one · DELETE ?partnerId= · PATCH { collector } who takes the money, or { partnerId, rating, note }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { eventPartners, ratePartner, removeEventPartner, saveEventPartner, setCollector } from '@/lib/events/partners'

type P = { params: Promise<{ id: string }> }
export async function GET(_: NextRequest, { params }: P) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await eventPartners(user!, (await params).id)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveEventPartner(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
export async function DELETE(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await removeEventPartner(user!, (await params).id, req.nextUrl.searchParams.get('partnerId') ?? '')) } catch (e) { return fail(e) }
}
export async function PATCH(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const id = (await params).id, b = ((await req.json().catch(() => null)) ?? {}) as { collector?: string | null; partnerId?: string }
    return successResponse('collector' in b ? await setCollector(user!, id, b.collector ? String(b.collector) : null) : await ratePartner(user!, id, String(b.partnerId ?? ''), b), 'Saved')
  } catch (e) { return fail(e) }
}
