'use client'

/**
 * S1716 (fix batch part د, 22/12): ONE WhatsApp button for staff screens. Give it the same wa.me link the screen used
 * before. While the WhatsApp API is off (no keys) it IS that link. Once the keys are set it sends through the API
 * (/api/whatsapp/send) and says «اتبعتت»; if the API fails, the wa.me link opens as a fallback.
 */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

/** wa.me/<digits>?text=… → { phone, text } */
export function readWaLink(href: string): { phone: string; text: string } | null {
  try {
    const u = new URL(href)
    if (!/(^|\.)wa\.me$|api\.whatsapp\.com$/.test(u.hostname)) return null
    const phone = (u.pathname.replace(/\//g, '') || u.searchParams.get('phone') || '').replace(/\D/g, '')
    const text = u.searchParams.get('text') ?? ''
    return phone && text ? { phone, text } : null
  } catch { return null }
}

export function WaSend({ href, studentId, className, children, onSent, testId }: {
  href: string; studentId?: string; className?: string; children: React.ReactNode; onSent?: () => void; testId?: string
}) {
  const { data } = useQuery({ queryKey: ['wa-auto'], queryFn: () => fetchApi<{ auto: boolean }>('/api/whatsapp/send'), staleTime: 300_000, retry: false })
  const [busy, setBusy] = useState(false)
  const parsed = readWaLink(href)
  if (!data?.auto || !parsed) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={className} data-testid={testId} onClick={() => onSent?.()}>{children}</a>
  }
  const send = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await fetchApi<{ sent: boolean }>('/api/whatsapp/send', { method: 'POST', body: JSON.stringify({ ...parsed, studentId }) })
      if (r.sent) { notify.success(L('Sent on WhatsApp', 'اتبعتت على الواتساب')); onSent?.() }
      else { notify.info(L('Could not send automatically — WhatsApp opens', 'ماتبعتتش أوتوماتيك — هيفتح الواتساب')); window.open(href, '_blank', 'noopener') }
    } catch { window.open(href, '_blank', 'noopener') }
    finally { setBusy(false) }
  }
  return <button type="button" onClick={send} disabled={busy} aria-busy={busy} className={className} data-testid={testId} data-wa-api="1">{children}</button>
}
