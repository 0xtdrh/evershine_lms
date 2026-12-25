/** 2-د (S2782–S2784): when a PARTNER's teacher (nursery / school) may open a session guide. Pure. TechNova's own instructors are never limited. */
import { z } from 'zod'

export interface GuideRule { window: boolean; before: number; after: number; weekFile: boolean }
export interface GuideDay { /** YYYY-MM-DD of the session in this group (null = no date) */ date: string | null; fileOpened: boolean; /** the emergency number was used: YYYY-MM-DD */ emergencyOn: string | null }
export type GuideWhy = 'EARLY' | 'CLOSED' | 'NO_DATE' | 'NEEDS_FILE'
export interface GuideState { open: boolean; why: GuideWhy | null; opensOn: string | null; closesOn: string | null }

export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export function guideState(today: string, r: GuideRule, g: GuideDay): GuideState {
  // the emergency number: that day and the next, whatever the date says (the session was moved, the file was lost…)
  if (g.emergencyOn && today >= g.emergencyOn && today <= addDays(g.emergencyOn, 1)) return { open: true, why: null, opensOn: g.emergencyOn, closesOn: addDays(g.emergencyOn, 1) }
  const opensOn = r.window && g.date ? addDays(g.date, -r.before) : null, closesOn = r.window && g.date ? addDays(g.date, r.after) : null
  const no = (why: GuideWhy): GuideState => ({ open: false, why, opensOn, closesOn })
  if (r.window) {
    if (!g.date) return no('NO_DATE')
    if (today < opensOn!) return no('EARLY')
    if (today > closesOn!) return no('CLOSED')
  }
  if (r.weekFile && !g.fileOpened) return no('NEEDS_FILE')
  return { open: true, why: null, opensOn, closesOn }
}
/** One session taught to several groups: open if any of them is; else the reason that ends soonest. */
export function bestState(states: GuideState[]): GuideState {
  const rank: Record<GuideWhy, number> = { NEEDS_FILE: 0, EARLY: 1, CLOSED: 2, NO_DATE: 3 }
  return states.find((s) => s.open) ?? [...states].sort((a, b) => rank[a.why!] - rank[b.why!] || (a.opensOn ?? '9').localeCompare(b.opensOn ?? '9'))[0] ?? { open: false, why: 'NO_DATE', opensOn: null, closesOn: null }
}

export const CODE = /^WK-[A-HJ-NP-Z2-9]{10}$/
export const EMERGENCY = /^\d{6}$/
/** What a scan or the keyboard gave: the link inside the QR, the code itself, or the six numbers. */
export function readWeekCode(raw: string): string | null {
  const s = raw.trim(), q = /[?&]code=([^&#]+)/.exec(s), c = (q ? decodeURIComponent(q[1]) : s).toUpperCase().replace(/\s/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  return CODE.test(c) || EMERGENCY.test(c) ? c : null
}
export const makeSchema = z.union([
  z.object({ groupId: z.string().min(1).max(40), numbers: z.array(z.number().int().min(1).max(500)).min(1).max(12) }),
  z.object({ groupId: z.string().min(1).max(40), emergency: z.number().int().min(1).max(500), note: z.string().trim().min(3).max(300) }),
])
export const openSchema = z.object({ code: z.string().trim().min(4).max(300) })
