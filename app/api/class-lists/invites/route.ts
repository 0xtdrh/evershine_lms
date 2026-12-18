/**
 * Schools pack B piece 2 — STAFF: the family codes of a place / group (activated or not) and the links waiting for approval.
 * GET ?campusId=&groupId=  (students:read + the place)   POST { inviteId, approve } (students:update + the place)
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { loadPlaces } from '@/lib/places/server'
import { prisma } from '@/lib/prisma'
import { decideHeld, invitesOf } from '@/lib/class-lists/invites'
import { AccountError } from '@/lib/accounts/engine'

async function placeOk(user: { id: string; role: string }, campusId: string | null | undefined) {
  if (!campusId) return false
  const p = await loadPlaces(user as never)
  // hunt 18/12: family codes + list mobiles are a whole-place thing — never for instructors (owner S491: no family numbers)
  return !p.onlyGroups && (p.all || p.campusIds.includes(campusId))
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const denied = requirePermission(session.user.role, 'students', 'read')
  if (denied) return denied
  const sp = request.nextUrl.searchParams
  const groupId = sp.get('groupId')
  const campusId = groupId ? (await prisma.classSection.findUnique({ where: { id: groupId }, select: { campusId: true } }))?.campusId : sp.get('campusId')
  if (!(await placeOk(session.user, campusId))) return errors.forbidden()
  return successResponse(await invitesOf(groupId ? { groupId } : { campusId: campusId! }))
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const denied = requirePermission(session.user.role, 'students', 'update')
  if (denied) return denied
  const b = (await request.json().catch(() => null)) as { inviteId?: string; approve?: boolean } | null
  if (!b?.inviteId || typeof b.approve !== 'boolean') return errors.badRequest('Bad request')
  const inv = await prisma.familyInvite.findUnique({ where: { id: b.inviteId }, select: { campusId: true } })
  if (!inv || !(await placeOk(session.user, inv.campusId))) return errors.forbidden()
  try { return successResponse(await decideHeld(b.inviteId, session.user.id, b.approve)) } catch (e) {
    if (e instanceof AccountError) return errors.badRequest(e.message)
    throw e
  }
}
