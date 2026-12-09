/**
 * POST /api/pickup/[id]/hand — S638 «handed to …». Body { guardianId } | { personId } | { other: { name, relation,
 * calledParent: true, note? } } (someone not on the list: the desk calls a parent first; the family is told).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { canSeeGroup } from '@/lib/places/server'
import { handOver, type HandTo } from '@/lib/pickup/engine'
import { pickupError, pickupStaff } from '@/lib/pickup/http'

type Ctx = { params: Promise<{ id: string }> }
const id = z.string().min(5).max(40)
const body = z.union([
  z.object({ guardianId: id }),
  z.object({ personId: id }),
  z.object({ other: z.object({ name: z.string().trim().min(2).max(80), relation: z.string().trim().min(2).max(40), calledParent: z.literal(true), note: z.string().trim().max(300).optional() }) }),
])

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id: logId } = await params
  const s = await pickupStaff('create')
  if ('error' in s) return s.error
  const p = body.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const l = await prisma.pickupLog.findUnique({ where: { id: logId }, select: { classSectionId: true } })
  if (!l || !(await canSeeGroup(s.user, l.classSectionId))) return errors.notFound('Pickup')
  try { return successResponse(await handOver(s.user.id, logId, p.data as HandTo)) } catch (e) { return pickupError(e) }
}
