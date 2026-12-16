/** PATCH { name } renames, DELETE removes one of MY passkey devices (it stops signing in at once). */
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { removeDevice, renameDevice } from '@/lib/security/passkey'
import { passkeyFail } from '@/lib/security/passkey-http'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { name?: unknown }
    await renameDevice(session!.user.id as string, id, body.name)
    return successResponse({ id }, 'Saved · اتحفظ')
  } catch (err) { return passkeyFail(err) }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  try {
    await removeDevice(session!.user.id as string, id)
    return successResponse({ id }, 'Removed · اتمسح')
  } catch (err) { return passkeyFail(err) }
}
