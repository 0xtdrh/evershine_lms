/**
 * 9-ب batch 1 (10/12) — certificates: pure rules (no database). Tests: tests/certificates-batch1.test.ts.
 *
 * - Numbers: TN-CERT-YYYY-NNNNN, the year is the CAIRO year of the issue moment (problem 7).
 * - A re-issue keeps the number and adds «-R<n>» (TN-CERT-2026-00012-R1).
 * - Secret code: 8 letters/digits without look-alikes (0/O, 1/I/L). The QR carries it (`/verify/<number>?c=<code>`).
 *   The number alone shows only «valid / revoked» (problems 1-3); number + code shows the full name and details.
 * - The revoke reason is NEVER public (problem 5).
 */

import { cairoYmd } from '@/lib/dates/cairo'

export const CERT_PREFIX = 'TN-CERT-'
export const certYear = (at: Date = new Date()) => cairoYmd(at).y
export const certPrefixFor = (at: Date = new Date()) => `${CERT_PREFIX}${certYear(at)}-`

/** TN-CERT-2026-00012 (+ -R1, -R2 for re-issues). */
export const CERT_NUMBER_RE = /^TN-CERT-\d{4}-\d{5}(-R\d{1,2})?$/

export function normalizeNumber(raw: string): string {
  return String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40)
}

/** The base number (without -R<n>). */
export const baseNumber = (n: string) => normalizeNumber(n).replace(/-R\d{1,2}$/, '')
export const reissueNumber = (base: string, n: number) => `${baseNumber(base)}-R${n}`

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O, 1/I/L
export const CODE_LENGTH = 8

/** A random secret code; `rand` = bytes source (tests pass their own). */
export function makeVerifyCode(rand: (n: number) => Uint8Array): string {
  const bytes = rand(CODE_LENGTH)
  let out = ''
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_CHARS[bytes[i] % CODE_CHARS.length]
  return out
}

export const normalizeCode = (raw: string | null | undefined) =>
  String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)

export function verifyUrl(base: string, number: string, code: string | null | undefined) {
  const root = base.replace(/\/+$/, '')
  return `${root}/verify/${encodeURIComponent(number)}${code ? `?c=${encodeURIComponent(code)}` : ''}`
}

/** Constant-time compare of two short codes. */
export function sameCode(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizeCode(a), y = normalizeCode(b)
  if (!x || !y || x.length !== y.length) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return diff === 0
}

// ── what the public page may show ────────────────────────────────────────────────────────────────────────────

export type PublicState = 'VALID' | 'REVOKED' | 'REPLACED' | 'EXPIRED'

export interface StoredCert {
  certificateNumber: string
  title: string
  type: string
  issuedDate: Date
  status: string
  isRevealed: boolean
  verifyCode: string | null
  /** set when a newer re-issue replaced this one */
  replacedBy?: string | null
  fullName: string
  courseName: string | null
  levelName?: string | null
}

export interface PublicView {
  certificateNumber: string
  state: PublicState
  valid: boolean
  /** true = the code matched: details below are filled */
  detailed: boolean
  title?: string
  type?: string
  issuedDate?: string
  studentName?: string
  courseName?: string | null
  levelName?: string | null
  replacedBy?: string | null
  /** owner 11/12: an INSTRUCTOR certificate («مدرّب معتمد من TechNova») + until when it is valid */
  holder?: 'STUDENT' | 'STAFF'
  validUntil?: string | null
}

/** Owner 11/12: the public view of an instructor certificate — the same rules (details only with the secret code). */
export function staffPublicView(c: { certificateNumber: string; verifyCode: string; title: string; kind: string; issuedOn: string; validUntil: string | null; status: string; name: string; scopeName: string | null }, code: string | null | undefined, today: string): PublicView {
  const expired = c.status === 'EXPIRED' || (c.status === 'VALID' && !!c.validUntil && c.validUntil < today)
  const state: PublicState = c.status === 'REVOKED' ? 'REVOKED' : expired ? 'EXPIRED' : 'VALID'
  const base: PublicView = { certificateNumber: c.certificateNumber, state, valid: state === 'VALID', detailed: false, holder: 'STAFF' }
  if (!sameCode(code, c.verifyCode)) return base
  return { ...base, detailed: true, title: c.title, type: c.kind, issuedDate: new Date(`${c.issuedOn}T00:00:00Z`).toISOString(), studentName: c.name, courseName: c.scopeName, levelName: null, validUntil: c.validUntil }
}

/**
 * Number only → state only. Number + right code → full details (owner: full name), even before the ceremony
 * (only the holder of the paper / the QR has the code). Revoke reasons never leave the server.
 */
export function publicView(c: StoredCert, code: string | null | undefined): PublicView {
  const state: PublicState = c.status === 'REVOKED' ? (c.replacedBy ? 'REPLACED' : 'REVOKED') : 'VALID'
  const base: PublicView = { certificateNumber: c.certificateNumber, state, valid: state === 'VALID', detailed: false }
  if (state === 'REPLACED') base.replacedBy = c.replacedBy ?? null
  if (!sameCode(code, c.verifyCode)) return base
  return {
    ...base,
    detailed: true,
    title: c.title,
    type: c.type,
    issuedDate: c.issuedDate.toISOString(),
    studentName: c.fullName,
    courseName: c.courseName,
    levelName: c.levelName ?? null,
  }
}

