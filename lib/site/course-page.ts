/**
 * The course page the families and visitors read (owner 13/12): draft / publish, many photos and videos, and the controls —
 * where it shows, from which day, the badge, the button, the order of its sections. Pure, tested in tests/course-page.test.ts.
 */

import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { SECTION_KEYS, sectionsSchema, type SectionKey } from './courses'

export const BADGES = ['NONE', 'POPULAR', 'NEW', 'SUMMER', 'LAST_SEATS'] as const
export type Badge = (typeof BADGES)[number]
export const BADGE_TEXT: Record<Exclude<Badge, 'NONE'>, { en: string; ar: string }> = {
  POPULAR: { en: 'Most requested', ar: 'الأكتر طلبًا' },
  NEW: { en: 'New', ar: 'جديد' },
  SUMMER: { en: 'Summer course', ar: 'كورس الصيف' },
  LAST_SEATS: { en: 'Last seats', ar: 'آخر الأماكن' },
}
export const BUTTONS = ['BOOK', 'INTEREST', 'CLOSED'] as const
export type CourseButton = (typeof BUTTONS)[number]

export const controlSchema = z.object({
  /** the website (the families' account follows `show`) */
  website: z.boolean().default(true),
  /** YYYY-MM-DD (Cairo): hidden before this day */
  showFrom: realDay().nullable().default(null),
  badge: z.enum(BADGES).default('NONE'),
  button: z.enum(BUTTONS).default('BOOK'),
  /** the price inside the family account (never on the website) */
  familyPrice: z.boolean().default(true),
  /** a child of another age: LOCKED = sees it with «not for this age», HIDDEN = does not see it */
  otherAge: z.enum(['DEFAULT', 'LOCKED', 'HIDDEN']).default('DEFAULT'),
  order: z.array(z.enum(SECTION_KEYS)).max(SECTION_KEYS.length).default([]),
  /** S1033 (owner 16/12): «Recorded: soon» on the family card only when this course is really getting a recorded version */
  recordedSoon: z.boolean().default(false),
})
export type CourseControl = z.infer<typeof controlSchema>
export const DEFAULT_CONTROL: CourseControl = controlSchema.parse({})
/** Stored JSON → a full control (anything unreadable = the defaults). */
export const readControl = (v: unknown): CourseControl => controlSchema.safeParse(v ?? {}).data ?? DEFAULT_CONTROL

const text = (max: number) => z.string().trim().max(max).nullable().default(null)
/** What is written on the page = what a draft holds, what is published and what an older version keeps. */
export const pageSchema = z.object({
  titleAr: text(160), titleEn: text(160), summaryAr: text(4000), summaryEn: text(4000),
  sections: sectionsSchema.default({}), control: controlSchema.default(DEFAULT_CONTROL),
})
export type CoursePage = z.infer<typeof pageSchema>

/** Is a published page open on this day, for the families / for the website? */
export function pageOpen(l: { show: boolean; control: unknown }, where: 'FAMILY' | 'WEBSITE', today: string): boolean {
  if (!l.show) return false
  const c = readControl(l.control)
  if (c.showFrom && today < c.showFrom) return false
  return where === 'FAMILY' || c.website
}

/** The sections in the owner's order; the ones never moved keep the usual order after them. */
export function orderSections(order: readonly SectionKey[], keys: readonly SectionKey[] = SECTION_KEYS): SectionKey[] {
  const first = [...new Set(order)].filter((k) => keys.includes(k))
  return [...first, ...keys.filter((k) => !first.includes(k))]
}
/** Moves one section up / down. */
export function moveSection(order: SectionKey[], key: SectionKey, by: -1 | 1): SectionKey[] {
  const i = order.indexOf(key)
  const j = i + by
  if (i < 0 || j < 0 || j >= order.length) return order
  const out = [...order]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// ── photos and videos ──

export interface MediaRow { id: string; kind: string; url: string; titleAr: string | null; titleEn: string | null; forFamilies: boolean; forWebsite: boolean; childFace: boolean; consentAt: Date | string | null; isCover: boolean; sortOrder: number }
export interface PublicMedia { kind: 'IMAGE' | 'VIDEO'; url: string; title: { en: string; ar: string } }

/** A child's face needs the parents' consent: without it nobody outside the team sees the picture. */
export const mediaBlocked = (m: Pick<MediaRow, 'childFace' | 'consentAt'>) => m.childFace && !m.consentAt

/** What one audience gets, cover first. */
export function visibleMedia(rows: MediaRow[], where: 'FAMILY' | 'WEBSITE'): PublicMedia[] {
  return rows.filter((m) => !mediaBlocked(m) && (where === 'FAMILY' ? m.forFamilies : m.forWebsite))
    .sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.sortOrder - b.sortOrder)
    .map((m) => ({ kind: m.kind === 'VIDEO' ? 'VIDEO' as const : 'IMAGE' as const, url: m.url, title: { en: m.titleEn || m.titleAr || '', ar: m.titleAr || m.titleEn || '' } }))
}
/** The picture of the card: the cover when it is a photo, else the first photo. */
export const coverOf = (media: PublicMedia[], fallback: string | null) => media.find((m) => m.kind === 'IMAGE')?.url ?? fallback

const url = z.string().trim().max(500).regex(/^https:\/\//i, 'Links start with https:// · اللينك لازم يبدأ بـ https://')
export const mediaSchema = z.object({
  kind: z.enum(['IMAGE', 'VIDEO']), url, titleAr: text(160), titleEn: text(160),
  forFamilies: z.boolean().default(true), forWebsite: z.boolean().default(true), childFace: z.boolean().default(false), consent: z.boolean().default(false),
})
export const mediaPatchSchema = z.object({
  titleAr: z.string().trim().max(160).nullable(), titleEn: z.string().trim().max(160).nullable(),
  forFamilies: z.boolean(), forWebsite: z.boolean(), childFace: z.boolean(), consent: z.boolean(), isCover: z.literal(true),
}).partial()
export const MAX_MEDIA = 40

/** What changed between two pages, by part — shown next to an older version. */
export function changedParts(a: CoursePage, b: CoursePage): ('text' | 'control' | SectionKey)[] {
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null)
  const out: ('text' | 'control' | SectionKey)[] = []
  if (!same([a.titleAr, a.titleEn, a.summaryAr, a.summaryEn], [b.titleAr, b.titleEn, b.summaryAr, b.summaryEn])) out.push('text')
  for (const k of SECTION_KEYS) if (!same(a.sections[k], b.sections[k])) out.push(k)
  if (!same(a.control, b.control)) out.push('control')
  return out
}
