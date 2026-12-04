/**
 * S366 (owner 4/12): which key numbers each JOB TITLE sees above the lists (else the role's). Super Admin only.
 * GET → { catalog, titles } · PUT { titleId, screen, keys[] } (empty keys = back to the role's numbers).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { forgetCached } from '@/lib/cache/ttl'
import { NUMBERS, SCREENS, cleanKeys, cleanSetting } from '@/lib/screens/numbers'
import { superAdmin } from '@/lib/job-titles/http'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
const KEY = 'screens.numbers'

export async function GET() {
  const w = await superAdmin()
  if (w.err) return w.err
  return successResponse({ catalog: NUMBERS, screens: SCREENS, titles: cleanSetting(await getSetting(KEY, { titles: {} })).titles })
}

const body = z.object({ titleId: z.string().min(1).max(40), screen: z.enum(SCREENS), keys: z.array(z.string().max(20)).max(6) })

export async function PUT(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const title = await prisma.jobTitle.findUnique({ where: { id: p.data.titleId }, select: { id: true } })
  if (!title) return errors.notFound('Job title')
  const s = cleanSetting(await getSetting(KEY, { titles: {} }))
  const keys = cleanKeys(p.data.screen, p.data.keys)
  const one = { ...(s.titles[p.data.titleId] ?? {}) }
  if (keys.length) one[p.data.screen] = keys
  else delete one[p.data.screen]
  if (Object.keys(one).length) s.titles[p.data.titleId] = one
  else delete s.titles[p.data.titleId]
  await setSetting(KEY, s, w.user!.id)
  forgetCached('screen-numbers:', true)
  return successResponse(s.titles[p.data.titleId] ?? {})
}