// ── one certificate per student + scope ──────────────────────────────────────────────────────────────────────

export type ScopeKind = 'LEVEL' | 'TRACK' | 'RECORDED' | 'STAR' | 'RESULT' | 'EVENT'
export const scopeKeyOf = (kind: ScopeKind, ...parts: string[]) => `${kind}:${parts.join(':')}`.slice(0, 120)

/** The scope of an old certificate from its remarks / result (used when old rows get a code + scope). */
export function scopeFromOld(c: { remarks: string | null; levelResultId: string | null }): string | null {
  const r = c.remarks ?? ''
  if (r.startsWith('TRACK_GRADUATION:')) return scopeKeyOf('TRACK', r.slice('TRACK_GRADUATION:'.length))
  if (r.startsWith('RECORDED:')) return scopeKeyOf('RECORDED', r.slice('RECORDED:'.length))
  if (r.startsWith('STAR_MONTH:')) return scopeKeyOf('STAR', r.slice('STAR_MONTH:'.length))
  if (r.startsWith('EVENT:')) return scopeKeyOf('EVENT', r.slice('EVENT:'.length))
  if (c.levelResultId) return scopeKeyOf('RESULT', c.levelResultId)
  return null
}

// ── revoke / re-issue rules ──────────────────────────────────────────────────────────────────────────────────

export const REVOKE_REASON_MIN = 5

export type ActionCheck = { ok: boolean; en?: string; ar?: string }

export function canRevoke(c: { status: string }, reason: string): ActionCheck {
  if (c.status === 'REVOKED') return { ok: false, en: 'Already revoked', ar: 'الشهادة ملغية خلاص' }
  if (String(reason ?? '').trim().length < REVOKE_REASON_MIN) return { ok: false, en: 'Write the reason (5 letters or more)', ar: 'اكتب السبب (5 حروف على الأقل)' }
  return { ok: true }
}

/** A re-issue (name corrected, paper damaged): the old one becomes REVOKED (replaced), the new one = number-R<n>. */
export function canReissue(c: { status: string; reissueNo: number }, reason: string): ActionCheck {
  if (c.status === 'REVOKED') return { ok: false, en: 'A revoked certificate cannot be re-issued', ar: 'الشهادة الملغية ماينفعش يتعاد إصدارها' }
  if (c.reissueNo >= 99) return { ok: false, en: 'Too many re-issues', ar: 'اتعاد إصدارها مرات كتير' }
  if (String(reason ?? '').trim().length < REVOKE_REASON_MIN) return { ok: false, en: 'Write the reason (5 letters or more)', ar: 'اكتب السبب (5 حروف على الأقل)' }
  return { ok: true }
}

export const EVENT_KINDS = ['ISSUE', 'REVEAL', 'HIDE', 'PRINT', 'COPY', 'REVOKE', 'REISSUE', 'CODE', 'APPROVE', 'RELEASE', 'HELD', 'FAMILY_PRINT', 'REMIND'] as const
export type CertEventKind = (typeof EVENT_KINDS)[number]

export const EVENT_LABEL: Record<CertEventKind, [string, string]> = {
  ISSUE: ['Issued', 'اتصدرت'],
  REVEAL: ['Revealed', 'اتكشفت'],
  HIDE: ['Hidden again', 'اتخبّت تاني'],
  PRINT: ['Printed', 'اتطبعت'],
  COPY: ['Copy printed', 'اتطبعت نسخة'],
  REVOKE: ['Revoked', 'اتلغت'],
  REISSUE: ['Re-issued', 'اتعاد إصدارها'],
  CODE: ['Secret code added', 'اتضاف الكود السري'],
  APPROVE: ['Approved', 'اتوافق عليها'],
  RELEASE: ['Shown after payment', 'ظهرت بعد الدفع'],
  HELD: ['Waiting', 'مستنية'],
  FAMILY_PRINT: ['Printed by the family', 'ولي الأمر طبعها'],
  REMIND: ['Manager reminded', 'اتفكّر المدير'],
}

// ── the frozen copy ──────────────────────────────────────────────────────────────────────────────────────────

export interface CertSnapshot {
  v: 1
  fullNameEn: string
  fullNameAr: string | null
  courseName: string | null
  levelName: string | null
  trackName: string | null
  campusName: string | null
  issuedOn: string // YYYY-MM-DD Cairo
}

export function fullNameOf(s: { firstName: string; lastName: string; fullNameEn?: string | null }) {
  const en = (s.fullNameEn ?? '').trim()
  return en || `${s.firstName ?? ''} ${s.lastName ?? ''}`.replace(/\s+/g, ' ').trim()
}

/** 9-ب batch 5 (10/12): a workshop / competition / event key from its name + date («robotics day» 2026-12-10 → robotics-day-2026-12-10). */
export function eventKey(name: string, date: string): string {
  const slug = name.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return `${slug || 'event'}-${/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : 'undated'}`
}
