/**
 * Fix batch part د (22/12) — pure rules of the WhatsApp Cloud API outbox (server: ./engine.ts, design docs/design-whatsapp-api-22-12.md).
 * Tests: tests/whatsapp-rules.test.ts.
 */
import { z } from 'zod'

export type WaKind = 'SERVICE' | 'MARKETING'
export type WaStatus = 'QUEUED' | 'HELD' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'MANUAL' | 'SKIPPED'

export const templateSchema = z.object({
  name: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/, 'small letters, digits and _ only'),
  lang: z.enum(['ar', 'en']).default('ar'),
  purpose: z.string().trim().max(200).default(''),
  body: z.string().trim().max(1024).default(''),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']).default('DRAFT'),
})
export const settingsSchema = z.object({
  /** messages a month, 0 = no limit */
  monthLimit: z.coerce.number().int().min(0).max(1_000_000).default(0),
  /** EGP per message — only for the counter on screen */
  costPerMessage: z.coerce.number().min(0).max(100).default(0),
  alertPct: z.coerce.number().int().min(10).max(100).default(80),
  /** queue speed for bulk / retries */
  perMinute: z.coerce.number().int().min(1).max(600).default(30),
  templates: z.array(templateSchema).max(60).default([]),
})
export type WaSettings = z.infer<typeof settingsSchema>
export const WA_DEFAULTS: WaSettings = settingsSchema.parse({})
export const cleanSettings = (v: unknown): WaSettings => { const p = settingsSchema.safeParse(v ?? {}); return p.success ? p.data : WA_DEFAULTS }

/** retries: 2 / 10 / 30 minutes, then FAILED */
export const RETRY_MINUTES = [2, 10, 30]
export function afterFailure(tries: number, now: Date): { status: WaStatus; nextAt: Date | null } {
  const wait = RETRY_MINUTES[tries - 1]
  return wait == null ? { status: 'FAILED', nextAt: null } : { status: 'QUEUED', nextAt: new Date(now.getTime() + wait * 60_000) }
}

/** what to do with a new message (before any sending) */
export function decide(i: { kind: WaKind; optedOut: boolean; usedThisMonth: number; monthLimit: number; quiet: boolean; now: boolean; bulk: boolean }): WaStatus | 'SEND' {
  if (i.kind === 'MARKETING' && i.optedOut) return 'SKIPPED'
  if (i.monthLimit > 0 && i.usedThisMonth >= i.monthLimit) return 'MANUAL'
  if (i.quiet && !i.now) return 'HELD'
  if (i.bulk) return 'QUEUED'
  return 'SEND'
}

/** the 80% alert fires once: when this message crosses the line */
export const crossesAlert = (usedBefore: number, monthLimit: number, alertPct: number) =>
  monthLimit > 0 && usedBefore < Math.ceil((monthLimit * alertPct) / 100) && usedBefore + 1 >= Math.ceil((monthLimit * alertPct) / 100)

const STOP = ['ايقاف', 'إيقاف', 'وقف', 'الغاء', 'إلغاء', 'stop', 'unsubscribe']
const START = ['تشغيل', 'start', 'ابدأ', 'ابدا']
/** a family's reply: STOP / START words (the whole message, trimmed, any case) */
export function replyCommand(text: string): 'STOP' | 'START' | null {
  const t = text.trim().toLowerCase().replace(/[.!؟?]+$/, '')
  if (STOP.includes(t)) return 'STOP'
  if (START.includes(t)) return 'START'
  return null
}

/** Meta's status word → ours (later ones never go back: read stays read) */
const ORDER: Record<string, number> = { SENT: 1, DELIVERED: 2, READ: 3 }
export function nextStatus(current: string, meta: string): WaStatus | null {
  const m = meta.toUpperCase()
  if (m === 'FAILED') return current === 'READ' || current === 'DELIVERED' ? null : 'FAILED'
  if (!(m in ORDER)) return null
  return (ORDER[current] ?? 0) < ORDER[m] ? (m as WaStatus) : null
}

/** the last 10 digits = the same phone, whatever the prefix (+20 / 0020 / 0) */
export const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-10)

/** S1740: these events are «marketing» — they stop when the family wrote «إيقاف»; everything else (money, absence, times) always goes */
export const MARKETING_EVENTS = new Set(['BIRTHDAY', 'NOVA_RANK', 'NOVA_CHALLENGE', 'NOVA_BADGE', 'NOVA_STORE', 'DAILY_REMIND', 'DAILY_MONTH', 'DAILY_TRIAL_END', 'ONE_TO_ONE_OFFER', 'GIFT_COURSE', 'EVENT_INVITE', 'REFERRAL_UPDATE', 'COMMUNITY_WIN'])
/** S1742: more families than this in one go → the queue sends them (perMinute), not all at once */
export const BULK_FROM = 5
