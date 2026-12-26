/**
 * WhatsApp sending. Server-only.
 *
 * Today: no WhatsApp Business API account, so messages are sent by staff with
 * one click (a wa.me link opens WhatsApp with the text ready — see
 * whatsappNumber in lib/students/portal-password.ts).
 *
 * Later (owner, 2026-10-02): automatic sending through the WhatsApp Business
 * (Cloud) API. Set WHATSAPP_CLOUD_TOKEN and WHATSAPP_PHONE_NUMBER_ID in the
 * host's environment; isAutoWhatsAppConfigured() then returns true and the
 * "send receipts automatically" setting can be switched on.
 */

import { whatsappNumber } from '@/lib/students/portal-password'

export function isAutoWhatsAppConfigured(): boolean {
  return !!(process.env.WHATSAPP_CLOUD_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim())
}

/**
 * Sends a text message automatically. Returns false (never throws) when the
 * API is not configured or the send fails — callers keep the manual button.
 * S1353: in the quiet hours (lib/quiet) it is kept and goes out when they end; `now` = it must go at once (a child waiting at
 * the door, a changed sign-in number, or a person of the team pressed «send»).
 * NOTE: business-initiated messages need an approved template on Meta's side;
 * wire the template name here when the account is set up.
 */
export async function sendWhatsAppText(phone: string, text: string, opts: import('@/lib/whatsapp/engine').OutOpts = {}): Promise<boolean> {
  if (!isAutoWhatsAppConfigured()) return false
  const to = whatsappNumber(phone)
  if (!to) return false
  try {
    // fix batch part د (22/12): every message goes through the outbox (stop list, month limit, quiet hours, queue, retries)
    const { enqueue } = await import('@/lib/whatsapp/engine')
    return await enqueue(phone, to, text, opts)
  } catch (err) {
    console.error('[WHATSAPP_SEND]', err)
    return false
  }
}
