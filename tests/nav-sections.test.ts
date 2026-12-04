import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import {
  buildHubs, cleanNavOrderSetting, HUBS, hubOrder, isKnownItem, LEGACY_ITEMS, LEGACY_LINKS, matchesSearch, MERGES, pushRecent, splitTabs,
} from '@/lib/navigation/sections'
import { NAV_AR } from '@/lib/i18n/nav'

const layout = readFileSync('app/dashboard/layout-client.tsx', 'utf8')
const navItems = [...layout.matchAll(/\{ name: '([^']+)',\s+href: '([^']+)'/g)].map((m) => ({ name: m[1], href: m[2] }))

describe('sidebar sections (screens batch 2)', () => {
  it('every menu item in the layout belongs somewhere and has an Arabic name', () => {
    expect(navItems.length).toBeGreaterThan(60)
    for (const n of navItems) {
      expect(isKnownItem(n.name), `${n.name} has no section`).toBe(true)
      expect(NAV_AR[n.name], `Arabic name for ${n.name}`).toBeTruthy()
    }
  })
  it('8 sections, a page in ONE section only (S314)', () => {
    expect(HUBS.length).toBe(8)
    const all = HUBS.flatMap((h) => h.items)
    expect(all.length).toBe(new Set(all).size)
  })
  it('old screens are out of the menu, and their links match the layout (S317)', () => {
    for (const l of LEGACY_LINKS) {
      const item = navItems.find((n) => n.name === l.name)
      if (item) expect(item.href, l.name).toBe(l.href)
    }
    const items = [{ name: 'Refunds' }, { name: 'Fees' }, { name: 'Exams' }, { name: 'Groups' }]
    expect(buildHubs(items, 'SUPER_ADMIN').map((h) => [h.key, h.items.map((i) => i.name)])).toEqual([['students', ['Groups']], ['money', ['Fees', 'Refunds']]])
    expect(LEGACY_ITEMS.has('Timetable')).toBe(true)
  })
  it('look-alike pages are one tab; the first one the person may open leads (S315)', () => {
    const items = [
      { name: 'Staff Directory', href: '/dashboard/teachers' }, { name: 'All Staff', href: '/dashboard/staff' },
      { name: 'Permissions', href: '/p' }, { name: 'Temporary Permissions', href: '/t' },
      { name: 'Level Results', href: '/dashboard/teacher/level-results' }, { name: 'LMS Results', href: '/dashboard/teacher/level-results' },
    ]
    const hubs = buildHubs(items, 'ADMIN')
    const staff = hubs.find((h) => h.key === 'staff')!
    expect(staff.items.map((i) => i.name)).toEqual(['All Staff'])
    expect(staff.members['All Staff'].map((i) => i.name)).toEqual(['All Staff', 'Staff Directory'])
    const admin = hubs.find((h) => h.key === 'admin')!
    expect(admin.items.map((i) => i.name)).toEqual(['Permissions'])
    expect(admin.members.Permissions.map((i) => i.name)).toEqual(['Permissions', 'Temporary Permissions'])
    const learning = hubs.find((h) => h.key === 'learning')!
    expect(learning.members['Level Results'].length).toBe(1) // the same link once
    for (const m of MERGES) expect(new Set(m.map((n) => HUBS.find((h) => h.items.includes(n))?.key)).size, m.join()).toBe(1)
  })
  it('at most 8 tabs; the open page always shows', () => {
    const items = Array.from({ length: 12 }, (_, i) => `p${i}`)
    expect(splitTabs(items, 'p1')).toEqual({ shown: items.slice(0, 8), more: items.slice(8) })
    const far = splitTabs(items, 'p10')
    expect(far.shown).toEqual([...items.slice(0, 7), 'p10'])
    expect(far.more).toEqual(['p7', 'p8', 'p9', 'p11'])
    expect(splitTabs(['a', 'b'], 'b')).toEqual({ shown: ['a', 'b'], more: [] })
  })
  it('section order: job title > role > usual; home first (S316)', () => {
    expect(hubOrder('ACCOUNTANT', null).slice(0, 2)).toEqual(['home', 'money'])
    expect(hubOrder('ADMIN', null)).toEqual(HUBS.map((h) => h.key))
    const setting = cleanNavOrderSetting({ titles: { t1: ['communication', 'bad', 'home', 'communication'], t2: 'x' } })
    expect(setting).toEqual({ titles: { t1: ['communication', 'home'] } })
    expect(hubOrder('SECRETARY', 't1', setting).slice(0, 2)).toEqual(['home', 'communication'])
    expect(hubOrder('SECRETARY', 'other', setting).slice(0, 3)).toEqual(['home', 'students', 'admissions'])
    expect(hubOrder('SECRETARY', 't1', setting).length).toBe(8)
    const hubs = buildHubs([{ name: 'Fees' }, { name: 'Students' }], 'ACCOUNTANT', hubOrder('ACCOUNTANT', null))
    expect(hubs.map((h) => h.key)).toEqual(['money', 'students'])
  })
  it('last opened pages: newest first, 5, no repeats', () => {
    expect(pushRecent(['a', 'b', 'c', 'd', 'e'], 'c')).toEqual(['c', 'a', 'b', 'd', 'e'])
    expect(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['f', 'a', 'b', 'c', 'd'])
  })
  it('search matches English or Arabic', () => {
    expect(matchesSearch('wallet', 'Wallet & Top-ups', 'المحفظة والشحن')).toBe(true)
    expect(matchesSearch('محفظه', 'Wallet & Top-ups', 'المحفظة والشحن')).toBe(true)
    expect(matchesSearch('xyz', 'Groups', 'المجموعات')).toBe(false)
  })
})
