/** PUT /api/users/[id]/job-title { titleId | null } — put a staff member on a job title (Super Admin only, owner 4/12). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { assignTitle } from '@/lib/job-titles/engine'
import { superAdmin, titleFail } from '@/lib/job-titles/http'

export const dynamic = 'force-dynamic'
const schema = z.object({ titleId: z.string().min(5).max(40).nullable() })

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await assignTitle((await params).id, p.data.titleId))
  } catch (e) {
    return titleFail(e)
  }
}
