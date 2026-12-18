/** Save a good event as a new draft template (S1224). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { saveEventAsTemplate } from '@/lib/events/template-engine'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return successResponse(await saveEventAsTemplate(user!, (await params).id)) } catch (e) { return fail(e) }
}
