/** S547 — the incident log, pure rules (what may be written, who is told, when it may close). Engine: ./engine.ts. Design: docs/design-incidents.md. */
import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

export const KINDS = ['INJURY', 'BEHAVIOUR', 'BROKEN', 'LATE_PICKUP', 'OTHER'] as const
export type Kind = (typeof KINDS)[number]
export const KIND_TEXT: Record<Kind, { en: string; ar: string; icon: string }> = {
  INJURY: { en: 'Injury', ar: 'إصابة', icon: '🩹' }, BEHAVIOUR: { en: 'Behaviour', ar: 'سلوك', icon: '💬' }, BROKEN: { en: 'Something broken', ar: 'حاجة اتكسرت', icon: '🔧' },
  LATE_PICKUP: { en: 'Late pick-up', ar: 'استلام متأخر', icon: '⏰' }, OTHER: { en: 'Something else', ar: 'حاجة تانية', icon: '📝' },
}
export const SEVERITIES = ['LIGHT', 'MEDIUM', 'SERIOUS'] as const
export type Severity = (typeof SEVERITIES)[number]
export const SEVERITY_TEXT: Record<Severity, { en: string; ar: string }> = { LIGHT: { en: 'Light', ar: 'بسيطة' }, MEDIUM: { en: 'Medium', ar: 'متوسطة' }, SERIOUS: { en: 'Serious', ar: 'خطيرة' } }
export type State = 'OPEN' | 'FOLLOW_UP' | 'CLOSED'
export const STATE_TEXT: Record<State, { en: string; ar: string }> = { OPEN: { en: 'New', ar: 'جديدة' }, FOLLOW_UP: { en: 'Following up', ar: 'بنتابعها' }, CLOSED: { en: 'Closed', ar: 'اتقفلت' } }
export const TOLD = ['APP', 'CALL', 'WHATSAPP', 'IN_PERSON'] as const
export type Told = (typeof TOLD)[number]
export const TOLD_TEXT: Record<Told, { en: string; ar: string }> = { APP: { en: 'Message in the app', ar: 'رسالة في التطبيق' }, CALL: { en: 'Phone call', ar: 'مكالمة' }, WHATSAPP: { en: 'WhatsApp', ar: 'واتساب' }, IN_PERSON: { en: 'Face to face', ar: 'وش لوش' } }

const day = realDay()
export const reportSchema = z.object({
  kind: z.enum(KINDS), severity: z.enum(SEVERITIES).default('LIGHT'),
  classSectionId: z.string().max(40).nullish(), campusId: z.string().max(40).nullish(),
  date: day, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  whereText: z.string().trim().max(120).nullish(),
  text: z.string().trim().min(5, 'Write what happened · اكتب اللي حصل').max(2000),
  witnesses: z.string().trim().max(300).nullish(), action: z.string().trim().max(1000).nullish(), thing: z.string().trim().max(200).nullish(),
  studentIds: z.array(z.string().max(40)).max(20).default([]),
  /** the writer told the families himself, face to face */
  toldInPerson: z.boolean().default(false),
  clientKey: z.string().min(8).max(60).nullish(),
}).superRefine((v, c) => {
  if (!v.classSectionId && !v.campusId) c.addIssue({ code: 'custom', path: ['campusId'], message: 'Choose the group or the place · اختار الجروب أو المكان' })
  if (v.kind === 'BROKEN' && !v.thing) c.addIssue({ code: 'custom', path: ['thing'], message: 'What broke? · إيه اللي اتكسر؟' })
  if (v.toldInPerson && !v.studentIds.length) c.addIssue({ code: 'custom', path: ['studentIds'], message: 'Choose the child · اختار الطفل' })
})
export type Report = z.infer<typeof reportSchema>

/** What was saved, as it was first written (a manager may have changed the degree or told the family since). */
export interface Saved { kind: string; severity: string; classSectionId: string | null; campusId: string; happenedAt: Date; whereText: string | null; text: string; witnesses: string | null; action: string | null; thing: string | null; createdAt: Date; students: { studentId: string }[]; notes: { kind: string; text: string | null; createdAt: Date }[] }
/** Night 25/12: the same tap again brings the same words; other words with the same key are NOT the same report (a corrected degree was lost). */
export function sameReport(v: Report, at: Date, s: Saved): boolean {
  const first = s.notes.map((n) => /^SEVERITY:(\w+)>\w+$/.exec(n.text ?? '')?.[1]).find(Boolean) ?? s.severity
  const told = s.notes.some((n) => n.kind === 'FAMILY_TOLD' && n.text === 'IN_PERSON' && Math.abs(n.createdAt.getTime() - s.createdAt.getTime()) < 1000)
  const kids = (ids: string[]) => [...new Set(ids)].sort().join()
  return v.kind === s.kind && v.severity === first && at.getTime() === s.happenedAt.getTime() && v.toldInPerson === told
    && (v.classSectionId ? v.classSectionId === s.classSectionId : !s.classSectionId && v.campusId === s.campusId)
    && (['whereText', 'text', 'witnesses', 'action', 'thing'] as const).every((k) => (v[k] || null) === (s[k] || null))
    && kids(v.studentIds) === kids(s.students.map((x) => x.studentId))
}

