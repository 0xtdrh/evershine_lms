/**
 * S133 (owner 24/12, before launch with the schools): a form owned by a partner's place carries the partner's logo beside ours
 * (setting «Their logo → on their forms», company < kind < partner), and each new answer tells the partner's managers in the portal.
 * Never throws: a form works the same without it.
 */
import { prisma } from '@/lib/prisma'

async function partnerOfCampus(campusId: string | null) {
  if (!campusId) return null
  const c = await prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true, kind: true } })
  return c?.kind === 'PARTNER' && c.partnerId ? c.partnerId : null
}

/** The partner's name + logo link for the public form page (null = TechNova only). */
export async function formBrand(campusId: string | null): Promise<{ name: string; logo: string } | null> {
  try {
    const partnerId = await partnerOfCampus(campusId)
    if (!partnerId) return null
    const { partnerPrefs } = await import('./settings')
    if (!(await partnerPrefs(partnerId)).branding.forms) return null
    const [p, logo] = await Promise.all([
      prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, isActive: true } }),
      prisma.partnerLogo.findUnique({ where: { partnerId }, select: { updatedAt: true } }),
    ])
    if (!p?.isActive || !logo) return null
    return { name: p.name, logo: `/api/public/partner-logo/${partnerId}?v=${logo.updatedAt.getTime()}` }
  } catch (e) { console.warn('[FORM_BRAND]', e); return null }
}

/** «A new answer on your form» → the partner's managers (portal bell). Names / phones are never put in the notice. */
export async function tellPartnerOfAnswer(form: { id: string; titleEn: string; titleAr: string; campusId: string | null }) {
  try {
    const partnerId = await partnerOfCampus(form.campusId)
    if (!partnerId) return 0
    const ids = (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true }, select: { id: true } })).map((u) => u.id)
    if (!ids.length) return 0
    const { notifyUsers } = await import('@/lib/notifications/events')
    await notifyUsers(ids, 'PARTNER_FORM', { title: `A new answer: ${form.titleEn || form.titleAr}`, titleAr: `رد جديد على: ${form.titleAr || form.titleEn}`, message: 'TechNova will follow it up with you.', messageAr: 'TechNova هتتابعه معاكم.', relatedId: form.id })
    return ids.length
  } catch (e) { console.warn('[FORM_PARTNER]', e); return 0 }
}
