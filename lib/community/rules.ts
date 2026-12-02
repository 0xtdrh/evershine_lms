/**
 * S144 «Safe community» (owner 2/12) — pure rules. Safety first:
 *  - three kinds of community: the whole company, each track, each place (branch / partner)
 *  - no private messages at all, no faces (projects only), a child is shown as first name + first letter
 *  - everything a child writes waits for an instructor (projects, questions, replies); staff posts go out at once
 *  - written replies only under questions (owner: «the instructor or a classmate answers»); elsewhere ready-made
 *    encouragement only (👏 🚀 💡 ⭐)
 *  - no phone numbers, e-mails or @accounts in a child's text; links only to known project sites
 *  - a «no marketing» child never posts to the whole-company community
 *  - a parent can close the community for a child (no approval needed first)
 * Tests: tests/community-rules.test.ts.
 */

export const SCOPE_TYPES = ['COMPANY', 'TRACK', 'PLACE'] as const
export type ScopeType = (typeof SCOPE_TYPES)[number]
export const POST_KINDS = ['PROJECT', 'QUESTION', 'ENTRY'] as const
export type PostKind = (typeof POST_KINDS)[number]
export const REACTIONS = ['👏', '🚀', '💡', '⭐'] as const

export interface CommunitySettings {
  enabled: boolean
  /** a child's reply under a question waits for an instructor (owner 2/12: provisional — for safety) */
  repliesNeedApproval: boolean
  /** most posts (projects + questions + entries) a child can send in a day */
  postsPerDay: number
  repliesPerDay: number
}
export const COMMUNITY_DEFAULTS: CommunitySettings = { enabled: true, repliesNeedApproval: true, postsPerDay: 5, repliesPerDay: 20 }
const int = (v: unknown, d: number, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : d }
export function mergeCommunitySettings(raw: unknown): CommunitySettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CommunitySettings>
  return {
    enabled: r.enabled !== false,
    repliesNeedApproval: r.repliesNeedApproval !== false,
    postsPerDay: int(r.postsPerDay, COMMUNITY_DEFAULTS.postsPerDay, 50),
    repliesPerDay: int(r.repliesPerDay, COMMUNITY_DEFAULTS.repliesPerDay, 200),
  }
}

export interface Scope { type: ScopeType; id: string | null }
export const scopeKey = (s: Scope) => (s.type === 'COMPANY' ? 'COMPANY' : `${s.type}:${s.id}`)
export function parseScope(key: string | null | undefined): Scope | null {
  if (!key) return null
  if (key === 'COMPANY') return { type: 'COMPANY', id: null }
  const m = /^(TRACK|PLACE):([A-Za-z0-9_-]{1,40})$/.exec(key)
  return m ? { type: m[1] as ScopeType, id: m[2] } : null
}

/** The communities a child belongs to: the company, the child's place, and the tracks of the groups the child learns in. */
export function scopesOf(student: { campusId: string | null; trackIds: string[] }): Scope[] {
  return [
    { type: 'COMPANY', id: null },
    ...(student.campusId ? [{ type: 'PLACE' as const, id: student.campusId }] : []),
    ...[...new Set(student.trackIds)].map((id) => ({ type: 'TRACK' as const, id })),
  ]
}
export const inScopes = (scopes: Scope[], s: Scope) => scopes.some((x) => scopeKey(x) === scopeKey(s))

/** «Yassin M.» — never the full name. */
export function displayName(first: string, last?: string | null) {
  const f = (first ?? '').trim().split(/\s+/)[0] || '—'
  const l = (last ?? '').trim()
  return l ? `${f} ${l[0].toUpperCase()}.` : f
}

/** Sites a child may link a project from (no chat / social sites). */
export const PROJECT_HOSTS = [
  'scratch.mit.edu', 'makecode.microbit.org', 'makecode.com', 'arcade.makecode.com', 'github.com', 'gist.github.com',
  'ai2.appinventor.mit.edu', 'gallery.appinventor.mit.edu', 'snap.berkeley.edu', 'tinkercad.com', 'wokwi.com', 'studio.code.org', 'code.org',
]
export function linkAllowed(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    const h = u.hostname.toLowerCase().replace(/^www\./, '')
    return PROJECT_HOSTS.some((x) => h === x || h.endsWith(`.${x}`))
  } catch { return false }
}

const AR_DIGITS = /[٠-٩]/g
/** Problems in what a child wrote: contact details or a link (links only in the project link field). */
export function textProblems(text: string): string[] {
  const t = (text ?? '').replace(AR_DIGITS, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const out: string[] = []
  if (/(?:\d[\s.-]?){8,}/.test(t)) out.push('PHONE')
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t)) out.push('EMAIL')
  else if (/(^|\s)@[a-z0-9_.]{3,}/i.test(t)) out.push('ACCOUNT')
  const noMail = t.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, ' ')
  if (/(https?:\/\/|www\.)\S+/i.test(noMail) || /\b[a-z0-9-]+\.(com|net|org|io|me|ly|gg)\b/i.test(noMail)) out.push('LINK')
  return out
}
export const PROBLEM_TEXT: Record<string, [string, string]> = {
  PHONE: ['No phone numbers, please — the community is for projects and questions.', 'من غير أرقام تليفونات — المجتمع للمشاريع والأسئلة.'],
  EMAIL: ['No e-mail addresses, please.', 'من غير إيميلات.'],
  ACCOUNT: ['No accounts from other apps, please.', 'من غير حسابات من تطبيقات تانية.'],
  LINK: ['Put a project link in the «project link» box only (Scratch, MakeCode, Tinkercad…).', 'لينك المشروع يتحط في خانة «لينك المشروع» بس (Scratch, MakeCode, Tinkercad…).'],
}

/** Does it wait for an instructor? Everything a child writes does; replies only while the setting says so. Staff never. */
export function needsReview(what: 'POST' | 'REPLY', byStaff: boolean, s: CommunitySettings) {
  if (byStaff) return false
  return what === 'POST' ? true : s.repliesNeedApproval
}

/** Where may this child post? A «no marketing» child never in the whole-company community; a challenge entry where the challenge is. */
export function mayPostTo(child: { noMarketing: boolean; scopes: Scope[] }, scope: Scope): boolean {
  if (child.noMarketing && scope.type === 'COMPANY') return false
  return inScopes(child.scopes, scope)
}

/** A challenge takes entries between its dates while OPEN. */
export const challengeOpen = (c: { status: string; startsAt: Date; endsAt: Date }, now: Date) => c.status === 'OPEN' && c.startsAt <= now && now < c.endsAt

/** Only replies under questions (owner: the instructor or a classmate answers); projects / entries get reactions only. */
export const repliesAllowed = (kind: string) => kind === 'QUESTION'
