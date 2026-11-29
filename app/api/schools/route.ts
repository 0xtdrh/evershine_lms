/**
 * 9-ج schools. GET ?q=&all=1 — staff (students:read): the list with active-student counts (places-limited); families
 * (parent / student) get names only (?q=) to pick from. POST — staff (students:update) add a school (same key = the existing one).
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errors, createdResponse, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { schoolKey, schoolSchema } from '@/lib/schools/rules'
import { ensureSchool, listSchools } from '@/lib/schools/engine'

export const dynamic = 'force-dynamic'
const FAMILY = ['PARENT', 'GUARDIAN', 'STUDENT']

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const q = req.nextUrl.searchParams.get('q')
  if (FAMILY.includes(session.user.role)) {
    const key = q ? schoolKey(q) : ''
    const city = req.nextUrl.searchParams.get('city')
    const rows = await prisma.school.findMany({ where: { isActive: true, ...(key ? { key: { contains: key } } : {}), ...(city ? { city } : {}) }, orderBy: [{ city: 'asc' }, { name: 'asc' }], take: 30, select: { id: true, name: true, area: true, city: true } })
    return successResponse(rows)
  }
  const denied = requirePermission(session.user.role as Role, 'students', 'read')
  if (denied) return denied
  return successResponse(await listSchools(session.user, { q, all: req.nextUrl.searchParams.get('all') === '1', city: req.nextUrl.searchParams.get('city') }))
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'students', 'update')
  if (denied) return denied
  const p = schoolSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const s = await ensureSchool({ name: p.data.name, area: p.data.area ?? null, city: p.data.city ?? null, type: p.data.type as never })
  if (!s) return errors.badRequest('The name is too short · الاسم قصير قوي')
  return createdResponse(s)
}
