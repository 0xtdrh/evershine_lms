/** S2775: change one ad (crm:export). An ad is stopped, never deleted: its customers keep their source. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { fail, staff } from '@/lib/crm/http'
import { updateAd } from '@/lib/ads/engine'
import { adSchema, type AdInput } from '@/lib/ads/rules'

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff('export')
  if (error) return error
  const { id } = await params
  try {
    if (!(await prisma.adLink.count({ where: { id } }))) return errors.notFound('Ad')
    return successResponse(await updateAd(id, adSchema.parse(await req.json().catch(() => ({}))) as never as AdInput))
  } catch (e) { return fail(e) }
}
