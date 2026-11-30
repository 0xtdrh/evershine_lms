import { describe, expect, it } from 'vitest'
import { checkInteractive, gradeItem, parseInteractive, stripInteractive } from '@/lib/videos/interactive'
import { keyOf } from '@/lib/h5p/html-key'

const iv = parseInteractive({ items: [
  { id: 'k', at: 3, qtype: 'HTML', textAr: 'جاوب في الملف', htmlFile: { fileId: 'f1', name: 'q.html' }, htmlRule: 'KEY' },
  { id: 't', at: 6, qtype: 'HTML', textAr: 'اكتب اسم الحساس', htmlFile: { fileId: 'f2' }, htmlRule: 'TEXT', accepted: ['ultrasonic', 'ألتراسونيك'] },
  { id: 'n', at: 9, qtype: 'HTML', textAr: 'السرعة', htmlFile: { fileId: 'f3' }, htmlRule: 'NUMBER', htmlNumber: 120, tolerancePct: 5, unit: 'rpm' },
] })!
const q = (id: string) => iv.items.find((i) => i.id === id)!
const key = keyOf('<p class="qtext">x</p><button data-ok="0">a</button><button data-ok="1">b</button>')

describe('S107 a question from an HTML file (graded on the server)', () => {
  it('the student gets the frame only — never the rule, the right text, the number or the file id', () => {
    const s = JSON.stringify(stripInteractive(iv))
    expect(s).not.toContain('ultrasonic'); expect(s).not.toContain('120'); expect(s).not.toContain('f1')
    expect(stripInteractive(iv).items[0]).toMatchObject({ html: true, qtype: 'HTML' })
  })
  it('KEY: the option number decides, with the key read from the stored file', () => {
    expect(gradeItem(q('k'), '1|b', undefined, 's', { htmlKey: key }).correct).toBe(true)
    expect(gradeItem(q('k'), '0|a', undefined, 's', { htmlKey: key }).correct).toBe(false)
    expect(gradeItem(q('k'), '1|b', undefined, 's', {}).correct).toBe(false) // no key = never right
  })
  it('TEXT and NUMBER rules written in our editor', () => {
    expect(gradeItem(q('t'), 'Ultrasonic ').correct).toBe(true)
    expect(gradeItem(q('t'), 'IR').correct).toBe(false)
    expect(gradeItem(q('n'), '124').correct).toBe(true)
    expect(gradeItem(q('n'), '130').correct).toBe(false)
  })
  it('editor checks', () => {
    expect(checkInteractive(iv)).toEqual([])
    const bad = parseInteractive({ items: [{ id: 'a', at: 1, qtype: 'HTML', textAr: 'x', htmlRule: 'NUMBER' }] })!
    expect(checkInteractive(bad).join('|')).toContain('upload the HTML file')
    expect(checkInteractive(bad).join('|')).toContain('right number')
  })
})
