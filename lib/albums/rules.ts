/** S2402 — the session album, pure rules (tests/albums.test.ts). Design: docs/design-session-album.md. */
import { z } from 'zod'

export const albumSettingsSchema = z.object({
  on: z.boolean(),
  /** photos in one session, hidden ones not counted */
  perSession: z.coerce.number().int().min(1).max(30),
  /** a photo from an instructor waits for a manager */
  check: z.boolean(),
})
export type AlbumSettings = z.infer<typeof albumSettingsSchema>
export const ALBUM_DEFAULTS: AlbumSettings = { on: true, perSession: 12, check: true }

export const ALBUM_FORMATS = 'jpg,jpeg,png,webp,heic'
export const MAX_MB = 15

export const photoSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  media: z.object({ publicId: z.string().min(3).max(300), resourceType: z.literal('image'), format: z.string().max(10).optional(), bytes: z.number().max(MAX_MB * 1024 * 1024).optional() }),
  caption: z.string().trim().max(200).nullish(),
  studentIds: z.array(z.string().max(40)).max(40).default([]),
  noFaces: z.boolean().default(false),
  /** the person who took it looked: every child who can be recognised is chosen */
  allTagged: z.literal(true),
}).refine((v) => (v.noFaces ? !v.studentIds.length : v.studentIds.length > 0), { message: 'Choose the children in the photo, or «no faces» · اختار الأطفال اللي في الصورة، أو «مفيش وشوش»', path: ['studentIds'] })

export const photoActSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('APPROVE') }),
  z.object({ action: z.literal('HIDE'), why: z.string().trim().min(3).max(200) }),
  z.object({ action: z.literal('MARKETING'), on: z.boolean() }),
])

export const consentSchema = z.object({ album: z.boolean(), marketing: z.boolean() })

export interface Consent { album: boolean; marketing: boolean }
export const NO_CONSENT: Consent = { album: false, marketing: false }
/** marketing without the album makes no sense: the album is the smaller yes */
export const cleanConsent = (c: Consent): Consent => ({ album: c.album, marketing: c.album && c.marketing })

/** A child may be tagged only when he was in the session and his family agreed. */
export function tagProblem(ids: string[], present: Set<string>, agreed: Set<string>): { why: 'NOT_THERE' | 'NO_CONSENT'; id: string } | null {
  for (const id of ids) {
    if (!present.has(id)) return { why: 'NOT_THERE', id }
    if (!agreed.has(id)) return { why: 'NO_CONSENT', id }
  }
  return null
}

export interface PhotoFacts { status: string; noFaces: boolean; studentIds: string[] }
/** Consent is read again at every look: one family taking its «yes» back hides the photo from everybody outside at once. */
export const outside = (p: PhotoFacts, agreed: Set<string>) => p.status === 'APPROVED' && (p.noFaces ? !p.studentIds.length : p.studentIds.length > 0 && p.studentIds.every((id) => agreed.has(id)))
/** A family sees only photos its own child is in. */
export const familySees = (p: PhotoFacts, agreed: Set<string>, childId: string) => outside(p, agreed) && p.studentIds.includes(childId)
export const partnerSees = outside
/** Our page / social media: every child in it agreed to that too. */
export const marketingOk = (p: PhotoFacts, agreed: Set<string>, marketing: Set<string>) => outside(p, agreed) && p.studentIds.every((id) => marketing.has(id))

/** S2494: families of a group who have not said yes or no yet. */
export const answersMissing = (ids: string[], answered: Set<string>) => { const all = new Set(ids); return { total: all.size, missing: [...all].filter((id) => !answered.has(id)).length } }
