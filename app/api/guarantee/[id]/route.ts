/** 6-7-ب: POST { approve, note } — refund (whole net paid, child leaves the group) or reject a «not happy» answer (guarantee:approve). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { canSeeStudent } from '@/lib/places/server'
import { decide } from '@/lib/guarantee/engine'
import { fail, staff } from '@/lib/guarantee/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('approve')
  if (error) return error
  try {
    const id = (await params).id
    const row = await prisma.guaranteeAnswer.findUnique({ where: { id }, select: { studentId: true } })
    if (!row || !(await canSeeStudent(user as never, row.studentId))) return errors.notFound('Answer')
    const v = z.object({ approve: z.boolean(), note: z.string().trim().max(1000).nullish() }).parse(await req.json())
    return successResponse(await decide(user!.id, id, v.approve, v.note))
  } catch (e) { return fail(e) }
}
