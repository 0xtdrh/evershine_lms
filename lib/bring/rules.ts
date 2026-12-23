/**
 * S2403 (owner 23/12) «what to bring» — pure rules. A note may sit on a track, a course, a level, or ONE session of a level
 * (its number in the level). The most specific wins: session > level > course > track > the general register text.
 */
import { z } from 'zod'

export const BRING_SCOPES = ['TRACK', 'COURSE', 'LEVEL', 'SESSION'] as const
export type BringScope = (typeof BRING_SCOPES)[number]

export interface BringText { ar: string; en: string }
export interface BringNoteRow { scope: string; refId: string; sessionNo: number; textAr: string; textEn: string }

export const bringSaveSchema = z.object({
  scope: z.enum(BRING_SCOPES),
  refId: z.string().trim().min(1).max(40),
  sessionNo: z.number().int().min(0).max(500).default(0),
  /** empty = remove the note (the next, wider one shows again) */
  textAr: z.string().trim().max(300).default(''),
  textEn: z.string().trim().max(300).default(''),
}).refine((v) => (v.scope === 'SESSION') === v.sessionNo > 0, { message: 'A session note needs its number; other notes have none · ملاحظة الحصة محتاجة رقمها' })

/** The number of a group's session inside its level: earlier cycles × sessions per cycle + its number in this cycle. */
export const levelSessionNo = (cycleNumber: number, perCycle: number, sessionInCycle: number) =>
  (Math.max(1, cycleNumber) - 1) * Math.max(1, perCycle) + Math.max(1, sessionInCycle)

const text = (n: BringNoteRow): BringText | null => (n.textAr.trim() || n.textEn.trim() ? { ar: n.textAr.trim() || n.textEn.trim(), en: n.textEn.trim() || n.textAr.trim() } : null)

/** The note that applies to one session; null = none of the four levels has one (the caller falls back to the general text). */
export function pickBring(notes: BringNoteRow[], at: { trackId?: string | null; courseId?: string | null; levelId?: string | null; sessionNo?: number | null }): BringText | null {
  const find = (scope: BringScope, refId: string | null | undefined, no = 0) => {
    if (!refId) return null
    const n = notes.find((x) => x.scope === scope && x.refId === refId && x.sessionNo === no)
    return n ? text(n) : null
  }
  return (at.sessionNo ? find('SESSION', at.levelId, at.sessionNo) : null)
    ?? find('LEVEL', at.levelId) ?? find('COURSE', at.courseId) ?? find('TRACK', at.trackId)
}
