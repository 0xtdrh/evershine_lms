/** S2402 — the session album, pure rules (tests/albums.test.ts). Design: docs/design-session-album.md. */
import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

export const albumSettingsSchema = z.object({
  on: z.boolean(),
  /** photos in one session, hidden ones not counted */
  perSession: z.coerce.number().int().min(1).max(30),
  /** a photo from an instructor waits for a manager */
  check: z.boolean(),
})
export type AlbumSettings = z.infer<typeof albumSettingsSchema>
export const ALBUM_DEFAULTS: AlbumSettings = { on: true, perSession: 12, check: true }

export const ALBUM_FORMATS = 'jpg,jpeg,png,webp,heic,mp4,mov,webm'
export const MAX_MB = 15
/** S2496: a short video (the same limits as the child's own projects) */
export const VIDEO_MB = 50
export const VIDEO_SECONDS = 60

export const photoSchema = z.object({
  date: realDay(),
  media: z.object({ publicId: z.string().min(3).max(300), resourceType: z.enum(['image', 'video']), format: z.string().max(10).optional(), bytes: z.number().max(VIDEO_MB * 1024 * 1024).optional(), duration: z.number().optional() })
    .refine((m) => (m.resourceType === 'video' ? typeof m.duration === 'number' && m.duration <= VIDEO_SECONDS + 1 : (m.bytes ?? 0) <= MAX_MB * 1024 * 1024), { message: `A photo of ${MAX_MB} MB or a video of ${VIDEO_SECONDS} seconds at most · صورة ${MAX_MB} ميجا أو فيديو ${VIDEO_SECONDS} ثانية بالكتير` }),
  caption: z.string().trim().max(200).nullish(),
  studentIds: z.array(z.string().max(40)).max(40).default([]),
  noFaces: z.boolean().default(false),
  /** the person who took it looked: every child who can be recognised is chosen */
  allTagged: z.literal(true),
}).refine((v) => (v.noFaces ? !v.studentIds.length : v.studentIds.length > 0), { message: 'Choose the children in the photo, or «no faces» · اختار الأطفال اللي في الصورة، أو «مفيش وشوش»', path: ['studentIds'] })

export const photoActSchema = z.discriminatedUnion('action', [
  /** `seen` = what the photo was on the screen of the one who pressed: somebody may have hidden it since */
  z.object({ action: z.literal('APPROVE'), seen: z.enum(['PENDING', 'HIDDEN']).optional() }),
  z.object({ action: z.literal('HIDE'), why: z.string().trim().min(3).max(200) }),
  z.object({ action: z.literal('MARKETING'), on: z.boolean() }),
])

/** `familyAgreed` = a parent had said no: the one who writes confirms that the family changed its mind */
export const consentSchema = z.object({ album: z.boolean(), marketing: z.boolean(), familyAgreed: z.boolean().optional() })

export interface Consent { album: boolean; marketing: boolean }
export const NO_CONSENT: Consent = { album: false, marketing: false }
/** marketing without the album makes no sense: the album is the smaller yes */
export const cleanConsent = (c: Consent): Consent => ({ album: c.album, marketing: c.album && c.marketing })

/**
 * S2497 + S2666: each parent has his own answer; what the branch wrote for the family (PAPER) replaces every answer before it. The child is
 * photographed only when somebody said yes and nobody said no. Accepting the usage policy is an answer too (`policy`), unless the parent has one of his own.
 */
export interface Answer extends Consent { who: string; at?: Date; policy?: boolean }
export const PAPER = 'PAPER'
/** `family` = the people linked to the child now: the answer of somebody no longer linked does not count. */
export function combine(rows: Answer[], family: Set<string>): Consent & { answered: boolean; familyNo: Consent } {
  const own = new Set(rows.filter((r) => !r.policy).map((r) => r.who)), paper = rows.find((r) => r.who === PAPER)
  const parents = rows.filter((r) => r.who !== PAPER && family.has(r.who) && !(r.policy && own.has(r.who)))
  const live = paper ? [paper, ...parents.filter((r) => !(paper.at && r.at && r.at <= paper.at))] : parents
  const album = live.length > 0 && live.every((r) => r.album)
  return { album, marketing: album && live.every((r) => r.marketing), answered: live.length > 0, familyNo: { album: parents.some((r) => !r.policy && !r.album), marketing: parents.some((r) => !r.policy && !r.marketing) } }
}
/** What accepting version `v` of a policy says about photos. null = its text said nothing. */
export const policyConsent = (v: number, a: { photosFrom: number | null; publishFrom: number | null }): Consent | null =>
  a.photosFrom == null || v < a.photosFrom ? null : { album: true, marketing: a.publishFrom != null && v >= a.publishFrom }

/** A child may be tagged only when he was in the session and his family agreed. */
export function tagProblem(ids: string[], present: Set<string>, agreed: Set<string>): { why: 'NOT_THERE' | 'NO_CONSENT'; id: string } | null {
  for (const id of ids) {
    if (!present.has(id)) return { why: 'NOT_THERE', id }
    if (!agreed.has(id)) return { why: 'NO_CONSENT', id }
  }
  return null
}

export interface PhotoFacts { status: string; noFaces: boolean; studentIds: string[] }
/** The file must be exactly one name inside the folder we signed for this session («…/../other-group/x» would be somebody else's photo). */
export const fileInFolder = (publicId: string, folder: string) => publicId.startsWith(`${folder}/`) && /^[\w-]+$/.test(publicId.slice(folder.length + 1))

/** Consent is read again at every look: one family taking its «yes» back hides the photo from everybody outside at once. */
export const outside = (p: PhotoFacts, agreed: Set<string>) => p.status === 'APPROVED' && (p.noFaces ? !p.studentIds.length : p.studentIds.length > 0 && p.studentIds.every((id) => agreed.has(id)))
/** A family sees only photos its own child is in. */
export const familySees = (p: PhotoFacts, agreed: Set<string>, childId: string) => outside(p, agreed) && p.studentIds.includes(childId)
export const partnerSees = outside
/** Our page / social media: every child in it agreed to that too. */
export const marketingOk = (p: PhotoFacts, agreed: Set<string>, marketing: Set<string>) => outside(p, agreed) && p.studentIds.every((id) => marketing.has(id))

/** S2494: families of a group who have not said yes or no yet. */
export const answersMissing = (ids: string[], answered: Set<string>) => { const all = new Set(ids); return { total: all.size, missing: [...all].filter((id) => !answered.has(id)).length } }
