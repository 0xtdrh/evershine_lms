/** S142: change (help_center:update) or delete (help_center:delete) one answer of the help page. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { deleteArticle, saveArticle } from '@/lib/support/engine'
import { fail, helpStaff } from '@/lib/support/http'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await helpStaff('update')
  if (error) return error
  try { return successResponse(await saveArticle(user!.id, (await params).id, await request.json()), 'Saved · اتحفظت') } catch (e) { return fail(e) }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await helpStaff('delete')
  if (error) return error
  try { await deleteArticle((await params).id); return successResponse({ ok: true }, 'Deleted · اتمسحت') } catch (e) { return fail(e) }
}
