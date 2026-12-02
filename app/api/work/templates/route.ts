/**
 * S151 project templates. GET — all (the built-in ones, changed / off, and the new ones).
 * PUT { key, ar, en?, icon?, days, tasks: [{ ar, en?, day, role, priority? }] } — save (a new key = a new template) · managers.
 * PATCH { key, active } — show / hide · DELETE ?key= — back to the first version (built-in) or delete (new).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { checkPermission } from '@/lib/rbac'
import { successResponse } from '@/lib/api-response'
import { allTemplates, resetTemplate, saveTemplate, setTemplateActive } from '@/lib/work/templates-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse({ templates: await allTemplates(), canEdit: checkPermission(user!.role as never, 'work_tasks', 'update') }) } catch (e) { return fail(e) }
}

export async function PUT(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await saveTemplate(user!, await request.json()), 'Saved · اتحفظ') } catch (e) { return fail(e) }
}

export async function PATCH(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ key: z.string().max(30), active: z.boolean() }).parse(await request.json())
    return successResponse(await setTemplateActive(user!, v.key!, !!v.active))
  } catch (e) { return fail(e) }
}

export async function DELETE(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await resetTemplate(user!, request.nextUrl.searchParams.get('key') ?? '')) } catch (e) { return fail(e) }
}
