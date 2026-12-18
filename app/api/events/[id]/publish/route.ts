/** Publish a draft event (its booking form + public link are made). events:update */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publishEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await publishEvent(user!, (await params).id), 'Published') } catch (e) { return fail(e) }
}
