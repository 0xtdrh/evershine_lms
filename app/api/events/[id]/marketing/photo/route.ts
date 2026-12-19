/** A photo of a past event for the team to choose (?key=<attendee>:<n>), only while the family agrees. events:update */
import { NextRequest } from 'next/server'
import { eventFor } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { photoResponse } from '@/lib/events/marketing'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    await eventFor(user!, (await params).id)
    return await photoResponse((req.nextUrl.searchParams.get('key') ?? '').slice(0, 60))
  } catch (e) { return fail(e) }
}
