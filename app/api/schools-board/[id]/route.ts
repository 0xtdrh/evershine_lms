/** S1743: GET = one school (crm:read) · PATCH = branch, person in charge, target, exam days, linked workshops / codes (crm:update). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/crm/http'
import { saveDesk, schoolPage } from '@/lib/schools/board'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await schoolPage(user!, (await params).id)) } catch (e) { return fail(e) }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveDesk(user!, (await params).id, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
