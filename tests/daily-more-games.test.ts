import { describe, expect, it } from 'vitest'
import { dataSchemaOf, grade, makeRound, type Template } from '@/lib/daily/rules'
import { gameFlag, trialLeft } from '@/lib/daily/review-rules'
import { checkMedia, sniffAudio } from '@/lib/daily/media-rules'
import { EMPTY, TEMPLATE_INFO, addSymbol, dataOf, textOf } from '@/components/daily/maker/form'

const seeds = Array.from({ length: 40 }, (_, i) => `s${i}`)
const form = (template: Template, text = TEMPLATE_INFO[template].example) => ({ ...EMPTY, template, text })

describe('S1913: the five newer templates', () => {
  it('every example of the tool is a good game, and goes back to the same text', () => {
    for (const t of ['ORDER', 'PATTERN', 'ODD_ONE', 'MEMORY', 'SORT', 'CIPHER', 'BALANCE', 'DIFF'] as Template[]) {
      const data = dataOf(form(t))
      expect(dataSchemaOf(t).safeParse(data).success, t).toBe(true)
      expect(dataOf(form(t, textOf(t, data as never))), t).toEqual(data)
    }
  })
  it('the right answer always passes and nothing of the key is in the round', () => {
    for (const t of ['SORT', 'CIPHER', 'BALANCE', 'DIFF'] as Template[]) for (const d of [1, 2, 3, 4, 5]) for (const s of seeds) {
      const { round, key } = makeRound(t, dataOf(form(t)), d, s)
      expect(grade(round, key, key.answer).correct, `${t} ${d} ${s}`).toBe(true)
      expect(grade(round, key, null).correct).toBe(false)
      expect(grade(round, key, []).correct).toBe(false)
      expect(round).not.toHaveProperty('answer')
    }
  })
  it('SORT: every box gets something; nulls are not box 0; half right gets half the score', () => {
    const { round, key } = makeRound('SORT', dataOf(form('SORT')), 1, 'x')
    if (round.template !== 'SORT') throw new Error()
    const right = key.answer as number[]
    expect(new Set(right).size).toBe(2)
    expect(grade(round, key, right.map(() => null)).score).toBe(0)
    expect(grade(round, key, right.map((v, i) => (i ? v : 1 - v))).score).toBe(right.length - 1)
    expect(dataSchemaOf('SORT').safeParse(dataOf(form('SORT', 'أ ; 🐱\nب ; 🐱'))).success).toBe(false)
  })
  it('CIPHER: every letter of the word can be typed, the signs are different, one hidden letter at most', () => {
    for (const s of seeds) for (const d of [1, 5]) {
      const { round, key } = makeRound('CIPHER', { words: [{ word: 'مستشفيات', hint: { ar: 'مكان', en: '' } }] }, d, s)
      if (round.template !== 'CIPHER') throw new Error()
      for (const l of key.answer as string[]) expect(round.letters).toContain(l)
      expect(new Set(round.table.map((x) => x.sign)).size).toBe(round.table.length)
      expect(round.table.filter((x) => x.letter === null).length).toBe(d >= 4 ? 1 : 0)
      expect(round.code.map((c) => round.table.find((x) => x.sign === c)?.letter ?? '?').filter((x) => x === '?').length).toBeLessThanOrEqual(d >= 4 ? 3 : 0)
    }
    const en = makeRound('CIPHER', { words: [{ word: 'led', hint: { ar: 'نور', en: '' } }] }, 1, 'e')
    expect(grade(en.round, en.key, ['l', 'e', 'd']).correct).toBe(true)
  })
  it('BALANCE: the right number is one of different options, all positive', () => {
    for (const s of seeds) for (const d of [1, 2, 3, 4, 5]) {
      const { round, key } = makeRound('BALANCE', {}, d, s)
      if (round.template !== 'BALANCE') throw new Error()
      expect(round.options).toContain(key.answer); expect(new Set(round.options).size).toBe(round.options.length); expect(Math.min(...round.options)).toBeGreaterThan(0)
      expect(round.options.length).toBeGreaterThanOrEqual(3)
    }
  })
  it('DIFF: the two pictures differ exactly there; tapping everything does not win', () => {
    for (const s of seeds) {
      const { round, key } = makeRound('DIFF', {}, 3, s)
      if (round.template !== 'DIFF') throw new Error()
      expect(round.left.map((x, i) => (x === round.right[i] ? -1 : i)).filter((i) => i >= 0)).toEqual(key.answer)
      expect(grade(round, key, round.left.map((_, i) => i))).toMatchObject({ correct: false, score: 0 })
    }
  })
  it('ROBOT: the program is run on the server; an arena without a goal is refused', () => {
    const { round, key } = makeRound('ROBOT', { arena: { cells: { '2,0': 'GOAL' } } }, 2, 'r')
    expect(grade(round, key, JSON.stringify([{ op: 'F' }, { op: 'F' }])).correct).toBe(true)
    expect(grade(round, key, JSON.stringify([{ op: 'F' }])).correct).toBe(false)
    expect(grade(round, key, '{bad').correct).toBe(false)
    expect(dataSchemaOf('ROBOT').safeParse({ arena: {} }).success).toBe(false)
  })
})

