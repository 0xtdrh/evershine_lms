/** 6-1 forms: close / reopen (forms:update) or archive (forms:delete). Body { status: CLOSED | PUBLISHED | ARCHIVED }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { setFormStatus } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

const body = z.object({ status: z.enum(['CLOSED', 'PUBLISHED', 'ARCHIVED']) })
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const { error, user } = await staff(parsed.data.status === 'ARCHIVED' ? 'delete' : 'update')
  if (error) return error
  try { return successResponse(await setFormStatus(user!, (await params).id, parsed.data.status)) } catch (e) { return fail(e) }
}
