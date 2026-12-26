/** The printed invoice of a body (/reports/event-invoice/<event id>). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { hostDocument } from '@/lib/events/private'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await hostDocument(user!, (await params).id)) } catch (e) { return fail(e) }
}
