/** PUT = change a package (new children only) · PATCH { status } = open / close / back to a draft · DELETE = one nobody ever took */
import { z } from 'zod'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { deletePackage, setPackageStatus, updatePackage } from '@/lib/family-packages/engine'
import { packageSchema, STATUSES } from '@/lib/family-packages/rules'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, { params }: Ctx) {
  const g = await gate('create')
  if (g.error) return g.error
  const v = packageSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await updatePackage((await params).id, v.data)) } catch (e) { return failure(e) }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = z.object({ status: z.enum(STATUSES) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await setPackageStatus((await params).id, v.data.status)) } catch (e) { return failure(e) }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const g = await gate('delete')
  if (g.error) return g.error
  try { await deletePackage((await params).id); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
