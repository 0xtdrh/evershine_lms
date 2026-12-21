/**
 * S1716 (fix batch part د, 22/12): a staff WhatsApp button (receipt, top-up, certificate, birthday, monthly card, locked
 * lesson, account invite) sends through the API when the keys are set; otherwise the screen opens wa.me as before.
 *  GET  → { auto } (is the API on?)
 *  POST { phone, text, studentId? } → { sent } — staff only (families never), 120 an hour per person.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { isAutoWhatsAppConfigured, sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { rateLimit } from '@/lib/rate-limit-db'

const PORTAL = new Set(['PARENT', 'GUARDIAN', 'STUDENT', 'PARTNER'])
const body = z.object({ phone: z.string().trim().min(6).max(40), text: z.string().trim().min(1).max(1500), studentId: z.string().max(40).optional() })

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  return successResponse({ auto: !PORTAL.has(String(session.user.role)) && isAutoWhatsAppConfigured() })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (PORTAL.has(String(session.user.role))) return errors.forbidden()
  const p = body.safeParse(await req.json().catch(() => ({})))
  if (!p.success) return errors.badRequest('Phone and message are needed · محتاج الرقم والرسالة')
  if (!isAutoWhatsAppConfigured()) return successResponse({ sent: false, auto: false })
  if (!(await rateLimit(`wa-send:${session.user.id}`, 120, 3_600_000)).ok) return errors.badRequest('Too many messages this hour · رسايل كتير الساعة دي')
  // a person pressed «send» → it goes now (not held for the quiet hours)
  const sent = await sendWhatsAppText(p.data.phone, p.data.text, { now: true, studentId: p.data.studentId ?? null, sentById: session.user.id })
  return successResponse({ sent, auto: true })
}
