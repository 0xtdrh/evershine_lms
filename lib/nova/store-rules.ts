/**
 * G3 pure rules (docs/design-G3.md): the rewards store (Nova coins, never money — S1590 discounts stay off), avatars + the child's
 * goal (S1672), seasons with a personal season pass (S1586 — tiers from the child's own season points, no ranking), numbers.
 */
import { z } from 'zod'

export const ITEM_KINDS = ['REWARD', 'AVATAR', 'EXTRA'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
export const itemSchema = z.object({
  kind: z.enum(ITEM_KINDS),
  titleAr: z.string().trim().min(2).max(80),
  titleEn: z.string().trim().max(80).default(''),
  emoji: z.string().trim().min(1).max(8).default('🎁'),
  price: z.number().int().min(0).max(100000),
  /** null = no limit */
  stock: z.number().int().min(0).max(100000).nullable().default(null),
  /** null = every place */
  campusId: z.string().max(191).nullable().default(null),
  active: z.boolean().default(true),
})
export type ItemInput = z.infer<typeof itemSchema>

/** ready items the manager adds in one tap (cheap things, avatars, an extra session — no money off) */
export const READY_ITEMS: ItemInput[] = [
  { kind: 'REWARD', titleAr: 'ملصق TechNova', titleEn: 'TechNova sticker', emoji: '🏷️', price: 50, stock: null, campusId: null, active: true },
  { kind: 'REWARD', titleAr: 'قلم نوفا', titleEn: 'Nova pen', emoji: '✏️', price: 120, stock: null, campusId: null, active: true },
  { kind: 'REWARD', titleAr: 'ميدالية روبوت', titleEn: 'Robot keychain', emoji: '🔑', price: 300, stock: null, campusId: null, active: true },
  { kind: 'EXTRA', titleAr: 'حصة مشروع زيادة', titleEn: 'An extra project session', emoji: '🛠️', price: 800, stock: null, campusId: null, active: true },
  { kind: 'AVATAR', titleAr: 'روبوت', titleEn: 'Robot', emoji: '🤖', price: 0, stock: null, campusId: null, active: true },
  { kind: 'AVATAR', titleAr: 'صاروخ', titleEn: 'Rocket', emoji: '🚀', price: 0, stock: null, campusId: null, active: true },
  { kind: 'AVATAR', titleAr: 'رائد فضاء', titleEn: 'Astronaut', emoji: '🧑‍🚀', price: 150, stock: null, campusId: null, active: true },
  { kind: 'AVATAR', titleAr: 'تنين', titleEn: 'Dragon', emoji: '🐉', price: 250, stock: null, campusId: null, active: true },
]

/** coins the child can spend: earned (not voided) minus what was spent and not cancelled */
export const balanceOf = (earned: number, spent: number) => Math.max(0, earned - spent)

export type Why = 'OK' | 'OFF' | 'NOT_HERE' | 'NO_STOCK' | 'NOT_ENOUGH' | 'OWNED'
/** can this child take this item now? */
export function canTake(item: { active: boolean; price: number; stock: number | null; campusId: string | null; kind: string }, child: { balance: number; campusIds: string[]; ownsAvatar: boolean }): Why {
  if (!item.active) return 'OFF'
  if (item.campusId && !child.campusIds.includes(item.campusId)) return 'NOT_HERE'
  if (item.kind === 'AVATAR' && child.ownsAvatar) return 'OWNED'
  if (item.stock !== null && item.stock <= 0) return 'NO_STOCK'
  if (child.balance < item.price) return 'NOT_ENOUGH'
  return 'OK'
}

export const seasonSchema = z.object({
  nameAr: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().max(80).default(''),
  theme: z.string().trim().min(1).max(8).default('🌌'),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** season points for one tier of the pass */
  tierXp: z.number().int().min(50).max(5000).default(300),
  tiers: z.number().int().min(1).max(30).default(10),
  /** coins given at each tier reached (once) */
  tierCoins: z.number().int().min(0).max(1000).default(20),
  prizeAr: z.string().trim().max(300).default(''),
  prizeEn: z.string().trim().max(300).default(''),
}).refine((s) => s.fromDate <= s.toDate, { message: 'The season ends before it starts · الموسم بيخلص قبل ما يبدأ', path: ['toDate'] })
export type SeasonInput = z.infer<typeof seasonSchema>

/** the child's place in the season pass (own points only) */
export function passOf(seasonXp: number, tierXp: number, tiers: number) {
  const tier = Math.min(tiers, Math.floor(Math.max(0, seasonXp) / tierXp))
  const into = tier >= tiers ? tierXp : Math.max(0, seasonXp) - tier * tierXp
  return { tier, tiers, into, need: tier >= tiers ? 0 : tierXp - into, done: tier >= tiers }
}

/** two seasons never overlap */
export const overlaps = (a: { fromDate: string; toDate: string }, b: { fromDate: string; toDate: string }) => a.fromDate <= b.toDate && b.fromDate <= a.toDate
