/**
 * GET /api/partner-portal/help — S1130: the help-centre answers written for partners (audience PARTNER), read-only.
 * S1339 (owner 18/12): + `contact` = who to ask on WhatsApp when an answer is not enough: the partner's account manager
 * (named only when the number is his own — his instructor file), else the first mobile / WhatsApp of the partner's branch,
 * then of our own branches (a landline cannot take WhatsApp).
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { listArticles } from '@/lib/support/engine'
import { prisma } from '@/lib/prisma'
import { whatsappLink } from '@/lib/messages/render'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  try {
    const all = await listArticles({ role: 'PARTNER', manage: false })
    return successResponse({ articles: all.filter((a) => a.audience === 'PARTNER'), contact: await contactOf(ctx.partnerId, ctx.partnerName) })
  } catch (e) { console.error('[PP_HELP]', e); return errors.internal() }
}

async function contactOf(partnerId: string, partnerName: string): Promise<{ name: string | null; link: string | null }> {
  try {
    const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { accountManagerId: true, leadCampusId: true } })
    const mid = p?.accountManagerId ?? null
    const [admin, teacher, user] = mid ? await Promise.all([
      prisma.admin.findUnique({ where: { userId: mid }, select: { firstName: true, lastName: true } }),
      prisma.teacher.findUnique({ where: { userId: mid }, select: { firstName: true, lastName: true, phoneNumber: true } }),
      prisma.user.findUnique({ where: { id: mid }, select: { displayName: true, isActive: true } }),
    ]) : [null, null, null]
    const active = !!user?.isActive
    const person = active ? (admin ?? teacher) : null
    const name = person ? `${person.firstName} ${person.lastName ?? ''}`.trim() : active ? user?.displayName ?? null : null
    const campus = p?.leadCampusId ? await prisma.campus.findUnique({ where: { id: p.leadCampusId }, select: { phone: true, whatsapp: true } }) : null
    const text = `${partnerName}: `
    const own = active && teacher?.phoneNumber ? whatsappLink(teacher.phoneNumber, text) : null
    if (own) return { name, link: own }
    // retest 18/12: a branch landline cannot take WhatsApp — try the lead branch, then any of our own branches, for a mobile
    const mains = await prisma.campus.findMany({ where: { isActive: true, kind: 'MAIN' }, select: { phone: true, whatsapp: true }, orderBy: { createdAt: 'asc' } })
    for (const n of [campus?.whatsapp, campus?.phone, ...mains.flatMap((c) => [c.whatsapp, c.phone])]) {
      const link = n ? whatsappLink(n, text) : null
      if (link && /wa\.me\/201\d{9}\?/.test(link)) return { name: null, link }
    }
    return { name: null, link: null }
  } catch (e) { console.error('[PP_HELP_CONTACT]', e); return { name: null, link: null } }
}
