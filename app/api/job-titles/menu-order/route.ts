/**
 * S316 (screens batch 2, owner 4/12): the order of the menu sections for each JOB TITLE (else the role's). Super Admin only.
 * GET → { hubs, titles } · PUT { titleId, order[] } (empty order = back to the role's order).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { HUBS, HUB_KEYS, ROLE_HUB_ORDER, cleanNavOrderSetting, cleanOrder } from '@/lib/navigation/sections'
import { superAdmin } from '@/lib/job-titles/http'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
const KEY = 'nav.order'

export async function GET() {
  const w = await superAdmin()
  if (w.err) return w.err
  return successResponse({
    hubs: HUBS.map((h) => ({ key: h.key, en: h.en, ar: h.ar })),
    roleOrder: ROLE_HUB_ORDER,
    titles: cleanNavOrderSetting(await getSetting(KEY, { titles: {} })).titles,
  })
}

const body = z.object({ titleId: z.string().min(1).max(40), order: z.array(z.enum(HUB_KEYS)).max(HUB_KEYS.length) })

export async function PUT(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const title = await prisma.jobTitle.findUnique({ where: { id: p.data.titleId }, select: { id: true } })
  if (!title) return errors.notFound('Job title')
  const s = cleanNavOrderSetting(await getSetting(KEY, { titles: {} }))
  const order = cleanOrder(p.data.order)
  if (order.length) s.titles[p.data.titleId] = order
  else delete s.titles[p.data.titleId]
  await setSetting(KEY, s, w.user!.id)
  return successResponse({ order: s.titles[p.data.titleId] ?? [] })
}
