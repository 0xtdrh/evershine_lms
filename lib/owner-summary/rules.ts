/**
 * Owner 5/12 — the owner's daily WhatsApp summary, pure part. Tests: tests/owner-summary.test.ts.
 * One short Arabic message from the owner board numbers (lib/owner-board) + today's sessions / items waiting.
 * WhatsApp is plain text: no colours, so the tone is a small mark (✅ good, ⚠️ watch, 🔴 bad).
 */
import { z } from 'zod'
import type { Tile } from '@/lib/owner-board/calc'

export const ownerSummarySchema = z.object({
  enabled: z.boolean().default(false),
  /** up to 3 mobiles (the owner + one or two partners / managers) */
  phones: z.array(z.string().trim().regex(/^\+?[0-9]{10,15}$/)).max(3).default([]),
})
export type OwnerSummarySettings = z.infer<typeof ownerSummarySchema>
export const DEFAULT_OWNER_SUMMARY: OwnerSummarySettings = ownerSummarySchema.parse({})

const MARK: Record<string, string> = { good: '✅', warn: '⚠️', bad: '🔴', neutral: '•' }
const n = (v: number) => Math.round(v).toLocaleString('en-US')

export function tileValue(t: Pick<Tile, 'value' | 'unit'>): string {
  if (t.value == null) return '—'
  if (t.unit === 'pct') return `${n(t.value)}%`
  if (t.unit === 'money') return `${n(t.value)} ج.م`
  return n(t.value)
}

/** The message (Arabic, Latin digits). Kept under ~1500 characters. */
export function summaryMessage(i: {
  today: string
  tiles: Pick<Tile, 'ar' | 'value' | 'unit' | 'tone' | 'change' | 'changeIsPoints'>[]
  attention: { ar: string; level: 'bad' | 'warn' }[]
  sessionsToday: number | string
  waiting: number | string
  link?: string | null
}): string {
  const lines = [`صباح الخير ☀️ — ملخص TechNova ${i.today}`, '', `📅 حصص النهارده: ${i.sessionsToday} · مستنياك: ${i.waiting}`, '']
  for (const t of i.tiles) {
    const ch = t.change == null || t.change === 0 ? '' : ` (${t.change > 0 ? '↑' : '↓'} ${Math.abs(t.change)}${t.changeIsPoints ? ' نقطة' : '%'})`
    lines.push(`${MARK[t.tone] ?? '•'} ${t.ar}: ${tileValue(t)}${ch}`)
  }
  if (i.attention.length) {
    lines.push('', 'محتاج انتباهك:')
    for (const a of i.attention.slice(0, 4)) lines.push(`${a.level === 'bad' ? '🔴' : '⚠️'} ${a.ar}`)
  }
  if (i.link) lines.push('', `التفاصيل: ${i.link}`)
  return lines.join('\n').slice(0, 1500)
}

/** wa.me link with the text ready (when automatic WhatsApp is not set up yet). */
export function waMeLink(phone: string, text: string): string {
  const digits = phone.replace(/[^0-9]/g, '').replace(/^0(1\d{9})$/, '20$1')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
