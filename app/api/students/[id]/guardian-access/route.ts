/**
 * X13 (owner 29/11): separated parents.
 * GET — each linked parent's areas for this student (all on when not set). PUT { guardianId, money, learning, media,
 * requests, payer, reason } — the branch (students:update, the student's place) switches areas; reason required.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { pickupBlocked } from '@/lib/pickup/blocked'
import { accessRowsOf, areasOfRow, setAccess } from '@/lib/family/access'

type P = { params: Promise<{ id: string }> }

export async function GET(_r: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  if (!checkPermission(session.user.role as Role, 'students', 'read') || !(await canSeeStudent(session.user, id))) return errors.forbidden()
  const barred = (await pickupBlocked([id])).get(id)
  const [parents, rows] = await Promise.all([
    prisma.guardian.findMany({ where: { students: { some: { id } }, selfAccount: false }, select: { id: true, firstName: true, lastName: true, relationship: true } }),
    accessRowsOf(id),
  ])
  return successResponse(parents.map((g) => { const r = rows.find((x) => x.guardianId === g.id); return { guardianId: g.id, name: `${g.firstName} ${g.lastName}`.trim(), relationship: g.relationship, ...areasOfRow(r), noPickup: !!barred?.has(g.id), reason: r?.reason ?? null, updatedAt: r?.updatedAt ?? null } }))
}

const body = z.object({ guardianId: z.string().min(1).max(40), money: z.boolean(), learning: z.boolean(), media: z.boolean(), requests: z.boolean(), payer: z.boolean(), reason: z.string().trim().min(3).max(300) })

export async function PUT(req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  if (!checkPermission(session.user.role as Role, 'students', 'update') || !(await canSeeStudent(session.user, id))) return errors.forbidden()
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await setAccess(session.user, { studentId: id, ...p.data } as never)
  if (!r.ok) return errors.notFound('Parent')
  return successResponse({ ok: true })
}
