import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { addToNote, NOTE_MAX } from '@/lib/db/note'

describe('a line added to a note that is there already (S2723)', () => {
  it('short notes stay whole', () => {
    expect(addToNote(null, 'moved')).toBe('moved')
    expect(addToNote('call the mother', 'moved')).toBe('call the mother\nmoved')
  })
  it('a full note never goes over the column, and the new line is whole', () => {
    let n = 'اتصل بالأم قبل الحصة'
    for (let i = 0; i < 20; i++) {
      n = addToNote(n, `Moved to group A${i} on 2026-12-25: 3 session(s) counted (300 EGP), 100 EGP credit`)
      expect(n.length).toBeLessThanOrEqual(NOTE_MAX)
      expect(n).toContain(`Moved to group A${i} on 2026-12-25: 3 session(s) counted (300 EGP), 100 EGP credit`)
    }
    expect(n.startsWith('اتصل بالأم')).toBe(true)
    expect(addToNote('x', 'ل'.repeat(700)).length).toBe(NOTE_MAX)
    expect(addToNote('😀'.repeat(400), 'moved')).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/)
  })
  it('the move between groups and a rejected expense use it', () => {
    expect(readFileSync('lib/groups/transfer.ts', 'utf8')).toContain('notes: addToNote(inv.notes, note)')
    expect(readFileSync('lib/expenses/approval.ts', 'utf8')).toContain('notes: addToNote(e.notes,')
  })
})
