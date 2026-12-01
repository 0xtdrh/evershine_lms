/** 6-2: the messages sent about one form answer (e-mail / WhatsApp / bell) — a WhatsApp waiting for a click comes with its
 *  wa.me link. forms:read. */
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { getForm } from '@/lib/forms/engine'
import { messagesAbout } from '@/lib/messages/engine'
import { whatsappLink } from '@/lib/messages/render'
import { fail, staff } from '@/lib/forms/http'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const { id, rid } = await params
    await getForm(user!, id)
    if (!(await prisma.formResponse.findFirst({ where: { id: rid, formId: id }, select: { id: true } }))) return successResponse([])
    const rows = await messagesAbout('FORM_RESPONSE', rid)
    return successResponse(rows.map((m) => ({ ...m, link: m.status === 'MANUAL' && m.toPhone && m.body ? whatsappLink(m.toPhone, m.body) : null })))
  } catch (e) { return fail(e) }
}
