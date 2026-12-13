/** Shared bits of the /api/courses-hub routes. Server only. */
import type { Role } from '@prisma/client'
import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { hubAccess } from './hub-engine'

export async function hubUser() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized() }
  const access = hubAccess(session.user.role as Role)
  if (!access) return { error: errors.forbidden() }
  return { user: { id: session.user.id, role: session.user.role as string }, access }
}
