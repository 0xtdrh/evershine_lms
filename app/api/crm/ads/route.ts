/** S2775: ad links — GET = the ads and what each brought (crm:read; money only with fees:read) · POST = a new ad (crm:export: the people who run marketing). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { fail, staff } from '@/lib/crm/http'
import { adTargets, createAd, listAds, seesAdMoney } from '@/lib/ads/engine'
import { adSchema } from '@/lib/ads/rules'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    // the ads are the company's: their money is for who sees every place
    const income = await seesAdMoney(user!)
    const { getSiteContent } = await import('@/lib/site/content-store')
    const canEdit = checkPermission(user!.role as never, 'crm', 'export')
    return successResponse({ ads: await listAds({ income, cost: income || canEdit }), money: income || canEdit, canEdit, whatsapp: !!(await getSiteContent()).contact.whatsapp, ...(canEdit ? await adTargets() : { forms: [], courses: [] }) })
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('export')
  if (error) return error
  try {
    return createdResponse(await createAd(adSchema.parse(await req.json().catch(() => ({}))) as never, user!.id))
  } catch (e) { return fail(e) }
}
