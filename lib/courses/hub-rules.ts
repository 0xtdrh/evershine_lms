/**
 * The one place for courses (owner 13/12: «تعديل الكورسات والمحتوى يكون منظم ومن مكان واحد») — pure rules, tested.
 * One ITEM of the page = a track with everything inside it (a TechNova programme), or a course that has no track.
 * `missingOf` = what is still missing before the course is complete, each with the tab where it is done.
 */

export const HUB_TABS = ['overview', 'levels', 'curriculum', 'ways', 'display', 'groups'] as const
export type HubTab = (typeof HUB_TABS)[number]
export const isHubTab = (v: unknown): v is HubTab => typeof v === 'string' && (HUB_TABS as readonly string[]).includes(v)

export interface HubLevel {
  id: string; subjectId: string; course: string; name: string; order: number; isActive: boolean
  months: number; sessions: number; pricingType: 'MONTHLY' | 'FULL_LEVEL'; price: number | null
  /** active groups the viewer may see */
  groups: number
  curriculum: { published: number | null; lessons: number; draft: boolean; review: boolean }
}
export interface HubListing { show: boolean; hasImage: boolean; hasVideo: boolean; hasSummary: boolean; outcomes: number; slug: string }
export interface HubItemCore { kind: 'TRACK' | 'COURSE'; minAge: number | null; maxAge: number | null; levels: HubLevel[]; listing: HubListing | null }

export type MissingKey = 'noLevels' | 'noPrice' | 'noAges' | 'firstCurriculum' | 'moreCurriculum' | 'noSummary' | 'noOutcomes' | 'noImage' | 'notShown'
export interface Missing { key: MissingKey; tab: HubTab; count?: number }

/** What the viewer may see decides what is listed: no «write the text» for a person who cannot open the website part. */
export interface HubRights { levels: boolean; curriculum: boolean; display: boolean }

export function missingOf(i: HubItemCore, r: HubRights): Missing[] {
  const out: Missing[] = []
  const live = i.levels.filter((l) => l.isActive)
  if (r.levels) {
    if (!live.length) out.push({ key: 'noLevels', tab: 'levels' })
    const free = live.filter((l) => !l.price).length
    if (free) out.push({ key: 'noPrice', tab: 'levels', count: free })
    if (i.kind === 'TRACK' && i.minAge == null && i.maxAge == null) out.push({ key: 'noAges', tab: 'overview' })
  }
  if (r.curriculum && live.length) {
    const none = live.filter((l) => l.curriculum.published == null)
    // the first level is what a new child starts with: it is named on its own
    if (none.some((l) => l.id === live[0].id)) out.push({ key: 'firstCurriculum', tab: 'curriculum' })
    const rest = none.filter((l) => l.id !== live[0].id).length
    if (rest) out.push({ key: 'moreCurriculum', tab: 'curriculum', count: rest })
  }
  if (r.display) {
    if (!i.listing?.hasSummary) out.push({ key: 'noSummary', tab: 'display' })
    if (!i.listing?.outcomes) out.push({ key: 'noOutcomes', tab: 'display' })
    if (!i.listing?.hasImage) out.push({ key: 'noImage', tab: 'display' })
    if (!i.listing?.show) out.push({ key: 'notShown', tab: 'display' })
  }
  return out
}

/** The prices of the levels in one line: one number when they are all the same, else the smallest and the largest. */
export function priceRange(levels: Pick<HubLevel, 'isActive' | 'pricingType' | 'price'>[]): { min: number; max: number; per: 'MONTHLY' | 'FULL_LEVEL' | 'MIXED' } | null {
  const l = levels.filter((x) => x.isActive && x.price)
  if (!l.length) return null
  const p = l.map((x) => x.price as number)
  const per = l.every((x) => x.pricingType === l[0].pricingType) ? l[0].pricingType : 'MIXED'
  return { min: Math.min(...p), max: Math.max(...p), per }
}

/** The names of the levels made together with a new course: «Level 1» … */
export const newLevels = (count: number) => Array.from({ length: Math.max(0, Math.min(24, Math.trunc(count))) }, (_, i) => ({ name: `Level ${i + 1}`, order: i + 1 }))
