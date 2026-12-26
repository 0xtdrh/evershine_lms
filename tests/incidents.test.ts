import { describe, expect, it } from 'vitest'
import { checkPermission } from '@/lib/rbac'
import { actSchema, closeProblem, nameInside, needsFollow, reportSchema, sameReport, savedNames, timeProblem, withoutNames, type Saved } from '@/lib/incidents/rules'

const base = { kind: 'INJURY', classSectionId: 'g1', date: '2027-01-10', time: '17:30', text: 'وقع من على الكرسي' }
const now = new Date('2027-01-10T16:00:00Z')

describe('incident log: the report', () => {
  it('needs a place, words, and the thing when something broke', () => {
    expect(reportSchema.safeParse(base).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, classSectionId: null }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, classSectionId: null, campusId: 'c1' }).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, text: 'x' }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, kind: 'BROKEN' }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, kind: 'BROKEN', thing: 'لابتوب' }).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, toldInPerson: true }).success).toBe(false) // told whom?
    expect(reportSchema.safeParse({ ...base, time: '24:00' }).success).toBe(false)
  })
  it('never in the future, never older than a month', () => {
    expect(timeProblem(new Date('2027-01-10T16:04:00Z'), now)).toBeNull()
    expect(timeProblem(new Date('2027-01-10T16:06:00Z'), now)).toBe('FUTURE')
    expect(timeProblem(new Date('2026-12-11T16:00:00Z'), now)).toBeNull()
    expect(timeProblem(new Date('2026-12-11T15:59:00Z'), now)).toBe('OLD')
  })
})

describe('names that must not be written', () => {
  it('finds a name with its spelling and with و / ل stuck to it', () => {
    expect(nameInside('احمد وقع', ['أحمد'])).toBe('أحمد')
    expect(nameInside('عمر خبط وأحمد عيّط', ['أحمد'])).toBe('أحمد')
    expect(nameInside('قلنا لسارة', ['ساره'])).toBe('ساره')
    expect(nameInside('Omar fell', ['omar'])).toBe('omar')
  })
  it('S2755: «عبد الرحمن» is one name, with or without the space, and is not «عبد الله»', () => {
    expect(nameInside('عبدالرحمن وقع', ['عبد الرحمن'])).toBe('عبد الرحمن')
    expect(nameInside('قلنا لعبد الرحمن', ['عبدالرحمن'])).toBe('عبدالرحمن')
    expect(nameInside('عبد الله كويس', ['عبد الرحمن'])).toBeNull()
  })
  it('S2755: the names are taken out of the file however they were written', () => {
    expect(withoutNames('احمد خبط في عمر، وأَحمد عيّط', ['أحمد', 'عمر'])).toBe('… خبط في …، … عيّط')
    expect(withoutNames('عبدالرحمن وقع، وعبد الرحمن قام', ['عبد الرحمن'])).toBe('… وقع، … قام')
    expect(withoutNames('المكان عمران كله', ['عمر'])).toBe('المكان عمران كله')
  })
  it('S2722: other ways to write the same name are found too', () => {
    for (const [text, name] of [['نورالدين وقع', 'نور الدين'], ['نور الدين وقع', 'نورالدين'], ['ابو بكر وقع', 'أبوبكر'], ['مومن وقع', 'مؤمن'], ['فأحمد وقع', 'أحمد'], ['ا\u0654حمد وقع', 'أحمد'], ['یوسف وقع', 'يوسف'], ['أحمد1 وقع', 'أحمد'], ['للاء قلنا', 'الاء']]) {
      expect(nameInside(text, [name]), text).toBe(name)
      expect(withoutNames(text, [name]), text).toContain('…')
    }
    expect(nameInside('عبد الرحمن وقع', savedNames({ firstName: 'عبد', lastName: 'الرحمن سامي' }))).toBe('عبد الرحمن')
    expect(nameInside('Adam fell', savedNames({ firstName: 'آدم', lastName: 'حسن', fullNameEn: 'Adam Khaled Hassan' }))).toBe('Adam')
  })
  it('S2722: the family name written after the first name goes with it', () => {
    expect(withoutNames('احمد رامي وقع', savedNames({ firstName: 'أحمد', lastName: 'رامي' }))).toBe('… وقع')
  })
  it('S2722: «على» and «ايه» are everyday words, not «علي» and «آية»; the file takes «على» out to be safe', () => {
    for (const t of ['وقع على الأرض', 'وعلى فكرة هو كويس']) expect(nameInside(t, ['علي حسن']), t).toBeNull()
    for (const t of ['مش عارفين ايه اللي حصل', 'إيه اللي حصل']) expect(nameInside(t, ['آية']), t).toBeNull()
    expect(nameInside('علي وقع', ['علي حسن'])).toBe('علي')
    expect(nameInside('على حسن وقع', ['علي حسن'])).toBe('علي')
    expect(nameInside('آيه وقعت', ['آية'])).toBe('آية')
    expect(withoutNames('على وقع', ['علي حسن'])).toBe('… وقع')
  })
  it('does not see a name inside another word', () => {
    expect(nameInside('المكان عمران كله', ['عمر'])).toBeNull()
    expect(nameInside('الطفل كويس دلوقتي', ['أحمد', 'سارة'])).toBeNull()
    expect(nameInside('نور الأوضة', [''])).toBeNull()
  })
})

