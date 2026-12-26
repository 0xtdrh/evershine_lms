import { describe, it, expect } from 'vitest'
import { cleanVideoUrl, videoKind, stepKey } from '@/lib/guide/videos'

describe('S476 guide videos', () => {
  it('only https or our own files', () => {
    expect(cleanVideoUrl('https://youtu.be/abcdef12')).toBe('https://youtu.be/abcdef12')
    expect(cleanVideoUrl('/videos/guide/attendance.mp4')).toBe('/videos/guide/attendance.mp4')
    expect(cleanVideoUrl('http://x.com/a.mp4')).toBeNull()
    expect(cleanVideoUrl('javascript:alert(1)')).toBeNull()
    expect(cleanVideoUrl('//evil.com/a')).toBeNull()
  })
  it('youtube = embed, mp4 = our player, else a link', () => {
    expect(videoKind('https://www.youtube.com/watch?v=abcdef12').kind).toBe('YOUTUBE')
    expect(videoKind('https://res.cloudinary.com/x/video/upload/a.mp4').kind).toBe('FILE')
    expect(videoKind('https://drive.google.com/file/d/1/view').kind).toBe('LINK')
  })
  it('step key', () => { expect(stepKey('SECRETARY', 'سجّل الحضور')).toBe('SECRETARY:سجّل الحضور') })
})