export const MAX_DAYS_BACK = 30
/** not in the future (5 minutes for a slow phone clock), not older than a month */
export function timeProblem(at: Date, now: Date): 'FUTURE' | 'OLD' | null {
  if (at.getTime() > now.getTime() + 5 * 60_000) return 'FUTURE'
  return now.getTime() - at.getTime() > MAX_DAYS_BACK * 86_400_000 ? 'OLD' : null
}

export const actSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('NOTE'), text: z.string().trim().min(2).max(1000) }),
  z.object({ action: z.literal('TOLD'), studentId: z.string().max(40), how: z.enum(TOLD), text: z.string().trim().max(600).nullish() }),
  z.object({ action: z.literal('PARTNER'), text: z.string().trim().min(5).max(600) }),
  z.object({ action: z.literal('FOLLOW'), date: day, ownerId: z.string().max(40).nullish(), text: z.string().trim().max(1000).nullish() }),
  z.object({ action: z.literal('SEVERITY'), severity: z.enum(SEVERITIES) }),
  z.object({ action: z.literal('CLOSE'), text: z.string().trim().min(3).max(1000) }),
  z.object({ action: z.literal('REOPEN'), text: z.string().trim().min(3).max(1000) }),
])
export type Act = z.infer<typeof actSchema>

/** letters only, the look-alike Arabic letters joined, so «أحمد» is found in «احمد» */
const plain = (s: string) => s.toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
/** the words of a text with their places; «عبد الرحمن» is one word, as in «عبدالرحمن» */
function words(s: string) {
  const w = [...s.matchAll(/[\p{L}\p{M}\p{N}ـ]+/gu)].map((m) => ({ t: plain(m[0]), from: m.index, to: m.index + m[0].length }))
  return w.flatMap((x, i) => {
    if (i && /^(و|ل|ب|ول|وب)?عبد$/.test(w[i - 1].t) && x.t.startsWith('ال')) return []
    const next = w[i + 1]
    return /^(و|ل|ب|ول|وب)?عبد$/.test(x.t) && next?.t.startsWith('ال') ? [{ t: x.t + next.t, from: x.from, to: next.to }] : [x]
  })
}
const placesOf = (text: string, name: string) => {
  const x = words(name)[0]?.t
  if (!x || x.length < 2) return []
  const forms = /^[\u0600-\u06ff]/.test(x) ? [x, `و${x}`, `ل${x}`, `ب${x}`, `ول${x}`, `وب${x}`] : [x]
  return words(text).filter((w) => forms.includes(w.t))
}
/** The first name written in a text that must not be there («وأحمد», «لأحمد» count too). */
export const nameInside = (text: string, names: string[]): string | null => names.find((n) => placesOf(text, n).length) ?? null
/** The same names taken out, however they were written (S2755: «احمد» stayed in the file for a child called «أحمد»). */
export const withoutNames = (text: string, names: string[]) => names.reduce((t, n) => placesOf(t, n).reverse().reduce((x, w) => `${x.slice(0, w.from)}…${x.slice(w.to)}`, t), text)

export type CloseProblem = 'TELL_FAMILY'
/** An injury never closes before the family of every child in it knows. */
export const closeProblem = (i: { kind: string; students: { toldHow: string | null }[] }): CloseProblem | null => (i.kind === 'INJURY' && i.students.some((s) => !s.toldHow) ? 'TELL_FAMILY' : null)

/** Needs somebody now: the follow-up day came, or a medium / serious one nobody touched for a day (serious: at once). */
export function needsFollow(i: { status: string; severity: string; followUpAt: string | null; createdAt: Date }, today: string, now: Date): boolean {
  if (i.status === 'CLOSED') return false
  if (i.followUpAt) return i.followUpAt <= today
  if (i.severity === 'SERIOUS') return true
  return i.severity === 'MEDIUM' ? now.getTime() - i.createdAt.getTime() >= 86_400_000 : now.getTime() - i.createdAt.getTime() >= 3 * 86_400_000
}
