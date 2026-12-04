/**
 * Staff overhaul piece ج (owner 4/12) — pure bits of the easier permissions page.
 * A «subject» is a role, a job title or a person, written ROLE:SECRETARY / TITLE:<id> / USER:<id>.
 */
import { z } from 'zod'
import { ACTIONS } from '@/lib/job-titles/rules'

export type Subject = { kind: 'ROLE' | 'TITLE' | 'USER'; id: string }
export function parseSubject(v: string | null | undefined): Subject | null {
  const m = /^(ROLE|TITLE|USER):([A-Za-z0-9_-]{2,40})$/.exec((v ?? '').trim())
  return m ? { kind: m[1] as Subject['kind'], id: m[2] } : null
}
export const subjectKey = (s: Subject) => `${s.kind}:${s.id}`

export const changesSchema = z.object({
  subject: z.string().min(5).max(50),
  changes: z.array(z.object({ resource: z.string().min(2).max(60), action: z.enum(ACTIONS), allowed: z.boolean().nullable() })).min(1).max(600),
})

/** Plain sentences for the owner: «يضيف / يشوف / يعدّل …». */
export const ACTION_VERB_AR: Record<string, string> = { read: 'يشوف', create: 'يضيف', update: 'يعدّل', delete: 'يمسح', approve: 'يوافق', export: 'يصدّر' }
export const ACTION_VERB_EN: Record<string, string> = { read: 'See', create: 'Add', update: 'Edit', delete: 'Delete', approve: 'Approve', export: 'Export' }

/** Before saving: which of these changes give something sensitive (the screen asks first). */
export function riskyGiven(changes: { resource: string; action: string; allowed: boolean | null }[], isRisky: (r: string, a: string) => boolean) {
  return changes.filter((c) => c.allowed === true && isRisky(c.resource, c.action))
}

/** S313 «least access» templates: start a title from the smallest set a job needs, by area. */
export const MINIMUM_TEMPLATES: { key: string; en: string; ar: string; keep: string[] }[] = [
  { key: 'FRONT_DESK', en: 'Front desk minimum', ar: 'الحد الأدنى للاستقبال', keep: ['students', 'guardians', 'admissions', 'attendance', 'waiting_list', 'fee_collection', 'contact_logs', 'crm', 'family_accounts', 'complaints'] },
  { key: 'TEACHING', en: 'Teaching minimum', ar: 'الحد الأدنى للتدريس', keep: ['attendance', 'curriculum', 'results', 'session_reports', 'assignments', 'quizzes', 'students'] },
  { key: 'MONEY', en: 'Money minimum', ar: 'الحد الأدنى للحسابات', keep: ['fees', 'fee_collection', 'expenses', 'refunds', 'wallet', 'treasury', 'cash_count', 'financial_reports'] },
]

/** A template = every action OFF except READ on its parts (the owner turns on more one by one). */
export function templateChanges(keep: string[], resources: string[], current: (r: string, a: string) => boolean) {
  const out: { resource: string; action: (typeof ACTIONS)[number]; allowed: boolean }[] = []
  for (const r of resources) for (const a of ACTIONS) {
    const want = keep.includes(r) && a === 'read' ? current(r, a) : false
    if (want !== current(r, a)) out.push({ resource: r, action: a, allowed: want })
  }
  return out
}
