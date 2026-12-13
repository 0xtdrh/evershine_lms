/** The course page rules (owner 13/12): where it shows, photos with a child's face, section order, older versions. */
import { describe, expect, it } from 'vitest'
import { changedParts, coverOf, DEFAULT_CONTROL, mediaBlocked, moveSection, orderSections, pageOpen, pageSchema, readControl, visibleMedia, type MediaRow } from '@/lib/site/course-page'
import { SECTION_KEYS } from '@/lib/site/courses'

const media = (v: Partial<MediaRow>): MediaRow => ({ id: 'a', kind: 'IMAGE', url: 'https://x/a.jpg', titleAr: null, titleEn: null, forFamilies: true, forWebsite: true, childFace: false, consentAt: null, isCover: false, sortOrder: 0, ...v })

describe('where the course page shows', () => {
  it('an old listing without controls stays as it was', () => {
    expect(readControl(null)).toEqual(DEFAULT_CONTROL)
    expect(readControl({ badge: 'WRONG' })).toEqual(DEFAULT_CONTROL)
    expect(pageOpen({ show: true, control: null }, 'WEBSITE', '2026-12-13')).toBe(true)
  })
  it('hidden, off the website, and before its day', () => {
    expect(pageOpen({ show: false, control: null }, 'FAMILY', '2026-12-13')).toBe(false)
    expect(pageOpen({ show: true, control: { website: false } }, 'WEBSITE', '2026-12-13')).toBe(false)
    expect(pageOpen({ show: true, control: { website: false } }, 'FAMILY', '2026-12-13')).toBe(true)
    const later = { show: true, control: { showFrom: '2026-12-20' } }
    expect(pageOpen(later, 'FAMILY', '2026-12-19')).toBe(false)
    expect(pageOpen(later, 'FAMILY', '2026-12-20')).toBe(true)
  })
})

describe('photos and videos', () => {
  it("a child's face without consent is never sent outside", () => {
    expect(mediaBlocked(media({ childFace: true }))).toBe(true)
    expect(visibleMedia([media({ childFace: true })], 'FAMILY')).toEqual([])
    expect(visibleMedia([media({ childFace: true, consentAt: new Date() })], 'WEBSITE')).toHaveLength(1)
  })
  it('each audience gets its own, the cover first', () => {
    const rows = [media({ url: 'https://x/1', sortOrder: 0 }), media({ url: 'https://x/2', sortOrder: 1, isCover: true, forWebsite: false }), media({ url: 'https://x/3', sortOrder: 2, kind: 'VIDEO', forFamilies: false })]
    expect(visibleMedia(rows, 'FAMILY').map((m) => m.url)).toEqual(['https://x/2', 'https://x/1'])
    expect(visibleMedia(rows, 'WEBSITE').map((m) => m.url)).toEqual(['https://x/1', 'https://x/3'])
  })
  it('the card picture is a photo, never a video', () => {
    expect(coverOf([{ kind: 'VIDEO', url: 'https://x/v', title: { en: '', ar: '' } }], 'old')).toBe('old')
  })
})

describe('the order of the sections', () => {
  it('the moved ones first, the rest as usual, nothing twice or lost', () => {
    const order = orderSections(['faq', 'levels', 'faq'])
    expect(order.slice(0, 2)).toEqual(['faq', 'levels'])
    expect([...order].sort()).toEqual([...SECTION_KEYS].sort())
  })
  it('moves one place and stops at the edges', () => {
    expect(moveSection(['price', 'levels'], 'levels', -1)).toEqual(['levels', 'price'])
    expect(moveSection(['price', 'levels'], 'price', -1)).toEqual(['price', 'levels'])
  })
})

it('an older version says which parts differ', () => {
  const a = pageSchema.parse({ summaryAr: 'قديم' })
  const b = pageSchema.parse({ summaryAr: 'جديد', control: { badge: 'NEW' }, sections: { faq: { items: [{ q: { ar: 'س' }, a: { ar: 'ج' } }] } } })
  expect(changedParts(a, b)).toEqual(['text', 'faq', 'control'])
  expect(changedParts(a, a)).toEqual([])
})
