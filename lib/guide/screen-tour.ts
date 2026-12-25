/**
 * S2774 (owner 25/12): the first time a person opens a screen — 2 to 4 short bubbles: what it is for, how (from the user
 * guide), the main button, what needs them. «Got it» = never again; «Later» = another day (three times at most); all of it
 * can be switched off, and «؟» beside the page name opens it again any time. Pure (tests/screen-tour.test.ts).
 */
import { GUIDE, SECTIONS_FOR_ROLE } from './content'
import { screenLine } from './screens'

export const TOUR_KEY = (userId: string) => `tour.seen.${userId}`
export const TOUR_SETTINGS_KEY = 'tour.settings'
export const LATER_MAX = 3
export const MAX_BUBBLES = 4
const FAMILY = ['PARENT', 'GUARDIAN', 'STUDENT']
export const isFamily = (role: string) => FAMILY.includes(role)

export interface TourSettings { staff: boolean; families: boolean }
export const cleanTourSettings = (v: unknown): TourSettings => { const x = (v ?? {}) as Partial<TourSettings>; return { staff: x.staff !== false, families: x.families !== false } }
export const tourOnFor = (s: TourSettings, role: string) => (isFamily(role) ? s.families : s.staff)

/** what a person has seen: page → 'done', or how many times «later» and on which day */
export interface TourState { off: boolean; pages: Record<string, 'done' | { later: number; day: string }> }
export function cleanTourState(v: unknown): TourState {
  const x = (v ?? {}) as { off?: unknown; pages?: Record<string, unknown> }
  const pages: TourState['pages'] = {}
  for (const [k, p] of Object.entries(x.pages && typeof x.pages === 'object' ? x.pages : {})) {
    if (!screenLine(k)) continue
    const o = p as { later?: unknown; day?: unknown } | null
    if (p === 'done') pages[k] = 'done'
    else if (o && typeof o === 'object' && typeof o.later === 'number' && typeof o.day === 'string') pages[k] = { later: o.later, day: o.day }
  }
  return { off: x.off === true, pages }
}
export type TourAct = { act: 'done' | 'later'; page: string } | { act: 'off' } | { act: 'reset' }
/** null = not something we know */
export function cleanTourAct(v: unknown): TourAct | null {
  const x = (v ?? {}) as { act?: unknown; page?: unknown }
  if (x.act === 'off' || x.act === 'reset') return { act: x.act }
  if ((x.act === 'done' || x.act === 'later') && typeof x.page === 'string' && !!screenLine(x.page)) return { act: x.act, page: x.page }
  return null
}
export function applyTourAct(s: TourState, a: TourAct, today: string): TourState {
  if (a.act === 'reset') return { off: false, pages: {} }
  if (a.act === 'off') return { ...s, off: true }
  const before = s.pages[a.page]
  if (a.act === 'done' || before === 'done') return { ...s, pages: { ...s.pages, [a.page]: 'done' } }
  const later = (before?.later ?? 0) + 1
  return { ...s, pages: { ...s.pages, [a.page]: later >= LATER_MAX ? 'done' : { later, day: today } } }
}
export function showsByItself(s: TourState, page: string, today: string): boolean {
  if (s.off || !screenLine(page)) return false
  const p = s.pages[page]
  return p !== 'done' && p?.day !== today
}

/** the first sentences of a guide step, up to about `max` letters, never cut inside a word */
export function shortText(t: string, max = 210): string {
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('؟ '), cut.lastIndexOf('! '))
  return end > 40 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…'
}
const pathOf = (href: string) => href.split(/[?#]/)[0]
/** the guide's own step about this screen, written for this role */
export function guideStep(role: string, page: string): { title: string; body: string } | null {
  const keys = SECTIONS_FOR_ROLE[role] ?? []
  for (const k of [...keys].sort((a, b) => Number(a === 'SETUP') - Number(b === 'SETUP'))) {
    const step = GUIDE.find((g) => g.key === k)?.steps.find((x) => x.href && pathOf(x.href) === page)
    if (step) return { title: step.title, body: shortText(step.body) }
  }
  return null
}

export type BubbleKey = 'intro' | 'how' | 'action' | 'attention' | 'numbers'
export interface Bubble { key: BubbleKey; title: [string, string]; body: [string, string]; target?: string }
/** the parts of our shared page frame a bubble can point at */
export const TARGETS = {
  action: '[data-testid="page-main-action"], [data-testid="page-main-action-phone"]',
  attention: '[data-testid="attention-line"]',
  numbers: '[data-testid="key-numbers"]',
} as const

export function bubblesFor(o: { role: string; page: string; name: string; ar: boolean; found: { action?: string | null; attention?: boolean; numbers?: boolean } }): Bubble[] {
  const line = screenLine(o.page)
  if (!line) return []
  const w = isFamily(o.role) && line.fam ? line.fam : line
  const out: Bubble[] = [{ key: 'intro', title: [o.name, o.name], body: [w.en, w.ar] }]
  // the guide is written in Arabic: an English screen goes without it
  const how = o.ar ? guideStep(o.role, o.page) : null
  if (how) out.push({ key: 'how', title: [how.title, how.title], body: [how.body, how.body] })
  if (o.found.action) out.push({ key: 'action', title: ['Start here', 'ابدأ من هنا'], body: [`«${o.found.action}» is the button you will use most on this page.`, `«${o.found.action}» هو أكتر زرار هتستخدمه في الصفحة دي.`], target: TARGETS.action })
  if (o.found.attention) out.push({ key: 'attention', title: ['Waiting for you', 'مستنيك'], body: ['This line shows what needs you now. Press it and you are there.', 'السطر ده بيقولك إيه اللي محتاجك دلوقتي. دوس عليه يوديك له.'], target: TARGETS.attention })
  else if (o.found.numbers) out.push({ key: 'numbers', title: ['The numbers', 'الأرقام'], body: ['The numbers that matter here. Press one to see who is behind it.', 'أهم الأرقام هنا. دوس على أي رقم تشوف مين وراه.'], target: TARGETS.numbers })
  return out.slice(0, MAX_BUBBLES)
}
