import { describe, expect, it } from 'vitest'
import { albumSettingsSchema, answersMissing, cleanConsent, combine, familySees, marketingOk, outside, partnerSees, photoSchema, policyConsent, tagProblem } from '@/lib/albums/rules'
import { photoLink, readPhotoToken } from '@/lib/albums/media-link'

const S = (...x: string[]) => new Set(x)
const photo = (p: object = {}) => ({ status: 'APPROVED', noFaces: false, studentIds: ['omar', 'sara'], ...p })

describe('who sees a photo', () => {
  it('a family sees only photos its own child is in', () => {
    expect(familySees(photo(), S('omar', 'sara', 'ali'), 'omar')).toBe(true)
    expect(familySees(photo(), S('omar', 'sara', 'ali'), 'ali')).toBe(false)
    expect(familySees(photo({ noFaces: true, studentIds: [] }), S('omar'), 'omar')).toBe(false)
  })
  it('one family taking its yes back hides it from everybody outside', () => {
    expect(familySees(photo(), S('omar'), 'omar')).toBe(false)
    expect(partnerSees(photo(), S('omar'))).toBe(false)
  })
  it('waiting and hidden photos never leave the team; a photo with nobody tagged neither', () => {
    for (const status of ['PENDING', 'HIDDEN']) expect(outside(photo({ status }), S('omar', 'sara'))).toBe(false)
    expect(outside(photo({ studentIds: [] }), S('omar'))).toBe(false)
    expect(outside(photo({ noFaces: true, studentIds: [] }), S())).toBe(true)
  })
  it('our page needs the second yes from every family', () => {
    expect(marketingOk(photo(), S('omar', 'sara'), S('omar'))).toBe(false)
    expect(marketingOk(photo(), S('omar', 'sara'), S('omar', 'sara'))).toBe(true)
  })
})

describe('adding a photo', () => {
  const base = { date: '2027-01-10', media: { publicId: 'x/albums/g/2027-01-10/a', resourceType: 'image' }, studentIds: ['omar'], allTagged: true }
  it('needs children or «no faces», never both, and the person looked', () => {
    expect(photoSchema.safeParse(base).success).toBe(true)
    expect(photoSchema.safeParse({ ...base, studentIds: [] }).success).toBe(false)
    expect(photoSchema.safeParse({ ...base, studentIds: [], noFaces: true }).success).toBe(true)
    expect(photoSchema.safeParse({ ...base, noFaces: true }).success).toBe(false)
    expect(photoSchema.safeParse({ ...base, allTagged: false }).success).toBe(false)
    // a video needs its length: 60 seconds at most (a second of slack)
    const video = (duration?: number) => photoSchema.safeParse({ ...base, media: { ...base.media, resourceType: 'video', duration } }).success
    expect([video(), video(60.8), video(62)]).toEqual([false, true, false])
    expect(photoSchema.safeParse({ ...base, media: { ...base.media, bytes: 16 * 1024 * 1024 } }).success).toBe(false)
    expect(photoSchema.safeParse({ ...base, media: { ...base.media, resourceType: 'raw' } }).success).toBe(false)
  })
  it('only children who were there and agreed', () => {
    expect(tagProblem(['omar'], S('omar'), S('omar'))).toBeNull()
    expect(tagProblem(['omar'], S('sara'), S('omar'))).toEqual({ why: 'NOT_THERE', id: 'omar' })
    expect(tagProblem(['omar', 'sara'], S('omar', 'sara'), S('omar'))).toEqual({ why: 'NO_CONSENT', id: 'sara' })
  })
})

describe('consent and settings', () => {
  it('a «no» from either parent or the paper wins; somebody no longer linked does not count (S2497)', () => {
    const yes = (who: string, marketing = true) => ({ who, album: true, marketing }), nay = (who: string) => ({ who, album: false, marketing: false })
    const c = (rows: Parameters<typeof combine>[0]) => { const r = combine(rows, S('dad', 'mum')); return [r.album, r.marketing, r.answered] }
    expect(c([])).toEqual([false, false, false])
    expect(c([yes('dad')])).toEqual([true, true, true])
    expect(c([yes('dad'), nay('mum')])).toEqual([false, false, true])
    expect(c([yes('dad'), yes('mum', false)])).toEqual([true, false, true])
    expect(c([yes('dad'), nay('PAPER')])).toEqual([false, false, true])
    expect(c([yes('uncle')])).toEqual([false, false, false])
    expect(c([yes('dad'), nay('uncle')])).toEqual([true, true, true])
    expect(combine([nay('PAPER')], S('dad')).familyNo.album).toBe(false)
  })
  it('accepting the policy is the consent; an own «no» and a newer word to the branch win (S2666)', () => {
    const t = (n: number) => new Date(2026, 0, n), pol = (who: string, marketing = true, at = t(2)) => ({ who, album: true, marketing, at, policy: true })
    const c = (rows: Parameters<typeof combine>[0]) => { const r = combine(rows, S('dad', 'mum')); return [r.album, r.marketing] }
    expect(c([pol('dad')])).toEqual([true, true])
    expect(c([pol('dad'), { who: 'dad', album: false, marketing: false, at: t(1) }])).toEqual([false, false])
    expect(c([pol('dad'), { who: 'PAPER', album: false, marketing: false, at: t(1) }])).toEqual([false, false])
    expect(c([{ who: 'dad', album: false, marketing: false, at: t(1) }, { who: 'PAPER', album: true, marketing: false, at: t(3) }])).toEqual([true, false])
    expect(c([{ who: 'dad', album: false, marketing: false, at: t(4) }, { who: 'PAPER', album: true, marketing: true, at: t(3) }])).toEqual([false, false])
    expect([1, 2, 3].map((v) => policyConsent(v, { photosFrom: 2, publishFrom: 3 }))).toEqual([null, { album: true, marketing: false }, { album: true, marketing: true }])
    expect(policyConsent(9, { photosFrom: null, publishFrom: null })).toBeNull()
  })
  it('a photo link lives an hour and cannot be changed', () => {
    const now = 1_800_000_000_000, tok = photoLink('p1', 'OUT', now).split('/').pop()!
    expect(readPhotoToken(tok, now)).toEqual({ id: 'p1', who: 'OUT' })
    expect(readPhotoToken(tok, now + 61 * 60_000)).toBeNull()
    expect(readPhotoToken(tok.replace('OUT', 'STAFF'), now)).toBeNull()
    expect(readPhotoToken(tok.replace('p1', 'p2'), now)).toBeNull()
  })
  it('«our page» without the album is no', () => {
    expect(cleanConsent({ album: false, marketing: true })).toEqual({ album: false, marketing: false })
    expect(cleanConsent({ album: true, marketing: true })).toEqual({ album: true, marketing: true })
  })
  it('counts the families who did not answer (a child twice in a list = once)', () => {
    expect(answersMissing(['a', 'b', 'b', 'c'], S('a'))).toEqual({ total: 3, missing: 2 })
  })
  it('1 to 30 photos', () => {
    expect(albumSettingsSchema.safeParse({ on: true, check: true, perSession: 0 }).success).toBe(false)
    expect(albumSettingsSchema.safeParse({ on: true, check: true, perSession: 30 }).success).toBe(true)
  })
})
