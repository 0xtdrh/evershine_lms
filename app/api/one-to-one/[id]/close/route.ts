/** 949 (owner 16/12): POST — the student left: close this One-to-One and free the instructor's fixed time (one_to_one:update). */

import { successResponse } from '@/lib/api-response'
import { closeOneToOne } from '@/lib/one-to-one/engine'
import { oneToOneError, oneToOneUser } from '@/lib/one-to-one/http'

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await oneToOneUser('update')
  if ('error' in u) return u.error
  const { id } = await params
  try { return successResponse(await closeOneToOne(u.user, id)) } catch (e) { return oneToOneError(e) }
}
