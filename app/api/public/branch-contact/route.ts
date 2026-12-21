/**
 * S846 (owner 15/12): «forgot the password» with a phone number tells parents to call the branch — this gives the page the
 * main branch's phone / WhatsApp to put on a button (no login). Only the numbers the company publishes anyway.
 */
import { successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { getFinanceSettings } from '@/lib/fees/payment-settings'

export const dynamic = 'force-dynamic'

export async function GET() {
  const main = await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { phone: true, whatsapp: true } }).catch(() => null)
  const company = ((await getFinanceSettings().catch(() => null)) as { companyPhone?: string } | null)?.companyPhone || ''
  const phone = (main?.phone || company || '').trim()
  const whatsapp = (main?.whatsapp || main?.phone || company || '').trim()
  return successResponse({ phone: phone || null, whatsapp: whatsapp || null })
}
