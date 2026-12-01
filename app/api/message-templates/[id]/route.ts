/** 6-2: PATCH = save a template · DELETE = delete it (built-in ones can only be switched off). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { deleteTemplate, saveTemplate } from '@/lib/messages/engine'
import { fail, staff } from '@/lib/messages/http'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveTemplate(user!.id, (await params).id, await req.json()), 'Saved') } catch (e) { return fail(e) }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('delete')
  if (error) return error
  try { await deleteTemplate((await params).id); return successResponse({ ok: true }) } catch (e) { return fail(e) }
}
