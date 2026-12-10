import { describe, it, expect } from 'vitest'
import { cleanLayout, cleanSignatures, checkDesign, pickTemplate, clashes, fieldText, dateText, starterLayout, type TemplateDesign } from '@/lib/certificates/design'

const d = (over: Partial<TemplateDesign> = {}): TemplateDesign => ({
  language: 'AR', certType: null, scopeType: 'COMPANY', scopeId: null, orientation: 'landscape', signatures: [{ name: 'Kerolos', title: 'CEO' }],
  front: { backgroundUrl: 'https://res.cloudinary.com/x/front.png', layout: starterLayout('AR', 1) }, back: null, ...over,
})

describe('9-ب batch 3: certificate design', () => {
  it('old layouts (fontSizePx) are converted to % of the height; bad fields dropped', () => {
    const l = cleanLayout([{ key: 'studentName', x: 50, y: 40, fontSizePx: 113.1, color: '#000', align: 'center', bold: true }, { key: 'hack', x: 1, y: 1 }, { key: 'qrCode', x: 150, y: -3, size: 12 }])
    expect(l).toHaveLength(2)
    expect(l[0].size).toBeCloseTo(10)
    expect(l[1]).toMatchObject({ x: 100, y: 0, size: 12 })
  })
  it('signatures: at most 3, only https images', () => {
    const s = cleanSignatures([{ name: 'A', title: 'x', imageUrl: 'javascript:alert(1)' }, { name: 'B' }, { name: 'C' }, { name: 'D' }])
    expect(s).toHaveLength(3)
    expect(s[0].imageUrl).toBeNull()
    expect(cleanSignatures([{ name: 'A', imageUrl: 'https://evil.example/x.png' }])[0].imageUrl).toBeNull()
    expect(cleanSignatures([{ name: 'A', imageUrl: '/api/certificate-assets/ckabcdefghij12' }])[0].imageUrl).toBe('/api/certificate-assets/ckabcdefghij12')
  })
  it('the designer refuses a design that would print wrong', () => {
    expect(checkDesign(d())).toEqual([])
    expect(checkDesign(d({ front: { backgroundUrl: null, layout: [] } })).length).toBeGreaterThanOrEqual(3)
    expect(checkDesign(d({ signatures: [] })).map((p) => p[0])).toContain('Signature 1 is placed but not filled in')
    expect(checkDesign(d({ scopeType: 'LEVEL', scopeId: null })).length).toBe(1)
    expect(checkDesign(d({ back: { backgroundUrl: null, layout: [] } })).length).toBe(1)
  })
  const T = (id: string, scopeType: TemplateDesign['scopeType'], scopeId: string | null, certType: string | null = null, isDefault = false) => ({ id, isDefault, design: { scopeType, scopeId, certType } })
  const all = [T('def', 'COMPANY', null, null, true), T('branch', 'CAMPUS', 'c1'), T('track', 'TRACK', 't1'), T('level', 'LEVEL', 'l1'), T('levelAch', 'LEVEL', 'l1', 'ACHIEVEMENT'), T('course', 'COURSE', 's1')]
  it('the most specific template wins; same type wins over «every type»; else the default', () => {
    const p = { type: 'COMPLETION', campusId: 'c1', trackId: 't1', courseId: 's1', levelId: 'l1' }
    expect(pickTemplate(all, p).template?.id).toBe('level')
    expect(pickTemplate(all, { ...p, type: 'ACHIEVEMENT' }).template?.id).toBe('levelAch')
    expect(pickTemplate(all, { ...p, levelId: 'l2' }).template?.id).toBe('course')
    expect(pickTemplate(all, { type: 'COMPLETION', campusId: 'c1' }).template?.id).toBe('branch')
    expect(pickTemplate(all, { type: 'COMPLETION', campusId: 'c9' })).toMatchObject({ template: { id: 'def' } })
    expect(pickTemplate([], { type: 'COMPLETION' })).toEqual({ template: null, why: 'NONE' })
  })
  it('a second template for the same scope + type is a clash', () => {
    expect(clashes(all, { scopeType: 'LEVEL', scopeId: 'l1', certType: null })?.id).toBe('level')
    expect(clashes(all, { scopeType: 'LEVEL', scopeId: 'l1', certType: null }, 'level')).toBeNull()
    expect(clashes(all, { scopeType: 'LEVEL', scopeId: 'l9', certType: null })).toBeNull()
  })
  it('words by language; dates without digits trouble; free text placeholders', () => {
    const data = { number: 'TN-CERT-2026-00001', title: 'Robotics', nameAr: 'عمر أحمد', nameEn: 'Omar Ahmed', course: 'Robotics', level: 'Level 1', track: null, campus: 'Hurghada', issuedOn: '2026-12-10', finalScore: 91.6 }
    expect(fieldText('studentName', data, 'AR')).toBe('عمر أحمد')
    expect(fieldText('studentName', data, 'EN')).toBe('Omar Ahmed')
    expect(fieldText('studentName', data, 'BOTH')).toBe('Omar Ahmed — عمر أحمد')
    expect(fieldText('studentName', { ...data, nameAr: null }, 'AR')).toBe('Omar Ahmed')
    expect(dateText('2026-12-10', 'AR')).toBe('10 ديسمبر 2026')
    expect(fieldText('finalScore', data, 'EN')).toBe('92%')
    expect(fieldText('text', data, 'EN', '{name} finished {course}')).toBe('Omar Ahmed finished Robotics')
  })
  it('starter layout: 1, 2 or 3 signatures', () => {
    expect(starterLayout('BOTH', 3).filter((f) => f.key.startsWith('signature'))).toHaveLength(3)
    expect(starterLayout('EN', 2).some((f) => f.key === 'studentNameEn')).toBe(true)
  })
})

import { sniffImage } from '@/lib/certificates/assets'
describe('9-ب batch 3: design images', () => {
  it('the type comes from the bytes (an SVG / HTML named .png is refused)', () => {
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe('image/png')
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/jpeg')
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)></svg>'))).toBeNull()
  })
})

import { eventKey, scopeFromOld } from '@/lib/certificates/rules'
describe('9-ب batch 5: events', () => {
  it('the event key is the same for the same name + date (no second certificate), Arabic kept', () => {
    expect(eventKey('Robotics Day — 1st place', '2026-12-10')).toBe('robotics-day-1st-place-2026-12-10')
    expect(eventKey('  robotics DAY — 1st PLACE ', '2026-12-10')).toBe(eventKey('Robotics Day — 1st place', '2026-12-10'))
    expect(eventKey('يوم الروبوتات', '2026-12-10')).toBe('يوم-الروبوتات-2026-12-10')
    expect(eventKey('x', 'bad')).toBe('x-undated')
    expect(scopeFromOld({ remarks: 'EVENT:abc-2026-12-10', levelResultId: null })).toBe('EVENT:abc-2026-12-10')
  })
})
