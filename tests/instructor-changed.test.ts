import { describe, expect, it } from 'vitest'
import { instructorNotes } from '@/lib/groups/instructor-changed'

const g = { label: 'Robotics A', place: 'الكوثر', times: { en: 'Fri 10:00', ar: 'الجمعة 10:00' } }

describe('S2582 a group changes hands', () => {
  it('tells the new instructor when and where, and the old one that his sessions stay paid', () => {
    const n = instructorNotes(g, 'old', 'new')
    expect(n.map((x) => x.teacherId)).toEqual(['new', 'old'])
    expect(n[0].messageAr).toBe('Robotics A: الجمعة 10:00 · الكوثر')
    expect(n[1].messageAr).toContain('كشف أجرك')
  })
  it('says nothing when nothing changed, and only one side when there was / is nobody', () => {
    expect(instructorNotes(g, 'a', 'a')).toEqual([])
    expect(instructorNotes(g, null, 'a')).toHaveLength(1)
    expect(instructorNotes(g, 'a', null)).toHaveLength(1)
  })
})
