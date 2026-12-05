import { describe, expect, it } from 'vitest'
import { shrinkImage } from '@/lib/ui/image-size'

const C = 'https://res.cloudinary.com/demo/image/upload/v1700000000/technova/students/a.jpg'

describe('S333 shrinkImage', () => {
  it('asks Cloudinary for the shown size ×2, auto format + quality', () => {
    expect(shrinkImage(C, 40)).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_80/v1700000000/technova/students/a.jpg')
  })
  it('keeps links it must not touch', () => {
    expect(shrinkImage('data:image/png;base64,xx', 40)).toBe('data:image/png;base64,xx')
    expect(shrinkImage('/brand/bglogo.png', 40)).toBe('/brand/bglogo.png')
    const signed = 'https://res.cloudinary.com/demo/image/upload/s--abc123--/v1/x.jpg'
    expect(shrinkImage(signed, 40)).toBe(signed)
    const priv = 'https://res.cloudinary.com/demo/image/authenticated/v1/x.jpg'
    expect(shrinkImage(priv, 40)).toBe(priv)
    const sized = 'https://res.cloudinary.com/demo/image/upload/w_200,c_fill/v1/x.jpg'
    expect(shrinkImage(sized, 40)).toBe(sized)
    expect(shrinkImage(null, 40)).toBe('')
  })
  it('limits the width', () => {
    expect(shrinkImage(C, 5)).toContain('w_16/')
    expect(shrinkImage(C, 5000)).toContain('w_2000/')
  })
})
