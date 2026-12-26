import { describe, expect, it } from 'vitest'
import { familyNote, instructorNotes } from '@/lib/groups/instructor-changed'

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

describe('S2589 the family hears of a new instructor', () => {
  const kids = { en: 'Omar and Mona', ar: 'عمر ومنى' }
  it('says from when, who, and that the time and place stay', () => {
    expect(familyNote({ firstName: 'أحمد', female: false }, 'Robotics A', true, kids).messageAr).toBe('من الحصة الجاية المدرب أحمد مع عمر ومنى في Robotics A. نفس الميعاد ونفس المكان.')
  })
  it('speaks of a woman as a woman, and of a group that has not started without «next session»', () => {
    const n = familyNote({ firstName: 'سالي', female: true }, 'Robotics A', false, kids)
    expect(n.titleAr).toBe('مدرّبة جديدة')
    expect(n.messageAr).toBe('المدرّبة سالي هتكون مع عمر ومنى في Robotics A.')
  })
})
