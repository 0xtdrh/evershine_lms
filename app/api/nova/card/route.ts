/**
 * G1: GET /api/nova/card?studentId= — the child's «نوفا» card (rank, progress, badges). The child, its parents (what the
 * settings let them see), its instructors and staff of its place. null while the module is off.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { studentViewer } from '@/lib/students/access'
import { prisma } from '@/lib/prisma'
import { childCard } from '@/lib/nova/engine'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  let id = req.nextUrl.searchParams.get('studentId') ?? ''
  if (!id && session.user.role === 'STUDENT') id = (await prisma.student.findFirst({ where: { userId: session.user.id }, select: { id: true } }))?.id ?? ''
  if (!id) return errors.badRequest('studentId')
  const v = await studentViewer(session.user as never, id)
  if (!v) return errors.forbidden()
  return successResponse(await childCard(id, v === 'PARENT' ? 'PARENT' : v === 'STUDENT' ? 'STUDENT' : 'STAFF'))
}
