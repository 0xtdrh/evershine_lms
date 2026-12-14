import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { serverMessageAr } from '../lib/i18n/server-messages-ar'

const AR = /[ء-ي]/

describe('final test 14/12: English-only refusals reach an Arabic screen in Arabic', () => {
  it('exact sentences, with or without the full stop', () => {
    expect(serverMessageAr('Invoice is already fully paid')).toBe('الفاتورة مدفوعة كلها')
    expect(serverMessageAr('This leave request has already been reviewed.')).toMatch(AR)
    expect(serverMessageAr('Write the reason.')).toBe('اكتب السبب')
  })
  it('a full group says what to do, with the numbers', () => {
    expect(serverMessageAr('This group is full (8/8). Put the student on its waiting list, choose another group, or add anyway.')).toContain('الجروب كامل (8/8)')
    expect(serverMessageAr('The new group is full (3/3). Choose another group, or move anyway with the “Group capacity” permission.')).toContain('(3/3)')
  })
  it('«<thing> not found» names the thing', () => {
    expect(serverMessageAr('Group not found')).toBe('الجروب مش موجود')
    expect(serverMessageAr('Certificate not found')).toBe('الشهادة مش موجودة')
  })
  it('an unknown sentence, a pair or an Arabic text is left for the other rules', () => {
    expect(serverMessageAr('Something else entirely')).toBeNull()
    expect(serverMessageAr('Write why · اكتب السبب')).toBeNull()
    expect(serverMessageAr('')).toBeNull()
  })
  it('every line of the list is a full pair, never twice', () => {
    const src = readFileSync('lib/i18n/server-messages-ar.ts', 'utf8').replace(/\r/g, '')
    const lines = src.split('const LIST = `\n')[1].split('\n`')[0].split('\n')
    expect(lines.length).toBeGreaterThan(400)
    const seen = new Set<string>()
    for (const l of lines) {
      const [en, ar, more] = l.split('|')
      expect(more, l).toBeUndefined()
      expect(en.trim().length, l).toBeGreaterThan(5)
      expect(ar, l).toMatch(AR)
      expect(seen.has(en), l).toBe(false)
      seen.add(en)
    }
  })
})
