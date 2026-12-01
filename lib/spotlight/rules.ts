/**
 * Item 6 batch 6-3 (owner 1/12 «المهم دلوقتي»): pure rules — the input, who it is for, and whether it still shows.
 * Tests: tests/spotlight-rules.test.ts.
 */
import { z } from 'zod'

export const PLACEMENTS = ['SITE_BAR', 'DASH_BAR', 'CARD', 'POPUP'] as const
export type Placement = (typeof PLACEMENTS)[number]
export const ROLES = ['PUBLIC', 'PARENT', 'STUDENT', 'TEACHER', 'STAFF'] as const
export type Who = (typeof ROLES)[number]
export const HIDE_MODES = ['CLICK', 'MANDATORY', 'NEVER', 'AT_TIME', 'AFTER_VIEWS'] as const
export type HideMode = (typeof HIDE_MODES)[number]
export const TONES = ['INDIGO', 'AMBER', 'ROSE', 'EMERALD', 'SLATE'] as const

const ids = z.array(z.string().max(40)).max(200).optional()
export const audienceSchema = z.object({
  roles: z.array(z.enum(ROLES)).min(1).max(5),
  campusIds: ids, trackIds: ids, levelIds: ids, groupIds: ids,
  minAge: z.number().int().min(2).max(99).nullable().optional(),
  maxAge: z.number().int().min(2).max(99).nullable().optional(),
})
export type Audience = z.infer<typeof audienceSchema>

const t = (n: number) => z.string().trim().max(n)
export const spotlightInputSchema = z.object({
  titleEn: t(160).default(''), titleAr: t(160).default(''),
  textEn: t(2000).default(''), textAr: t(2000).default(''),
  emoji: t(16).nullable().optional(),
  imageUrl: t(500).nullable().optional(),
  buttonEn: t(60).nullable().optional(), buttonAr: t(60).nullable().optional(),
  buttonHref: t(300).nullable().optional(),
  formId: z.string().max(40).nullable().optional(),
  countdownTo: z.string().datetime().nullable().optional(),
  tone: z.enum(TONES).default('INDIGO'),
  placements: z.array(z.enum(PLACEMENTS)).min(1).max(4),
  audience: audienceSchema,
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  priority: z.number().int().min(0).max(100).default(0),
  hideMode: z.enum(HIDE_MODES).default('CLICK'),
  maxViews: z.number().int().min(1).max(100).nullable().optional(),
  isActive: z.boolean().default(true),
})
export type SpotlightInput = z.infer<typeof spotlightInputSchema>

/** Problems the editor shows before saving. */
export function checkSpotlight(v: { titleAr?: string; titleEn?: string; textAr?: string; textEn?: string; buttonHref?: string | null; formId?: string | null; hideMode: HideMode; maxViews?: number | null; endsAt?: string | null; audience: Audience; placements: Placement[] }): string[] {
  const out: string[] = []
  if (!(v.titleAr || v.titleEn || v.textAr || v.textEn)) out.push('Write the message · اكتب الرسالة')
  if (v.buttonHref && !/^\/(?!\/)/.test(v.buttonHref) && !/^https:\/\//.test(v.buttonHref)) out.push('The button link must start with / or https:// · لينك الزرار لازم يبدأ بـ / أو https://')
  if (v.hideMode === 'MANDATORY' && !v.formId) out.push('«Mandatory» needs a form to answer · «إجباري» محتاج فورم يتملى')
  if (v.hideMode === 'MANDATORY' && v.audience.roles.some((r) => r === 'PUBLIC' || r === 'STAFF' || r === 'TEACHER')) out.push('«Mandatory» is only for parents and students · «إجباري» للأهالي والطلاب بس')
  if (v.hideMode === 'AFTER_VIEWS' && !v.maxViews) out.push('Write after how many views · اكتب بعد كام مرة')
  if (v.hideMode === 'AT_TIME' && !v.endsAt) out.push('Choose when it disappears · اختار إمتى يختفي')
  if (v.placements.includes('SITE_BAR') && !v.audience.roles.includes('PUBLIC')) out.push('The website strip is for visitors: add «anyone» · شريط الموقع للزوار: ضيف «أي حد»')
  return out
}

/** What we know about the person looking (their children's / their own places, tracks, levels, groups and ages). */
export type ViewerFacts = { role: Who; campusIds: string[]; trackIds: string[]; levelIds: string[]; groupIds: string[]; ages: number[] }

const anyIn = (want: string[] | undefined, have: string[]) => !want?.length || want.some((x) => have.includes(x))

/** Is this person in the audience? (Each filter that is set must match; none set = everyone of that role.) */
export function inAudience(a: Audience, f: ViewerFacts): boolean {
  if (!a.roles.includes(f.role)) return false
  if (f.role === 'PUBLIC') return true
  if (!anyIn(a.campusIds, f.campusIds) || !anyIn(a.trackIds, f.trackIds) || !anyIn(a.levelIds, f.levelIds) || !anyIn(a.groupIds, f.groupIds)) return false
  if (a.minAge != null || a.maxAge != null) {
    if (!f.ages.length) return false
    if (!f.ages.some((x) => (a.minAge == null || x >= a.minAge) && (a.maxAge == null || x <= a.maxAge))) return false
  }
  return true
}

export type SeenState = { views: number; closedAt: Date | null; clickedAt: Date | null } | null

/** Does it still show for this person now? */
export function stillShows(s: { hideMode: HideMode; startsAt: Date | null; endsAt: Date | null; maxViews: number | null; isActive: boolean; formId: string | null }, seen: SeenState, done: boolean, now: Date): boolean {
  if (!s.isActive) return false
  if (s.startsAt && now < s.startsAt) return false
  if (s.endsAt && now > s.endsAt) return false
  if (s.formId && done) return false // its form is answered: nothing more to ask
  switch (s.hideMode) {
    case 'CLICK': return !seen?.closedAt
    case 'MANDATORY': return true
    case 'NEVER': return true
    case 'AT_TIME': return true // endsAt above
    case 'AFTER_VIEWS': return (seen?.views ?? 0) < (s.maxViews ?? 1)
  }
}

/** Whole years on a day. */
export function ageOn(dob: Date, today: Date): number {
  let a = today.getUTCFullYear() - dob.getUTCFullYear()
  if (today.getUTCMonth() < dob.getUTCMonth() || (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate())) a--
  return a
}
