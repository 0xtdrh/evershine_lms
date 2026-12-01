/** 6-3: PATCH = save (spotlight:update) · DELETE = remove (spotlight:delete). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { deleteSpotlight, saveSpotlight } from '@/lib/spotlight/engine'
import { fail, staff } from '@/lib/spotlight/http'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveSpotlight(user!, (await params).id, await req.json()), 'Saved') } catch (e) { return fail(e) }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('delete')
  if (error) return error
  try { await deleteSpotlight((await params).id); return successResponse({ ok: true }) } catch (e) { return fail(e) }
}
