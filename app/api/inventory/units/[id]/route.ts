/**
 * KITS STAGE 1: GET = one unit by id or QR code (history + what you may do now); POST = an action (take, return with
 * missing parts, move, damaged, lost, found, maintenance, refill, write off). inventory:read is enough to try: the rules
 * decide (an instructor only takes a free unit of his places and returns his own).
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { readUnitCode, unitActionSchema } from '@/lib/inventory/rules'
import { unitAction, unitDetail } from '@/lib/inventory/engine'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await invGate('read')
  if (g.error) return g.error
  const raw = decodeURIComponent((await params).id)
  try { return successResponse(await unitDetail(readUnitCode(raw) ?? raw, g.user, g.places)) } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await invGate('read')
  if (g.error) return g.error
  const p = unitActionSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  const raw = decodeURIComponent((await params).id)
  const code = readUnitCode(raw)
  const id = code ? (await prisma.invUnit.findUnique({ where: { code }, select: { id: true } }))?.id ?? raw : raw
  try { return successResponse(await unitAction(id, { ...p.data, scanned: p.data.scanned || !!code }, g.user, g.places)) } catch (e) { return invFailure(e) }
}
