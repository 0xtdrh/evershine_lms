import { describe, expect, it } from 'vitest'
import { blockedJump, checkInteractive, gradeItem, normalizeAnswer, parseClock, parseInteractive, stripInteractive, summarize } from '@/lib/videos/interactive'

const iv = parseInteractive({
  items: [
    { id: 'q2', at: 90, qtype: 'TF', textAr: 'الأرض كروية؟', truth: true, points: 1, onWrong: 'CONTINUE', explainAr: 'أيوه' },
    { id: 'q1', at: 30, qtype: 'MCQ', textAr: 'رجل الـ LED؟', options: [{ id: 'a', textAr: '13', correct: true }, { id: 'b', textAr: '7' }], points: 2 },
    { id: 'n1', at: 45, kind: 'NOTE', textAr: 'خلي بالك', link: 'https://example.org' },
    { id: 'c1', at: 0, kind: 'CHAPTER', textAr: 'البداية' },
    { id: 'q3', at: 120, qtype: 'FILL', textAr: 'اسم اللوحة', accepted: ['أردوينو', 'Arduino'], points: 1, onWrong: 'REWIND', rewindTo: 100 },
    { id: 'q4', at: 150, qtype: 'SHORT', textAr: 'اشرح', required: false },
    { id: 'q5', at: 160, qtype: 'MULTI', textAr: 'اختار الصح', options: [{ id: 'x', textAr: 'x', correct: true }, { id: 'y', textAr: 'y', correct: true }, { id: 'z', textAr: 'z' }], points: 3 },
  ],
})!

describe('S75 interactive video', () => {
  it('reads the setting, sorted by time; nothing → null', () => {
    expect(iv.items.map((i) => i.id)).toEqual(['c1', 'q1', 'n1', 'q2', 'q3', 'q4', 'q5'])
    expect(iv.noSkip).toBe(true)
    expect(parseInteractive({ items: [] })).toBeNull()
    expect(parseInteractive(null)).toBeNull()
  })
  it('the student copy has no right answers, accepted words or explanations', () => {
    const s = JSON.stringify(stripInteractive(iv))
    expect(s).not.toContain('correct')
    expect(s).not.toContain('Arduino')
    expect(s).not.toContain('أيوه')
    expect(s).not.toContain('truth')
    expect(stripInteractive(iv).items.find((i) => i.id === 'q1')).toMatchObject({ qtype: 'MCQ', options: [{ id: 'a' }, { id: 'b' }] })
  })
  it('grades every type on the server', () => {
    const q = (id: string) => iv.items.find((i) => i.id === id)!
    expect(gradeItem(q('q1'), 'a')).toMatchObject({ correct: true, points: 2, max: 2 })
    expect(gradeItem(q('q1'), 'b')).toMatchObject({ correct: false, points: 0, rightText: '13' })
    expect(gradeItem(q('q2'), true).correct).toBe(true)
    expect(gradeItem(q('q2'), 'false').correct).toBe(false)
    expect(gradeItem(q('q3'), ' اردوينو ').correct).toBe(true) // alef forms + spaces
    expect(gradeItem(q('q3'), 'arduino').correct).toBe(true)
    expect(gradeItem(q('q3'), 'uno').correct).toBe(false)
    expect(gradeItem(q('q4'), 'كلام')).toMatchObject({ correct: null, max: 0 })
    expect(gradeItem(q('q5'), ['y', 'x']).correct).toBe(true)
    expect(gradeItem(q('q5'), ['x']).correct).toBe(false)
    expect(gradeItem(q('q5'), ['x', 'y', 'z']).correct).toBe(false)
  })
  it('score = right on the FIRST try; done = every required question settled', () => {
    const a = (itemId: string, correct: boolean | null, firstCorrect: boolean) => ({ itemId, correct, firstCorrect, points: 0, maxPoints: 0, tries: 1 })
    let s = summarize(iv, [a('q1', true, false), a('q2', false, false)])
    expect([s.score, s.max, s.completed]).toEqual([0, 7, false])
    s = summarize(iv, [a('q1', true, true), a('q2', false, false), a('q3', true, true), a('q5', true, false)])
    expect([s.score, s.max, s.completed, s.rightFirst]).toEqual([3, 7, true, 2]) // q2 «go on» is settled even when wrong; q4 optional
    expect(summarize(iv, [a('q1', false, false), a('q2', true, true), a('q3', true, true), a('q5', true, true)]).completed).toBe(false) // q1 «try again» still wrong
  })
  it('a jump past a required question that is not settled is blocked', () => {
    expect(blockedJump(iv.items, new Set(), 100)).toEqual({ id: 'q1', at: 30 })
    expect(blockedJump(iv.items, new Set(['q1', 'q2']), 100)).toBeNull()
    expect(blockedJump(iv.items, new Set(['q1', 'q2']), 200)).toEqual({ id: 'q3', at: 120 })
  })
  it('editor checks and time input', () => {
    const bad = parseInteractive({ items: [{ id: 'a', at: 10, qtype: 'MCQ', textAr: 'x', options: [{ id: '1', textAr: 'a' }] }, { id: 'b', at: 20, qtype: 'FILL', textAr: '', onWrong: 'REWIND', rewindTo: 30 }] })!
    const p = checkInteractive(bad).join(' | ')
    expect(p).toContain('2 choices'); expect(p).toContain('right choice'); expect(p).toContain('write the text'); expect(p).toContain('before the question')
    expect(checkInteractive(iv)).toEqual([])
    expect([parseClock('1:30'), parseClock('90'), parseClock('١:٠٥'), parseClock('1:02:03'), parseClock('x')]).toEqual([90, 90, 65, 3723, null])
    expect(normalizeAnswer('إِسْم الـلوحة!')).toBe('اسم اللوحه')
  })
})

