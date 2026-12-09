/** 6-2: send a template to MYSELF with the example values (my e-mail, my bell, a WhatsApp link to my mobile if given). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { sendTemplate } from '@/lib/messages/engine'
import { VARIABLES } from '@/lib/messages/render'
import { publicOrigin } from '@/lib/http/origin'
import { fail, staff } from '@/lib/messages/http'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { prisma } from '@/lib/prisma'

/** The staff member's own mobile (from the role profile), for the WhatsApp test. */
async function ownPhone(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { teacher: { select: { phoneNumber: true } }, accountant: { select: { phoneNumber: true } }, secretary: { select: { phoneNumber: true } }, marketingStaff: { select: { phoneNumber: true } } } })
  return u?.teacher?.phoneNumber || u?.accountant?.phoneNumber || u?.secretary?.phoneNumber || u?.marketingStaff?.phoneNumber || null
}

const body = z.object({ lang: z.enum(['en', 'ar']).default('ar') })
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // security review 2 (9/12): a test goes to MYSELF only (a typed number was a free company WhatsApp to anyone) — 10 an hour
  const { error, user } = await staff('read')
  if (error) return error
  if (!(await rateLimit(`msg-test:${user!.id}`, 10, HOUR)).ok) return errorResponse('RATE_LIMITED', 'Too many tests — try again later · تجارب كتير — جرّب بعدين', 429)
  const parsed = body.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const vars = Object.fromEntries(Object.entries(VARIABLES).map(([k, v]) => [k, v.example]))
    const r = await sendTemplate((await params).id, { userId: user!.id, email: user!.email, phone: await ownPhone(user!.id), lang: parsed.data.lang ?? 'ar' }, vars,
      { relatedType: 'TEST', relatedId: user!.id, byUserId: user!.id, origin: publicOrigin(req.headers, req.nextUrl.origin, process.env) })
    return successResponse(r)
  } catch (e) { return fail(e) }
}
