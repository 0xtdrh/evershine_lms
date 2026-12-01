/** 6-3: «remind them» — a bell to everyone of the audience who has not answered its form (once a day each). spotlight:update. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { remindNotDone } from '@/lib/spotlight/engine'
import { fail, staff } from '@/lib/spotlight/http'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('update')
  if (error) return error
  try { return successResponse(await remindNotDone((await params).id)) } catch (e) { return fail(e) }
}
