/**
 * S102 (owner 29/11): how a lesson's content is shown to the student — one under the other (SCROLL), one at a time
 * (STEPS), or in pages the curriculum editor makes (PAGES: a few items together, then the next page).
 * Who decides: the curriculum session (owner / education team / «edit curriculum») → the group may override it (the
 * instructor, unless locked for that instructor (permission lesson_display) or that group) → else by age (young = STEPS).
 * Pure (tests/lesson-display.test.ts).
 */

export type DisplayMode = 'SCROLL' | 'STEPS' | 'PAGES'
export const DISPLAY_MODES: DisplayMode[] = ['SCROLL', 'STEPS', 'PAGES']
export interface SessionDisplay {
  mode: DisplayMode
  /** the next step / page opens only when the items of this one are done */
  stepGate: boolean
  /** PAGES: block id → page number (1…); blocks without a number go on the last page */
  pages: Record<string, number>
}

export function parseDisplay(v: unknown): SessionDisplay | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const mode = DISPLAY_MODES.find((m) => m === o.mode)
  if (!mode) return null
  const pages: Record<string, number> = {}
  if (mode === 'PAGES' && o.pages && typeof o.pages === 'object') {
    for (const [k, n] of Object.entries(o.pages as Record<string, unknown>).slice(0, 300)) {
      const p = Math.round(Number(n))
      if (k.length <= 40 && Number.isFinite(p) && p >= 1 && p <= 100) pages[k] = p
    }
  }
  return { mode, stepGate: o.stepGate === true, pages }
}

export const isDisplayMode = (v: unknown): v is DisplayMode => DISPLAY_MODES.includes(v as DisplayMode)

/** The mode in force + the groups of block ids the student moves through (SCROLL = one group of everything). */
export function resolveDisplay(i: { groupMode: string | null; session: SessionDisplay | null; young: boolean; blockIds: string[] }): { mode: DisplayMode; stepGate: boolean; groups: string[][]; source: 'GROUP' | 'SESSION' | 'AGE' } {
  const source = isDisplayMode(i.groupMode) ? 'GROUP' : i.session ? 'SESSION' : 'AGE'
  const mode: DisplayMode = isDisplayMode(i.groupMode) ? i.groupMode : i.session?.mode ?? (i.young ? 'STEPS' : 'SCROLL')
  const stepGate = i.session?.stepGate ?? false
  if (!i.blockIds.length) return { mode, stepGate, groups: [], source }
  if (mode === 'SCROLL') return { mode, stepGate: false, groups: [i.blockIds], source }
  if (mode === 'STEPS' || !i.session || !Object.keys(i.session.pages).length) return { mode: mode === 'PAGES' ? 'STEPS' : mode, stepGate, groups: i.blockIds.map((b) => [b]), source }
  const last = Math.max(...Object.values(i.session.pages))
  const byPage = new Map<number, string[]>()
  for (const b of i.blockIds) {
    const p = i.session.pages[b] ?? last
    byPage.set(p, [...(byPage.get(p) ?? []), b])
  }
  return { mode, stepGate, groups: [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => ids), source }
}
