/** S1331: the company's settings of the guests' passport (the defaults of every event). GET = events:read (+ the skills to choose from) · PUT = events:approve. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { fail, staff } from '@/lib/events/http'
import { guestSettings, saveGuestSettings } from '@/lib/events/guest-passport'

export async function GET(req: NextRequest) {
  const { error } = await staff('read')
  if (error) return error
  try {
    const subjectId = req.nextUrl.searchParams.get('subjectId')
    const skills = subjectId ? await prisma.courseSkill.findMany({ where: { subjectId }, orderBy: { order: 'asc' }, select: { id: true, nameEn: true, nameAr: true } }) : []
    return successResponse({ settings: await guestSettings(), skills })
  } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await saveGuestSettings(await req.json().catch(() => null), user!.id)) } catch (e) { return fail(e) }
}
