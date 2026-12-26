/**
 * S1402 / S1403 (owner 20/12) — pure rules of the events pass (N events bought at once) and the gift ticket (one seat of one
 * event bought for another family's child). Engine: ./passes.ts.
 */
import { z } from 'zod'

const t = (n: number) => z.string().trim().max(n)
export const passPackSchema = z.object({
  key: z.string().regex(/^[a-z0-9]{1,12}$/), ar: t(120).min(2), en: t(120).default(''),
  count: z.number().int().min(2).max(50), price: z.number().min(0).max(1_000_000), months: z.number().int().min(1).max(24),
  /** the child's ticket it covers at most (null = any event) */
  maxTicket: z.number().min(0).max(1_000_000).nullish(),
})
export type PassPack = z.infer<typeof passPackSchema>
export const passSettingsSchema = z.object({
  packs: z.array(passPackSchema).max(6).refine((l) => new Set(l.map((p) => p.key)).size === l.length, { message: 'A pass is written twice · كارنيه مكتوب مرتين' }),
  /** families may buy a gift ticket for another child */
  gifts: z.boolean().default(true),
})
export type PassSettings = z.infer<typeof passSettingsSchema>
/** The price starts at 0: a pass is not sold until the owner writes its price. */
export const DEFAULT_PASS_SETTINGS: PassSettings = { packs: [{ key: 'p5', ar: 'كارنيه 5 فعاليات', en: '5-event pass', count: 5, price: 0, months: 6, maxTicket: null }], gifts: true }
export const cleanPassSettings = (raw: unknown): PassSettings => { const p = passSettingsSchema.safeParse(raw); return p.success ? p.data : DEFAULT_PASS_SETTINGS }
export const sellable = (p: PassPack) => p.price > 0

export const r2 = (n: number) => Math.round(n * 100) / 100
/** What one use is worth (for the event's money). */
export const unitOf = (p: { price: number; count: number }) => (p.count > 0 ? r2(p.price / p.count) : 0)

export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const end = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10)
}

export interface PassFacts { kind: string; status: string; count: number; used: number; validUntil: string; eventId: string | null; maxTicket: number | null }
/** Why this pass cannot pay for this event today (null = it can). */
export function passProblem(p: PassFacts, e: { id: string }, today: string): { en: string; ar: string } | null {
  if (p.status === 'WAITING') return { en: 'The pass is not paid yet', ar: 'الكارنيه لسه ماتدفعش' }
  if (p.status !== 'ACTIVE') return { en: 'The pass is used up or ended', ar: 'الكارنيه خلص أو انتهى' }
  if (p.validUntil < today) return { en: 'The pass has ended', ar: 'الكارنيه انتهى' }
  if (p.used >= p.count) return { en: 'Nothing is left on the pass', ar: 'مفيش حاجة فاضلة في الكارنيه' }
  if (p.eventId && p.eventId !== e.id) return { en: 'The gift is for another event', ar: 'الهدية لفعالية تانية' }
  return null
}

/** The children it pays for in one booking: only children with a price inside its limit, as many as are left. */
export function applyPass<T extends { kind: string; amount: number }>(rows: T[], left: number, maxTicket: number | null): { rows: T[]; uses: number } {
  let uses = 0
  const out = rows.map((r) => {
    if (r.kind !== 'CHILD' || r.amount <= 0 || uses >= left || (maxTicket != null && r.amount > maxTicket)) return r
    uses++
    return { ...r, amount: 0 }
  })
  return { rows: out, uses }
}

/** The status after its uses changed. */
export const statusAfter = (p: { status: string; count: number; used: number }) => (p.status === 'ACTIVE' || p.status === 'USED' ? (p.used >= p.count ? 'USED' : 'ACTIVE') : p.status)

export const giftSchema = z.object({ eventId: z.string().min(1).max(40), forName: t(60).min(2), message: t(300).nullish() })
export const buySchema = z.object({ packKey: z.string().max(12), memberId: z.string().max(40).nullish(), studentId: z.string().max(40).nullish() })

/** A pass works while its invoice is fully paid and the money did not go back (nothing to pay = works). */
export const passPaid = (i: { status: string; paid: number; refunded: number }) => i.status === 'PAID' && (i.paid <= 0 || i.refunded < i.paid)
