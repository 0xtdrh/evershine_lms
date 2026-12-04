/** PUT /api/job-titles/[id]/permissions — change a title's permissions (null = back to the base role). Super Admin only. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { setTitlePermissions } from '@/lib/job-titles/engine'
import { permsSchema } from '@/lib/job-titles/rules'
import { superAdmin, titleFail } from '@/lib/job-titles/http'

export const dynamic = 'force-dynamic'

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = permsSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await setTitlePermissions((await params).id, p.data.changes as never))
  } catch (e) {
    return titleFail(e)
  }
}
