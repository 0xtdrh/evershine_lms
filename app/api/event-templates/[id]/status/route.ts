/** Approve (events:approve) / back to draft / archive (S1261). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { setTemplateStatus } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await setTemplateStatus(user!, (await params).id, ((await req.json().catch(() => ({}))) as { status: 'APPROVED' | 'DRAFT' | 'ARCHIVED' }).status)) } catch (e) { return fail(e) }
}
