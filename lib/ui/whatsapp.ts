import { whatsappNumber } from '@/lib/students/portal-password'

/** 20/12 (S1381): the ONE way a button opens WhatsApp — nine screens each built the number their own way (a foreign or 0020… number went wrong). */
export function waHref(phone: string | null | undefined, text?: string): string {
  const n = whatsappNumber(phone) ?? (phone ?? '').replace(/\D/g, '')
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
