/** 6-1 forms: GET one form (forms:read) · PATCH = save the questions / settings / actions (forms:update). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { getForm, updateForm } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await getForm(user!, (await params).id)) } catch (e) { return fail(e) }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await updateForm(user!, (await params).id, await req.json()), 'Saved') } catch (e) { return fail(e) }
}
