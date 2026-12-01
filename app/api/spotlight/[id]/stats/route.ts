/** 6-3: the numbers — seen by, views, clicked, closed; with a form: for how many, answered, not yet. spotlight:read. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { spotlightStats } from '@/lib/spotlight/engine'
import { fail, staff } from '@/lib/spotlight/http'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await spotlightStats((await params).id)) } catch (e) { return fail(e) }
}
