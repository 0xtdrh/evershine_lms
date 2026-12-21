import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/cloudinary', () => ({ curriculumMediaUrl: (id: string) => `https://cdn/${id}` }))

describe('S1405: the child\'s photos on the family\'s booking', async () => {
  const { familyAlbum } = await import('@/lib/events/album')
  const people = [
    { id: 'a', name: 'Omar', kind: 'CHILD', photos: [{ publicId: 'p1', resourceType: 'image', format: 'jpg' }, { publicId: 'v1', resourceType: 'video' }] },
    { id: 'b', name: 'Dad', kind: 'ADULT', photos: [{ publicId: 'p2', resourceType: 'image' }] },
    { id: 'c', name: 'Mona', kind: 'CHILD', photos: null },
  ]
  it('only children with photos, only pictures', () => {
    expect(familyAlbum({ photoRule: 'ASK' }, { photoConsent: true, termsAt: null }, people)).toEqual([{ id: 'a', name: 'Omar', photos: ['https://cdn/p1'] }])
  })
  it('nothing without the family\'s consent', () => {
    expect(familyAlbum({ photoRule: 'ASK' }, { photoConsent: false, termsAt: null }, people)).toEqual([])
    expect(familyAlbum({ photoRule: 'TERMS' }, { photoConsent: null, termsAt: new Date() }, people)).toHaveLength(1)
  })
})
