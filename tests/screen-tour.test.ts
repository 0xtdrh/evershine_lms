import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import { SCREENS } from '@/lib/guide/screens'
import { LEGACY_LINKS } from '@/lib/navigation/sections'
import { LATER_MAX, applyTourAct, bubblesFor, cleanTourAct, cleanTourSettings, cleanTourState, guideStep, shortText, showsByItself, tourOnFor } from '@/lib/guide/screen-tour'

const layout = fs.readFileSync(path.join(process.cwd(), 'app/dashboard/layout-client.tsx'), 'utf8')
const old = new Set(LEGACY_LINKS.map((l) => l.href))
const menu = [...new Set([...layout.matchAll(/\{ name: '[^']+',\s*href: '([^'?#]+)/g)].map((m) => m[1]))].filter((h) => h.startsWith('/dashboard/') && !old.has(h) && !['/dashboard/guide', '/dashboard/settings', '/dashboard/grading-config'].includes(h))

describe('S2774 first-visit tour', () => {
  it('every page of the menu says what it is for; every line has a page', () => {
    expect(menu.length).toBeGreaterThan(100)
    expect(menu.filter((h) => !SCREENS[h])).toEqual([])
    expect(Object.keys(SCREENS).filter((h) => !fs.existsSync(path.join(process.cwd(), 'app', h, 'page.tsx')))).toEqual([])
    for (const [h, l] of Object.entries(SCREENS)) for (const x of [l, l.fam].filter(Boolean)) { expect(/[؀-ۿ]/.test(x!.ar) && !/[؀-ۿ]/.test(x!.en), h).toBe(true); expect(x!.ar.length, h).toBeLessThan(140) }
  })
  it('2 to 4 bubbles; what the page does not have is not pointed at; families read their own words', () => {
    const all = bubblesFor({ role: 'ACCOUNTANT', page: '/dashboard/fees', name: 'الفواتير', ar: true, found: { action: 'فاتورة جديدة', attention: true, numbers: true } })
    expect(all.map((b) => b.key).filter((k) => k !== 'how')).toEqual(['intro', 'action', 'attention']); expect(all.length).toBeLessThanOrEqual(4)
    const mum = bubblesFor({ role: 'PARENT', page: '/dashboard/fees', name: 'فواتيري', ar: true, found: {} })
    expect(mum[0].body[1]).toBe(SCREENS['/dashboard/fees'].fam!.ar)
    expect(bubblesFor({ role: 'TEACHER', page: '/dashboard/nope', name: 'x', ar: true, found: {} })).toEqual([])
    expect(bubblesFor({ role: 'TEACHER', page: 'constructor', name: 'x', ar: true, found: {} })).toEqual([])
    expect(bubblesFor({ role: 'SECRETARY', page: '/dashboard/students', name: 'Students', ar: false, found: {} }).every((b) => !/[؀-ۿ]/.test(b.body[0]))).toBe(true)
  })
  it('the guide step is one written for that role', () => {
    expect(guideStep('STUDENT', '/dashboard/treasury')).toBeNull()
    expect(guideStep('SECRETARY', '/dashboard/crm')?.title).toBeTruthy()
    expect(shortText('جملة أولى طويلة شوية علشان تعدي الستين حرف المطلوبين هنا. ' + 'كلام '.repeat(60))).toBe('جملة أولى طويلة شوية علشان تعدي الستين حرف المطلوبين هنا.')
    expect(shortText('كلمة '.repeat(100)).length).toBeLessThanOrEqual(211)
  })
  it('«got it» is for ever, «later» is another day and at most three times, «off» is all of it, «reset» starts again', () => {
    const p = '/dashboard/students'
    let s = cleanTourState(null)
    expect(showsByItself(s, p, '2026-12-26')).toBe(true); expect(showsByItself(s, '/dashboard/unknown', '2026-12-26')).toBe(false)
    s = applyTourAct(s, { act: 'later', page: p }, '2026-12-26')
    expect(showsByItself(s, p, '2026-12-26')).toBe(false); expect(showsByItself(s, p, '2026-12-27')).toBe(true)
    for (let d = 1; d < LATER_MAX; d++) s = applyTourAct(s, { act: 'later', page: p }, `2026-12-2${6 + d}`)
    expect(showsByItself(s, p, '2027-01-10')).toBe(false)
    expect(applyTourAct(applyTourAct(s, { act: 'done', page: p }, 'x'), { act: 'later', page: p }, 'x').pages[p]).toBe('done')
    s = applyTourAct(s, { act: 'off' }, 'x'); expect(showsByItself(s, '/dashboard/groups', 'x')).toBe(false)
    expect(showsByItself(applyTourAct(s, { act: 'reset' }, 'x'), p, 'x')).toBe(true)
  })
  it('only known pages and actions are kept', () => {
    expect(cleanTourAct({ act: 'done', page: '/evil' })).toBeNull(); expect(cleanTourAct({ act: 'done', page: '__proto__' })).toBeNull(); expect(cleanTourAct({ act: 'x' })).toBeNull(); expect(cleanTourAct('done')).toBeNull()
    expect(cleanTourState({ off: 'yes', pages: { '/evil': 'done', '/dashboard/students': 'done', '/dashboard/groups': { later: 'x' } } })).toEqual({ off: false, pages: { '/dashboard/students': 'done' } })
  })
  it('a switch for the team and one for the families, both on at first', () => {
    const s = cleanTourSettings({ families: false })
    expect(tourOnFor(s, 'SECRETARY')).toBe(true); expect(tourOnFor(s, 'PARENT')).toBe(false); expect(tourOnFor(cleanTourSettings(null), 'STUDENT')).toBe(true)
  })
})
