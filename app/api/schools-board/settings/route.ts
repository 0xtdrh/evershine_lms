/** S1728 / S1730 / S1731: «worth a contract», the no-workshop reminder, the weekly summary. Read crm:read, save partners:update (the whole company). */
import { NextRequest } from 'next/server'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/crm/http'
import { boardSettings, saveBoardSettings } from '@/lib/schools/board'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  return successResponse(await boardSettings())
}

export async function PUT(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  if (!checkPermission(user!.role as never, 'partners', 'update')) return errors.forbidden()
  try { return successResponse(await saveBoardSettings(user!.id, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
