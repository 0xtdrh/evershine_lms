/** 6-1 forms: GET = the forms I see (forms:read) · POST = a new form from a template or from scratch (forms:create). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createForm, listForms } from '@/lib/forms/engine'
import { fromTemplate } from '@/lib/forms/templates'
import { fail, staff } from '@/lib/forms/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await listForms(user!, { status: req.nextUrl.searchParams.get('status') ?? undefined })) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const input = typeof body.template === 'string' && !body.fields ? fromTemplate(body.template) : body
    if (!input) return fail(new (await import('@/lib/forms/engine')).FormError('NOT_FOUND', 'Template not found · القالب مش موجود'))
    return createdResponse(await createForm(user!, { ...(input as object), campusId: (body.campusId as string | null | undefined) ?? undefined } as never))
  } catch (e) { return fail(e) }
}
