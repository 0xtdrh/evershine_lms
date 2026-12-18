/** Approve (events:approve) / back to draft / archive (S1261). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { setTemplateStatus } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = z.object({ status: z.enum(['APPROVED', 'DRAFT', 'ARCHIVED']) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await setTemplateStatus(user!, (await params).id, v.data.status)) } catch (e) { return fail(e) }
}
