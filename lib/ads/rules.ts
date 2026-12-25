/** S2775 (owner 25/12): one link per ad — PURE rules. Who registers through it is a customer of that ad. */
import { z } from 'zod'

/** The cookie holds the ad's code only (no person in it) and dies with the browser. «puzzle» = a shared puzzle card (S2776). */
export const AD_COOKIE = 'tn_ad'
export const PUZZLE = 'puzzle'
export const CHANNELS = ['FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'WHATSAPP', 'GOOGLE', 'PAPER', 'OTHER'] as const
export const CHANNEL_TEXT: Record<(typeof CHANNELS)[number], [string, string]> = {
  FACEBOOK: ['Facebook', 'فيسبوك'], INSTAGRAM: ['Instagram', 'إنستجرام'], TIKTOK: ['TikTok', 'تيك توك'], WHATSAPP: ['WhatsApp', 'واتساب'], GOOGLE: ['Google', 'جوجل'], PAPER: ['Paper / banner', 'ورقة أو لافتة'], OTHER: ['Other', 'غير كده'],
}
export const TARGETS = ['REGISTER', 'COURSE', 'FORM', 'GYM', 'WHATSAPP'] as const
export type Target = (typeof TARGETS)[number]
export const TARGET_TEXT: Record<Target, [string, string]> = {
  REGISTER: ['Registration page', 'صفحة التسجيل'], COURSE: ['One course page', 'صفحة كورس معيّن'], FORM: ['A form', 'فورم'], GYM: ["Today's puzzle", 'لغز النهارده'], WHATSAPP: ['Opens WhatsApp', 'بيفتح واتساب'],
}
const slug = z.string().trim().max(120).regex(/^[\p{L}\p{N}_-]*$/u, 'Only the name in the link, not the whole link · الاسم اللي في آخر الرابط بس')
export const adSchema = z.object({
  name: z.string().trim().min(2).max(120),
  channel: z.enum(CHANNELS).default('FACEBOOK'),
  target: z.enum(TARGETS).default('REGISTER'),
  targetRef: slug.nullish(),
  message: z.string().trim().max(400).nullish(),
  cost: z.number().min(0).max(10_000_000).nullish(),
  active: z.boolean().default(true),
}).refine((v) => !['COURSE', 'FORM'].includes(v.target) || !!v.targetRef, { message: 'Choose the course / the form · اختار الكورس أو الفورم', path: ['targetRef'] })
export type AdInput = z.infer<typeof adSchema>

export const validCode = (c: string | null | undefined): c is string => !!c && /^[a-z0-9]{4,24}$/.test(c)
/** Inside our own site only: the ad can never send a visitor to another website (WhatsApp is made from the company number). */
export function adPath(target: string, ref: string | null | undefined): string {
  const r = encodeURIComponent(ref ?? '')
  if (target === 'COURSE' && ref) return `/register?course=${r}`
  if (target === 'FORM' && ref) return `/f/${r}`
  if (target === 'GYM') return '/gym'
  return '/register'
}
/** WhatsApp ads: the ad's code goes inside the message, so the team knows which ad it was. */
export function whatsappText(message: string | null | undefined, name: string, code: string): string {
  return `${message?.trim() || 'أهلاً، عايز أعرف تفاصيل الكورسات'}\n(إعلان: ${name} · ${code})`
}
export const sourceOfAd = (code: string) => (code === PUZZLE ? 'PUZZLE' : `AD:${code}`)
export const codeOfSource = (s: string | null | undefined) => (s?.startsWith('AD:') && validCode(s.slice(3)) ? s.slice(3) : null)

export interface AdNumbers { clicks: number; customers: number; joined: number; paying: number; cost: number | null; costPerPaying: number | null; customerPct: number | null }
export function adNumbers(v: { clicks: number; customers: number; joined: number; paying: number; cost: number | null }): AdNumbers {
  return { ...v, costPerPaying: v.cost && v.paying ? Math.round(v.cost / v.paying) : null, customerPct: v.clicks ? Math.min(100, Math.round((v.customers / v.clicks) * 100)) : null }
}
/** bots and link previews are not people (Facebook opens every link before showing it) */
export const isPerson = (ua: string | null) => !!ua && !/bot|crawl|spider|facebookexternalhit|facebot|whatsapp\/|preview|headless|curl|wget|python|axios/i.test(ua)
