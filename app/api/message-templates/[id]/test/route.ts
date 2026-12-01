/** 6-2: send a template to MYSELF with the example values (my e-mail, my bell, a WhatsApp link to my mobile if given). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { sendTemplate } from '@/lib/messages/engine'
import { VARIABLES } from '@/lib/messages/render'
import { publicOrigin } from '@/lib/http/origin'
import { fail, staff } from '@/lib/messages/http'

const body = z.object({ phone: z.string().max(30).optional(), lang: z.enum(['en', 'ar']).default('ar') })
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  const parsed = body.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const vars = Object.fromEntries(Object.entries(VARIABLES).map(([k, v]) => [k, v.example]))
    const r = await sendTemplate((await params).id, { userId: user!.id, email: user!.email, phone: parsed.data.phone ?? null, lang: parsed.data.lang ?? 'ar' }, vars,
      { relatedType: 'TEST', relatedId: user!.id, byUserId: user!.id, origin: publicOrigin(req.headers, req.nextUrl.origin, process.env) })
    return successResponse(r)
  } catch (e) { return fail(e) }
}
