import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { decodePhoto, BUILD_MAX_BYTES } from '@/lib/videos/build-engine'

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)])
describe('item 7: build photos', () => {
  it('only a real small picture is accepted', () => {
    expect(decodePhoto(`data:image/jpeg;base64,${jpeg.toString('base64')}`)?.mime).toBe('image/jpeg')
    expect(decodePhoto(`data:image/jpeg;base64,${Buffer.from('hello, not a picture').toString('base64')}`)).toBeNull()
    expect(decodePhoto(`data:text/html;base64,${jpeg.toString('base64')}`)).toBeNull()
    expect(decodePhoto(`data:image/jpeg;base64,${Buffer.concat([jpeg, Buffer.alloc(BUILD_MAX_BYTES)]).toString('base64')}`)).toBeNull()
    expect(decodePhoto('not a data url')).toBeNull()
  })
})
