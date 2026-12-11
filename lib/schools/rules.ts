/**
 * 9-ج student schools (owner 28/11) — pure rules (tests/schools.test.ts).
 * A school is matched by a «key» made from its name, so «مدرسة النيل الخاصة», «مدرسه النيل الخاصه» and «  Nile school » don't
 * become three schools. Types: government, private, language, international, Azhar, other.
 */

import { z } from 'zod'

export const SCHOOL_TYPES = ['GOVERNMENT', 'PRIVATE', 'LANGUAGE', 'INTERNATIONAL', 'AZHAR', 'OTHER'] as const
export type SchoolType = (typeof SCHOOL_TYPES)[number]
export const TYPE_LABEL: Record<SchoolType, { en: string; ar: string }> = {
  GOVERNMENT: { en: 'Government', ar: 'حكومي' },
  PRIVATE: { en: 'Private (Arabic)', ar: 'خاص عربي' },
  LANGUAGE: { en: 'Languages', ar: 'لغات' },
  INTERNATIONAL: { en: 'International', ar: 'دولي' },
  AZHAR: { en: 'Azhar', ar: 'أزهري' },
  OTHER: { en: 'Other', ar: 'تاني' },
}

/** The matching key: lower case, Arabic letter forms unified (أ إ آ → ا, ة → ه, ى → ي), no diacritics, words like «مدرسة / school» ignored. */
export function schoolKey(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '') // tashkeel + tatweel
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\b(school|schools|the)\b/g, ' ')
    .replace(/(^|\s)(مدرسه|مدارس)(?=\s|$)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/** A tidy display name: trimmed, single spaces. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, 160)

export const schoolSchema = z.object({
  name: z.string().trim().min(2, 'Write the school name · اكتب اسم المدرسة').max(160),
  city: z.string().trim().max(80).optional().nullable(),
  area: z.string().trim().max(120).optional().nullable(),
  type: z.enum(SCHOOL_TYPES).default('OTHER'),
})

/**
 * owner 29/11 — how families give the school:
 * LIST = pick from the list; a school not there is written with its city and staff review it before it joins the list.
 * TEXT = the family just types the school name (no list); staff link the names later.
 */
export type FamilyMode = 'LIST' | 'TEXT'
export interface SchoolSettings { familyMode: FamilyMode }
export const SCHOOL_DEFAULTS: SchoolSettings = { familyMode: 'LIST' }
export const schoolSettingsSchema = z.object({ familyMode: z.enum(['LIST', 'TEXT']) })

/** A tidy city name (one spelling for one city). */
export const cleanCity = (c: string | null | undefined) => (c ? c.trim().replace(/\s+/g, ' ').slice(0, 80) || null : null)

/** Share of each school among the students, biggest first; the rest is «other». */
export function schoolShares(rows: { schoolId: string | null; count: number }[], top = 10) {
  const total = rows.reduce((n, r) => n + r.count, 0)
  const sorted = [...rows].filter((r) => r.schoolId).sort((a, b) => b.count - a.count)
  const head = sorted.slice(0, top)
  const rest = sorted.slice(top).reduce((n, r) => n + r.count, 0)
  const none = rows.filter((r) => !r.schoolId).reduce((n, r) => n + r.count, 0)
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0)
  // schoolCount = EVERY school with a student (head holds only the top ones)
  return { total, schoolCount: sorted.length, head: head.map((r) => ({ ...r, pct: pct(r.count) })), rest, restPct: pct(rest), none, nonePct: pct(none) }
}
