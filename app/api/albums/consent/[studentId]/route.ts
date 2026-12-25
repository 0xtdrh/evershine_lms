/** S2402: the photo consent of one child, for the branch. GET = the answer · PUT { album, marketing } = from a signed paper (never over a family's «no»). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import { consentOf, paperConsent } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

type Ctx = { params: Promise<{ studentId: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error, user } = await albumStaff()
  if (error) return error
  const { studentId } = await params
  if (!(await canSeeStudent(user!, studentId))) return errors.forbidden()
  return successResponse(await consentOf(studentId))
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await paperConsent(user!, (await params).studentId, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
