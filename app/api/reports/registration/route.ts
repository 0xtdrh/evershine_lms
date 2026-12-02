/** 6-8: GET ?days=30 — the registration report (crm:approve: managers / admins / marketing). */
import { NextRequest } from 'next/server'
import { successResponse, errors } from '@/lib/api-response'
import { registrationReport } from '@/lib/register/report'
import { fail, staff } from '@/lib/crm/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  const days = Number(req.nextUrl.searchParams.get('days') || 30)
  if (!Number.isFinite(days)) return errors.badRequest('days')
  try { return successResponse(await registrationReport(user!, days)) } catch (e) { return fail(e) }
}
