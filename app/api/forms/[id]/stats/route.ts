/** 6-1 forms: the numbers of a form (opened, started, sent, steps, sources, choices) — forms:read. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { choiceCounts, formStats } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const id = (await params).id
    const [stats, choices] = await Promise.all([formStats(user!, id), choiceCounts(user!, id)])
    return successResponse({ ...stats, choices })
  } catch (e) { return fail(e) }
}
