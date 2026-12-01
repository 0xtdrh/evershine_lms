import { describe, expect, it } from 'vitest'
import { checkAnswers, contactOf, defaultAccountFor, formInputSchema, isShown, openState, settingsSchema, slugify, sourceOf, stepsOf, type FormField } from '@/lib/forms/rules'
import { TEMPLATES, fromTemplate } from '@/lib/forms/templates'

const F = (o: Partial<FormField> & Pick<FormField, 'id' | 'type'>): FormField => ({ labelEn: '', labelAr: '', required: false, step: 1, ...o }) as FormField

describe('6-1 forms — rules', () => {
  it('every template is a valid form (more than 25 of them, unique keys)', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(25)
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length)
    for (const t of TEMPLATES) expect(formInputSchema.safeParse(fromTemplate(t.key)).success, t.key).toBe(true)
  })
  it('required fields, phones in any writing, choices only from the list', () => {
    const fields = [F({ id: 'p', type: 'PHONE', required: true }), F({ id: 's', type: 'SINGLE', options: [{ id: 'a', labelEn: 'A', labelAr: 'أ' }] }), F({ id: 'n', type: 'NUMBER', min: 1, max: 5 })]
    expect(checkAnswers(fields, {}).errors.p).toBeTruthy()
    const ok = checkAnswers(fields, { p: '٠١٠ ١٢٣٤ ٥٦٧٨', s: 'a', n: '٣' })
    expect(ok.ok).toBe(true)
    expect(ok.clean).toEqual({ p: '01012345678', s: 'a', n: 3 })
    expect(checkAnswers(fields, { p: '01012345678', s: 'zz' }).errors.s).toBeTruthy()
    expect(checkAnswers(fields, { p: '01012345678', n: 9 }).errors.n).toBeTruthy()
  })
  it('«show if»: a hidden question is not required and its answer is dropped; steps skip empty pages', () => {
    const fields = [F({ id: 'age', type: 'NUMBER', step: 1 }), F({ id: 'school', type: 'SHORT_TEXT', required: true, step: 2, showIf: { field: 'age', op: 'gte', value: 6 } })]
    expect(isShown(fields[1], { age: 4 })).toBe(false)
    expect(checkAnswers(fields, { age: 4, school: 'x' })).toMatchObject({ ok: true, clean: { age: 4 } })
    expect(checkAnswers(fields, { age: 8 }).errors.school).toBeTruthy()
    expect(stepsOf(fields, { age: 4 })).toEqual([1])
    expect(stepsOf(fields, { age: 8 })).toEqual([1, 2])
    expect(checkAnswers(fields, { age: 8 }, 1).ok).toBe(true) // «next» checks only the steps so far
  })
  it('the contact and the children are read from the answer', () => {
    const fields = [F({ id: 'c', type: 'CONTACT', required: true }), F({ id: 'k', type: 'CHILDREN', required: true })]
    const r = checkAnswers(fields, { c: { firstName: 'Mona', phone: '+20 101 234 5678' }, k: [{ firstName: 'Ali', dob: '2016-05-01', gender: 'MALE' }] })
    expect(r.ok).toBe(true)
    expect(contactOf(fields, r.clean)).toMatchObject({ name: 'Mona', phone: '01012345678', children: [{ firstName: 'Ali', dob: '2016-05-01' }] })
    expect(checkAnswers(fields, { c: { firstName: 'Mona', phone: '0101' }, k: [] }).ok).toBe(false)
    expect(checkAnswers(fields, { c: { firstName: 'Mona', phone: '01012345678' }, k: [{ firstName: 'Ali', dob: 'x', gender: 'MALE' }] }).errors.k).toBeTruthy()
  })
  it('open / closed: dates, places, draft', () => {
    const s = settingsSchema.parse({ opensAt: '2026-12-05', closesAt: '2026-12-20', maxResponses: 2 })
    expect(openState('DRAFT', s, '2026-12-10', 0)).toMatchObject({ open: false, reason: 'DRAFT' })
    expect(openState('PUBLISHED', s, '2026-12-01', 0)).toMatchObject({ open: false, reason: 'NOT_YET' })
    expect(openState('PUBLISHED', s, '2026-12-10', 1)).toEqual({ open: true })
    expect(openState('PUBLISHED', s, '2026-12-10', 2)).toMatchObject({ open: false, reason: 'FULL' })
    expect(openState('PUBLISHED', s, '2026-12-21', 0)).toMatchObject({ open: false, reason: 'ENDED' })
  })
  it('account by goal, link names, sources', () => {
    expect(defaultAccountFor('REGISTER')).toBe('AUTO_FAMILY')
    expect(defaultAccountFor('CONSENT')).toBe('SIGNED_IN')
    expect(defaultAccountFor('CONTACT')).toBe('NONE')
    expect(slugify('Summer Robotics Camp 2026!')).toBe('summer-robotics-camp-2026')
    expect(slugify('كامب الصيف')).toBe('form')
    expect(sourceOf({ src: 'facebook', c: 'summer<script>', ref: 'TN-REF-1' })).toEqual({ source: 'facebook', campaign: 'summerscript', ref: 'TN-REF-1' })
  })
})
