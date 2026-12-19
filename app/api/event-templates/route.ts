/** Event templates (batch 2): list (+ the ready ones seeded once) and new. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { listTemplates, saveTemplate } from '@/lib/events/template-engine'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await listTemplates(user!, { status: req.nextUrl.searchParams.get('status'), search: req.nextUrl.searchParams.get('q') })) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return successResponse(await saveTemplate(user!, null, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