describe('closing and following', () => {
  it('an injury waits for every family; behaviour does not', () => {
    expect(closeProblem({ kind: 'INJURY', students: [{ toldHow: 'CALL' }, { toldHow: null }] })).toBe('TELL_FAMILY')
    expect(closeProblem({ kind: 'INJURY', students: [{ toldHow: 'CALL' }] })).toBeNull()
    expect(closeProblem({ kind: 'INJURY', students: [] })).toBeNull()
    expect(closeProblem({ kind: 'BEHAVIOUR', students: [{ toldHow: null }] })).toBeNull()
  })
  it('serious at once, medium after a day, light after three; a follow-up day decides alone', () => {
    const i = (p: object) => ({ status: 'OPEN', severity: 'LIGHT', followUpAt: null, createdAt: now, ...p }) as Parameters<typeof needsFollow>[0]
    const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
    expect(needsFollow(i({ severity: 'SERIOUS' }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'MEDIUM', createdAt: ago(23) }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ severity: 'MEDIUM', createdAt: ago(24) }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ createdAt: ago(71) }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ createdAt: ago(72) }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'SERIOUS', followUpAt: '2027-01-11' }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ followUpAt: '2027-01-10' }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'SERIOUS', status: 'CLOSED' }), '2027-01-10', now)).toBe(false)
  })
  it('closing needs a sentence', () => {
    expect(actSchema.safeParse({ action: 'CLOSE', text: '' }).success).toBe(false)
    expect(actSchema.safeParse({ action: 'DELETE' }).success).toBe(false)
  })
})

describe('who may do what', () => {
  it('instructors and the desk report; managers read and follow; families and partners nothing', () => {
    for (const r of ['TEACHER', 'SECRETARY'] as const) { expect(checkPermission(r, 'incidents', 'create')).toBe(true); expect(checkPermission(r, 'incidents', 'read')).toBe(false); expect(checkPermission(r, 'incidents', 'update')).toBe(false) }
    expect(checkPermission('BRANCH_MANAGER', 'incidents', 'update')).toBe(true)
    for (const r of ['PARENT', 'STUDENT', 'ACCOUNTANT', 'PARTNER'] as const) expect(checkPermission(r as never, 'incidents', 'create')).toBe(false)
  })
})

describe('the same tap again (night 25/12: a corrected report was lost)', () => {
  const at = new Date('2027-01-10T15:30:00Z'), t0 = new Date('2027-01-10T15:40:00Z')
  const v = reportSchema.parse({ ...base, studentIds: ['a', 'b'], whereText: '', toldInPerson: true })
  const saved: Saved = { kind: 'INJURY', severity: 'LIGHT', classSectionId: 'g1', campusId: 'c1', happenedAt: at, whereText: null, text: base.text, witnesses: null, action: null, thing: null, createdAt: t0, students: [{ studentId: 'b' }, { studentId: 'a' }], notes: [{ kind: 'REPORTED', text: null, createdAt: t0 }, { kind: 'FAMILY_TOLD', text: 'IN_PERSON', createdAt: t0 }] }
  it('the same words are the same report, also after a manager changed the degree', () => {
    expect(sameReport(v, at, saved)).toBe(true)
    expect(sameReport(v, at, { ...saved, severity: 'SERIOUS', notes: [...saved.notes, { kind: 'NOTE', text: 'SEVERITY:LIGHT>SERIOUS', createdAt: new Date('2027-01-10T16:00:00Z') }] })).toBe(true)
  })
  it('any change is another report', () => {
    for (const x of [{ severity: 'SERIOUS' }, { text: 'وقع وكسر دراعه' }, { studentIds: ['a'] }, { action: 'تلج' }, { toldInPerson: false }, { kind: 'OTHER' }, { classSectionId: 'g2' }, { classSectionId: null, campusId: 'c1' }]) expect(sameReport({ ...v, ...x } as typeof v, at, saved)).toBe(false)
    expect(sameReport(v, new Date(at.getTime() + 60_000), saved)).toBe(false)
  })
})
