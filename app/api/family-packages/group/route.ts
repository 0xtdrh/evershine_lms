/** PUT { groupId, packageId | null } — S2739: this group is only for one package. */
import { z } from 'zod'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { setGroupPackage } from '@/lib/family-packages/engine'

export async function PUT(req: NextRequest) {
  const v = z.object({ groupId: z.string().min(1).max(40), packageId: z.string().max(40).nullable() }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const g = await gate('update', { groupId: v.data.groupId })
  if (g.error) return g.error
  try { await setGroupPackage(v.data.groupId, v.data.packageId); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
