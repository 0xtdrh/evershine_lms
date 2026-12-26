/** Pay deals: the list with the people of the person's places, and a new deal (it waits for another person). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { failure, gate } from '@/lib/payroll/http'
import { dealsList, writeDeal } from '@/lib/payroll/engine'
import { dealSchema } from '@/lib/payroll/rules'

export async function GET() {
  const g = await gate('read')
  if (g.error) return g.error
  try {
    const [list, places, partners] = await Promise.all([
      dealsList(g.user),
      prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true, partnerId: true }, orderBy: { name: 'asc' } }),
      prisma.partner.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ])
    return successResponse({ ...list, places, partners })
  } catch (e) { return failure(e) }
}
export async function POST(req: NextRequest) {
  const g = await gate('create')
  if (g.error) return g.error
  const v = dealSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await writeDeal(g.user, v.data)) } catch (e) { return failure(e) }
}
