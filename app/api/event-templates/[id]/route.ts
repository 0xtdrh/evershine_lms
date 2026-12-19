/** One template: details (numbers, piece votes, lessons) and edit (version + 1). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { saveTemplate, templateDetail } from '@/lib/events/template-engine'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await templateDetail((await params).id)) } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveTemplate(user!, (await params).id, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
