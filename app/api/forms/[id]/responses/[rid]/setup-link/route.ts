/**
 * 6-1 forms (owner 1/12): the password link of a family account made by a form is NEVER shown on the public page
 * (whoever typed the mobile may not own it). Staff call the family first, then send it by WhatsApp with one click:
 * POST → a fresh one-time link (older ones stop) + the WhatsApp text. forms:update. Automatic sending comes with the
 * WhatsApp API.
 */
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { getForm } from '@/lib/forms/engine'
import { whatsappLink } from '@/lib/messages/render'
import { publicOrigin } from '@/lib/http/origin'
import { fail, staff } from '@/lib/forms/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const { id, rid } = await params
    await getForm(user!, id)
    const r = await prisma.formResponse.findFirst({ where: { id: rid, formId: id }, select: { guardianId: true } })
    if (!r?.guardianId) return errors.badRequest('This answer has no family account · الرد ده مالوش حساب عيلة')
    const g = await prisma.guardian.findUnique({ where: { id: r.guardianId }, select: { id: true, firstName: true, phoneNumber: true, user: { select: { lastLogin: true } } } })
    if (!g) return errors.notFound('Family')
    if (g.user?.lastLogin) return errors.conflict('This family already signs in · العيلة دي بتدخل بحسابها فعلًا')
    const { newSetupLink } = await import('@/lib/accounts/engine')
    const link = await newSetupLink(g.id, user!.id)
    const url = `${publicOrigin(req.headers, req.nextUrl.origin, process.env)}${link.path}`
    const text = `أهلاً ${g.firstName} 👋\nعملنالك حساب عيلة على TechNova برقم موبايلك، تتابع منه ابنك (الحصص والفواتير والتقارير).\nاختار كلمة السر من هنا: ${url}`
    return successResponse({ whatsapp: whatsappLink(g.phoneNumber, text), expiresAt: link.expiresAt })
  } catch (e) { return fail(e) }
}
