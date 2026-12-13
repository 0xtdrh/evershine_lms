/** The family booking journey (owner 13/12): two tests as one, the track by age, the ready drafts. */
import { describe, expect, it } from 'vitest'
import { ageFits, courseByAge, pickLevelTest, startAt, trackIs } from '@/lib/tests/pair'
import { NOVA_DRAFTS } from '@/lib/tests/nova-drafts'
import { checkTest, levelOutcome, levelState, nextLevelQuestion, outcomeSchema, questionSchema, scoreTrack, settingsSchema } from '@/lib/tests/rules'
import { novaPage, pageIsEmpty } from '@/lib/site/nova-pages'
import { pageSchema } from '@/lib/site/course-page'

const any = { minAge: null, maxAge: null }
const row = (slug: string, o: { courseSlug?: string; levelId?: string }[], settings: { minAge: number | null; maxAge: number | null } = any) => ({ slug, settings, outcomes: o.map((x) => ({ courseSlug: x.courseSlug ?? null, levelId: x.levelId ?? null })) })

describe('part 2 of the test', () => {
  const course = { slug: 'builders', levelIds: ['b1', 'b2'] }
  it('is the level test of the course part 1 pointed to', () => {
    const tests = [row('general', [{}]), row('engineer', [{ courseSlug: 'engineer' }]), row('builders-level', [{ levelId: 'b1' }, { levelId: 'b2' }])]
    expect(pickLevelTest(tests, course, 9)).toBe('builders-level')
  })
  it('falls back to a general one, never to the test of another course', () => {
    expect(pickLevelTest([row('engineer', [{ courseSlug: 'engineer' }]), row('general', [{}])], course, 9)).toBe('general')
    expect(pickLevelTest([row('engineer', [{ courseSlug: 'engineer' }])], course, 9)).toBeNull()
  })
  it('respects the ages of the test', () => {
    expect(pickLevelTest([row('b', [{ levelId: 'b1' }], { minAge: 12, maxAge: null })], course, 9)).toBeNull()
    expect(ageFits({ minAge: 8, maxAge: 10 }, null)).toBe(true)
  })
  it('says the level the child starts at inside the course', () => {
    expect(startAt('b2', course.levelIds)).toBe(2)
    expect(startAt('other', course.levelIds)).toBeNull()
  })
})

describe('the track by age', () => {
  const rows = [{ slug: 'explorer', minAge: 4, maxAge: 7 }, { slug: 'builders', minAge: 8, maxAge: 10 }, { slug: 'career', minAge: null, maxAge: null }]
  it('is the one made for this age; no age or no match = none', () => {
    expect(courseByAge(rows, 9)).toBe('builders')
    expect(courseByAge(rows, 7)).toBe('explorer')
    expect(courseByAge(rows, 30)).toBeNull()
    expect(courseByAge(rows, null)).toBeNull()
  })
  it('a track is known by the start of its name', () => {
    expect(trackIs('Nova Builders', 'novabuilder')).toBe(true)
    expect(trackIs('NovaProfessional', 'novapro')).toBe(true)
    expect(trackIs('NovaCareer', 'novapro')).toBe(false)
  })
})

describe('the ready drafts', () => {
  for (const [key, d] of Object.entries(NOVA_DRAFTS)) {
    it(`${key}: can be published as it is`, () => {
      expect(checkTest(d.kind, d.questions, d.outcomes)).toEqual([])
      expect(() => { d.questions.forEach((q) => questionSchema.parse(q)); d.outcomes.forEach((o) => outcomeSchema.parse(o)); settingsSchema.parse(d.settings) }).not.toThrow()
      expect(new Set(d.questions.map((q) => q.id)).size).toBe(d.questions.length)
    })
    if (d.kind === 'LEVEL') {
      const s = settingsSchema.parse(d.settings)
      const play = (right: (level: number) => boolean) => {
        const answers: Record<string, string> = {}
        for (let i = 0; i < 20; i++) {
          const q = nextLevelQuestion(d.questions, s, answers, d.questions.map((x) => x.id))
          if (!q) break
          answers[q.id] = q.options.find((o) => o.correct === right(q.level))!.id
        }
        return levelOutcome(d.outcomes, d.questions, levelState(d.questions, s, answers, d.questions.map((x) => x.id)).passedLevel)?.key
      }
      it(`${key}: all wrong starts at level 1, all right at the highest, one part right at level 2`, () => {
        expect(d.levels).toHaveLength(d.outcomes.length)
        expect(play(() => false)).toBe('l1')
        expect(play((l) => l === 0)).toBe('l2')
        expect(play(() => true)).toBe(`l${d.outcomes.length}`)
      })
    }
  }
  it('every result of the track test can be reached', () => {
    const d = NOVA_DRAFTS.path
    for (const o of d.outcomes) {
      const answers = Object.fromEntries(d.questions.map((q) => [q.id, [...q.options].sort((a, b) => (b.points[o.key] ?? 0) - (a.points[o.key] ?? 0))[0].id]))
      expect(scoreTrack(d.questions, d.outcomes, answers).outcome?.key).toBe(o.key)
    }
  })
  it('a page draft fits the page rules, keeps the controls and puts one project on each level', () => {
    const empty = pageSchema.parse({ control: { badge: 'NEW' } })
    expect(pageIsEmpty(empty)).toBe(true)
    for (const name of ['NovaExplorer', 'NovaBuilders', 'NovaEngineer', 'NovaProfessional']) {
      const p = novaPage(name, ['a', 'b', 'c', 'd', 'e', 'f'], empty)!
      expect(() => pageSchema.parse(p)).not.toThrow()
      expect(p.sections.levelProjects?.items).toHaveLength(6)
      expect(p.control.badge).toBe('NEW')
      expect(pageIsEmpty(p)).toBe(false)
    }
    expect(novaPage('NovaCareer', [], empty)).toBeNull()
  })
})
