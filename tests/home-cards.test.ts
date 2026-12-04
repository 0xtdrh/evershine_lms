import { describe, expect, it } from 'vitest'
import { arrangeHome, cleanHomePref, HOME_CARDS, homeEditorList, isHomeCard, roleHome, ROLE_HOME } from '@/lib/home/cards'

describe('home per role + own order (S329 / S330)', () => {
  it('each role starts with its own first card', () => {
    expect(roleHome('TEACHER')[0]).toBe('sessions')
    expect(roleHome('SECRETARY').slice(0, 2)).toEqual(['tasks', 'sessions'])
    expect(roleHome('ACCOUNTANT').slice(0, 2)).toEqual(['tasks', 'money'])
    expect(roleHome('BRANCH_MANAGER')).toContain('complaints')
    expect(roleHome('MARKETING')[0]).toBe('tasks')
    for (const list of Object.values(ROLE_HOME)) {
      expect(new Set(list).size).toBe(list.length)
      for (const k of list) expect(isHomeCard(k)).toBe(true)
    }
    for (const k of Object.keys(HOME_CARDS)) expect(HOME_CARDS[k as keyof typeof HOME_CARDS].ar).toBeTruthy()
  })
  it('the person’s order first, new cards still show, hidden ones go', () => {
    const d = roleHome('SECRETARY')
    expect(arrangeHome(d, null)).toEqual(d)
    const got = arrangeHome(d, { order: ['activity', 'quick', 'money'], hidden: ['app'] })
    expect(got.slice(0, 2)).toEqual(['activity', 'quick']) // money is not a secretary card: ignored
    expect(got).not.toContain('app')
    expect(got).not.toContain('money')
    expect(got.length).toBe(d.length - 1)
  })
  it('cleans what the browser sends', () => {
    expect(cleanHomePref({ order: ['tasks', 'tasks', 'nope', 3, 'quick'], hidden: 'x' })).toEqual({ order: ['tasks', 'quick'], hidden: [] })
    expect(cleanHomePref(null)).toBeNull()
    expect(cleanHomePref({ order: ['__proto__', 'toString'] })).toEqual({ order: [], hidden: [] })
  })
  it('the arrange sheet lists every card, hidden ones marked', () => {
    const d = roleHome('TEACHER')
    const list = homeEditorList(d, { order: ['links'], hidden: ['ratings'] })
    expect(list.length).toBe(d.length)
    expect(list[0]).toEqual({ key: 'links', hidden: false })
    expect(list.find((c) => c.key === 'ratings')?.hidden).toBe(true)
  })
})