describe('item 7: question skills', () => {
  it('each question gives its points (first try, hint keeps part) to its own skills; written answers carry none', async () => {
    const { skillPointsOf, parseInteractive } = await import('@/lib/videos/interactive')
    const iv = parseInteractive({ hintKeepPct: 50, items: [
      { id: 'q1', at: 5, textAr: 'سؤال', qtype: 'TF', truth: true, points: 2, skillIds: ['s1'] },
      { id: 'q2', at: 9, textAr: 'سؤال', qtype: 'TF', truth: false, points: 4, skillIds: ['s2'] },
      { id: 'q3', at: 12, textAr: 'اكتب', qtype: 'SHORT', points: 1 },
    ] })!
    const out = skillPointsOf(iv, [
      { itemId: 'q1', correct: true, firstCorrect: true, points: 2, maxPoints: 2, tries: 1 },
      { itemId: 'q2', correct: true, firstCorrect: true, points: 2, maxPoints: 4, tries: 1, hintUsed: true },
    ])
    expect(out).toEqual([{ itemId: 'q1', skillIds: ['s1'], points: 2, max: 2 }, { itemId: 'q2', skillIds: ['s2'], points: 2, max: 4 }])
  })
})

describe('item 7: «build it on the kit» stop', () => {
  it('a photo is not graded at once (the instructor approves it); it is settled once sent so the video goes on', async () => {
    const { gradeItem, parseInteractive, summarize, hasAnswer } = await import('@/lib/videos/interactive')
    const iv = parseInteractive({ items: [{ id: 'b1', at: 30, textAr: 'ابني الدايرة وصوّرها', qtype: 'BUILD', points: 5 }, { id: 'q1', at: 40, textAr: 'سؤال', qtype: 'TF', truth: true, points: 1 }] })!
    const b = iv.items[0]
    expect(hasAnswer(b, 'photo')).toBe(true)
    expect(gradeItem(b, 'photo')).toMatchObject({ correct: null, points: 0, max: 5 })
    const sent = summarize(iv, [{ itemId: 'b1', correct: null, firstCorrect: false, points: 0, maxPoints: 5, tries: 1 }])
    expect(sent.settledIds).toContain('b1')
    expect(sent).toMatchObject({ score: 0, max: 6 })
    const approved = summarize(iv, [{ itemId: 'b1', correct: true, firstCorrect: true, points: 5, maxPoints: 5, tries: 1 }, { itemId: 'q1', correct: true, firstCorrect: true, points: 1, maxPoints: 1, tries: 1 }])
    expect(approved).toMatchObject({ score: 6, max: 6, completed: true })
  })
})

