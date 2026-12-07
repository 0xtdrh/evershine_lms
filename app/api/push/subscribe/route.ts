/**
 * Step 2 (owner 5/12) — phone notifications. GET = the public key + whether this person has a phone switched on;
 * POST { subscription } = switch this phone on; DELETE { endpoint } = switch it off. Any signed-in person (own phones only).
 */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { publicKey, removeSubscription, saveSubscription } from '@/lib/push/engine'

export const dynamic = 'force-dynamic'

const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/]
const pushEndpoint = z.string().url().max(2000).refine((v) => { try { const u = new URL(v); return u.protocol === 'https:' && PUSH_HOSTS.some((r) => r.test(u.hostname)) } catch { return false } }, 'Not a push service address')
const subSchema = z.object({ endpoint: pushEndpoint, keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(4).max(100) }) })

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const phones = await prisma.pushSubscription.count({ where: { userId: session.user.id } })
  return successResponse({ publicKey: await publicKey(), phones })
}

export async function POST(request: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const body = await request.json().catch(() => null)
  const parsed = subSchema.safeParse(body?.subscription)
  if (!parsed.success) return errors.badRequest('Wrong subscription · بيانات الاشتراك غلط')
  if (!/^https:\/\//.test(parsed.data.endpoint)) return errors.badRequest('Wrong subscription · بيانات الاشتراك غلط')
  await saveSubscription(session.user.id, parsed.data as never, request.headers.get('user-agent'))
  return successResponse({ on: true }, 'Notifications on · الإشعارات اشتغلت')
}

export async function DELETE(request: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const body = await request.json().catch(() => null)
  if (typeof body?.endpoint !== 'string') return errors.badRequest('endpoint is required')
  await removeSubscription(session.user.id, body.endpoint)
  return successResponse({ on: false })
}
