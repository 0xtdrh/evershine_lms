/**
 * S330 (screens batch 3-ب, owner 4/12): the person's own home page — which cards are hidden and their order.
 * GET → { pref } (null = the role's order). PUT { order, hidden } saves; PUT { reset: true } goes back to the role's order.
 * Only the signed-in person's own choice; kept on the server so it follows them to any device.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { prisma } from '@/lib/prisma'
import { cleanHomePref, homeSettingKey } from '@/lib/home/cards'

export const dynamic = 'force-dynamic'

export async function GET() {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  return successResponse({ pref: cleanHomePref(await getSetting<unknown>(homeSettingKey(s.user.id as string), null)) })
}

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const body = await req.json().catch(() => null)
  const key = homeSettingKey(s.user.id as string)
  try {
    if (body?.reset) {
      await prisma.appSetting.deleteMany({ where: { key } })
      return successResponse({ pref: null })
    }
    const pref = cleanHomePref(body)
    if (!pref) return errors.badRequest('order and hidden are needed')
    await setSetting(key, pref, s.user.id as string)
    return successResponse({ pref })
  } catch (e) {
    console.error('[HOME-CARDS]', e)
    return errors.internal()
  }
}
