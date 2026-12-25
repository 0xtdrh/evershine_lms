/** S2775: ad links — the click, who came from it, the numbers per ad. */
import { prisma } from '@/lib/prisma'
import { AD_COOKIE, PUZZLE, adNumbers, codeOfSource, sourceOfAd, validCode, type AdInput } from './rules'

/** The ad this request came through: the source itself («AD:<code>», the late follow-up jobs) or the visitor's cookie. Never throws. */
export async function adOf(source?: string | null): Promise<{ id: string | null; name: string | null; source: string } | null> {
  let code = codeOfSource(source)
  if (!code) {
    try { code = (await (await import('next/headers')).cookies()).get(AD_COOKIE)?.value ?? null } catch { return null } // a job, not a request
  }
  if (code === PUZZLE) return { id: null, name: null, source: 'PUZZLE' }
  if (!validCode(code)) return null
  const ad = await prisma.adLink.findUnique({ where: { code }, select: { id: true, name: true } }).catch(() => null)
  return ad ? { ...ad, source: sourceOfAd(code) } : null
}

export async function newCode(): Promise<string> {
  const { randomBytes } = await import('crypto')
  for (;;) {
    const code = [...randomBytes(6)].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
    if (code !== PUZZLE && !(await prisma.adLink.findUnique({ where: { code } }))) return code
  }
}

const data = (v: AdInput) => ({
  name: v.name, channel: v.channel, target: v.target, targetRef: ['COURSE', 'FORM'].includes(v.target) ? v.targetRef || null : null,
  message: v.target === 'WHATSAPP' ? v.message || null : null, cost: v.cost ?? null, active: v.active,
})
export const createAd = async (v: AdInput, userId: string) => prisma.adLink.create({ data: { ...data(v), code: await newCode(), createdById: userId } })
export const updateAd = (id: string, v: AdInput) => prisma.adLink.update({ where: { id }, data: data(v) })

/** What each ad brought. «Paying» = a child of that customer paid something after coming through the ad (refunds taken off). */
export async function listAds(see: { income: boolean; cost: boolean }) {
  const ads = await prisma.adLink.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
  const contacts = await prisma.crmContact.findMany({ where: { adLinkId: { in: ads.map((a) => a.id) } }, select: { adLinkId: true, guardianId: true, stage: true, createdAt: true } })
  const gids = contacts.map((c) => c.guardianId).filter((x): x is string => !!x)
  const kids = gids.length ? await prisma.guardian.findMany({ where: { id: { in: gids } }, select: { id: true, students: { select: { id: true, feeInvoices: { where: { paidAmount: { gt: 0 } }, select: { paidAmount: true, refundedAmount: true, createdAt: true } } } } } }) : []
  return ads.map((a) => {
    const mine = contacts.filter((c) => c.adLinkId === a.id)
    let paying = 0, income = 0
    const seen = new Set<string>()
    for (const c of mine) for (const s of kids.find((k) => k.id === c.guardianId)?.students ?? []) {
      if (seen.has(s.id)) continue
      const net = s.feeInvoices.filter((i) => i.createdAt >= c.createdAt).reduce((t, i) => t + Number(i.paidAmount) - Number(i.refundedAmount ?? 0), 0)
      if (net > 0) { seen.add(s.id); paying++; income += net }
    }
    const n = adNumbers({ clicks: a.clicks, customers: mine.length, joined: mine.filter((c) => ['BOOKED', 'JOINED', 'FIRST_MONTH', 'CONTINUED'].includes(c.stage)).length, paying, cost: a.cost == null ? null : Number(a.cost) })
    return { id: a.id, code: a.code, name: a.name, channel: a.channel, target: a.target, targetRef: a.targetRef, message: a.message, active: a.active, createdAt: a.createdAt, ...n, income: see.income ? Math.round(income) : null, cost: see.cost ? n.cost : null, costPerPaying: see.cost ? n.costPerPaying : null }
  })
}

/** The forms and courses an ad may open (the picker). */
export async function adTargets() {
  const [forms, courses] = await Promise.all([
    prisma.formDef.findMany({ where: { status: { notIn: ['DRAFT', 'ARCHIVED'] } }, select: { slug: true, titleAr: true, titleEn: true }, orderBy: { updatedAt: 'desc' }, take: 100 }).catch(() => []),
    prisma.courseListing.findMany({ select: { slug: true, titleAr: true, titleEn: true }, take: 100 }).catch(() => []),
  ])
  return { forms, courses }
}


/** what the families paid: for who sees the invoices of every place (the cost of an ad: also for who runs the ads) */
export async function seesAdMoney(user: { id: string; role: string }): Promise<boolean> {
  const { checkPermission } = await import('@/lib/rbac')
  const { loadPlaces } = await import('@/lib/places/server')
  return checkPermission(user.role as never, 'fees', 'read') && (await loadPlaces(user as never)).all
}
