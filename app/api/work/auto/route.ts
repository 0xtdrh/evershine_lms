/**
 * Tasks development batch 1: automatic tasks settings — each kind on / off, for whom (a role or a named person), hours;
 * hours late before it climbs; a running group «lost students» below N. GET work_tasks:read · PUT work_tasks:update.
 * POST — run the sweep now (work_tasks:update).
 */
import { NextRequest } from 'next/server'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { AUTO_KINDS } from '@/lib/work/auto-rules'
import { autoSettings, autoTasksSweep, saveAutoSettings } from '@/lib/work/auto-engine'
import { people } from '@/lib/work/engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  if (!checkPermission(user!.role as never, 'work_tasks', 'read')) return errors.forbidden()
  try { return successResponse({ settings: await autoSettings(), kinds: AUTO_KINDS, people: await people(user!), canEdit: checkPermission(user!.role as never, 'work_tasks', 'update') }) } catch (e) { return fail(e) }
}

export async function PUT(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  if (!checkPermission(user!.role as never, 'work_tasks', 'update')) return errors.forbidden()
  try { await saveAutoSettings(await request.json(), user!.id); return successResponse(await autoSettings(), 'Saved · اتحفظ') } catch (e) { return fail(e) }
}

export async function POST() {
  const { error, user } = await worker()
  if (error) return error
  if (!checkPermission(user!.role as never, 'work_tasks', 'update')) return errors.forbidden()
  return successResponse(await autoTasksSweep())
}
