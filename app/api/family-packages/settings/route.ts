/** GET / PUT the packages settings: mixing packages in one group, the numbers of the comparison. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { packageSettings, savePackageSettings } from '@/lib/family-packages/engine'
import { settingsSchema } from '@/lib/family-packages/rules'

export async function GET() {
  const g = await gate('read')
  if (g.error) return g.error
  return successResponse(await packageSettings())
}

export async function PUT(req: NextRequest) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = settingsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await savePackageSettings(v.data, g.user.id)) } catch (e) { return failure(e) }
}