describe('S1917: pictures and voices', () => {
  it('a library picture is a symbol; other long words are not', () => {
    expect(dataSchemaOf('DIFF').safeParse({ symbols: ['🌳', '🏠', '🚗', 'img:cmabc12345678'] }).success).toBe(true)
    expect(dataSchemaOf('DIFF').safeParse({ symbols: ['🌳', '🏠', '🚗', 'img:../../x'] }).success).toBe(false)
    expect(dataSchemaOf('DIFF').safeParse({ symbols: ['🌳', '🏠', '🚗', 'https://x.com/a.png'] }).success).toBe(false)
  })
  it('chosen icons are written the way the template is written', () => {
    expect(addSymbol('PATTERN', '🔴 ', '🔵')).toBe('🔴 🔵')
    expect(addSymbol('SORT', 'أكل ;', '🍎')).toBe('أكل ; 🍎')
    expect(addSymbol('SORT', 'أكل ; 🍎', '🍌')).toBe('أكل ; 🍎, 🍌')
  })
  it('the kind comes from the bytes, never from the name', () => {
    const b = (...x: (number | string)[]) => Uint8Array.from([...x.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])), ...Array(20).fill(0)])
    expect(sniffAudio(b(0x1a, 0x45, 0xdf, 0xa3))).toBe('audio/webm')
    expect(sniffAudio(b(0, 0, 0, 0x20, 'ftypM4A '))).toBe('audio/mp4')
    expect(checkMedia('IMAGE', b('<svg onload=alert(1)>')).ok).toBe(false)
    expect(checkMedia('VOICE', b('<html>')).ok).toBe(false)
    expect(checkMedia('IMAGE', new Uint8Array(2_000_000)).ok).toBe(false)
  })
})

describe('S1924 / S1921: after it is made', () => {
  const n = (opened: number, played: number, solved: number) => ({ opened, played, solved, avgSeconds: 30 })
  it('says «too hard» / «left» only after enough children', () => {
    expect(gameFlag(n(10, 10, 0))).toBeNull()
    expect(gameFlag(n(25, 20, 5))).toBe('TOO_HARD')
    expect(gameFlag(n(25, 20, 6))).toBeNull()
    expect(gameFlag(n(30, 15, 10))).toBe('LEFT')
    expect(gameFlag(n(20, 20, 20))).toBe('TOO_EASY')
    expect(gameFlag(n(0, 40, 20))).toBeNull() // plays from before openings were counted
  })
  it('the trial is a switch', () => {
    expect(trialLeft({ on: false, children: 5 }, 0)).toBe(0)
    expect(trialLeft({ on: true, children: 5 }, 3)).toBe(2)
    expect(trialLeft({ on: true, children: 5 }, 9)).toBe(0)
  })
})
