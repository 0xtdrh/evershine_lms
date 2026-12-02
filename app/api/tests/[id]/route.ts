/** 6-6: GET one test (tests:read) · PATCH change it (tests:update) · DELETE (tests:delete, only if nobody took it). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { deleteTest, getTest, updateSchema, updateTest } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'

type P = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: P) {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await getTest((await params).id)) } catch (e) { return fail(e) }
}

export async function PATCH(req: NextRequest, { params }: P) {
  const { error } = await staff('update')
  if (error) return error
  try { return successResponse(await updateTest((await params).id, updateSchema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const { error } = await staff('delete')
  if (error) return error
  try { await deleteTest((await params).id); return successResponse({ deleted: true }) } catch (e) { return fail(e) }
}
