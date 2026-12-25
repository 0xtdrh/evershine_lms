/** S1293 / S1726: GET = the schools board (crm:read; my schools only, money for the management) · POST = a new school (crm:create). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/crm/http'
import { addSchool, schoolsBoard } from '@/lib/schools/board'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await schoolsBoard(user!)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse(await addSchool(user!, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
