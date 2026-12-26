/**
 * S2734 three questions a week. GET — my week; ?team=1(&week=YYYY-MM-DD) — the answers of my team.
 * POST { done, blocked?, promises[], isPrivate? } — saves mine (each promise = a task of mine).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { fail, worker } from '@/lib/work/http'
import { myCheckin, saveCheckin, teamCheckins } from '@/lib/weekly/engine'
import { realDay } from '@/lib/validation/day'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    if (sp.get('team') !== '1') return successResponse(await myCheckin(user!))
    const week = sp.get('week')
    return successResponse(await teamCheckins(user!, week ? realDay().parse(week) : undefined))
  } catch (e) { return fail(e) }
}

const schema = z.object({
  done: z.string().trim().min(2).max(600), blocked: z.string().max(600).nullable().optional(), promises: z.array(z.string().max(200)).max(5).default([]), isPrivate: z.boolean().optional(),
})
export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await saveCheckin(user!, schema.parse(await request.json()) as never)) } catch (e) { return fail(e) }
}
