/**
 * a05 (owner 25/12): a missed session is made up with another group of the same level. Pure rules.
 *   How many: the child's package says it («2 a level»), else the company setting. A booked place he did not come to is used up.
 */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export interface MakeupSettings {
  on: boolean
  /** children without a package: how many (null = no limit) and for how long */
  count: number | null; per: 'MONTH' | 'LEVEL'
  /** a session missed longer ago than this cannot be made up */
  daysBack: number
  /** the family books by itself (off = the front desk only) */
  familyBooks: boolean
  /** S2800 (owner 26/12): places where it is switched off (a partner's place, one branch), both for their children and as a place to be a guest in */
  offPlaces: string[]
}
export const DEFAULT_MAKEUP: MakeupSettings = { on: true, count: 1, per: 'MONTH', daysBack: 30, familyBooks: true, offPlaces: [] }
export const allowedIn = (s: Pick<MakeupSettings, 'on' | 'offPlaces'>, campusId: string) => s.on && !s.offPlaces.includes(campusId)
export const makeupSettingsSchema = z.object({ on: z.boolean(), count: z.number().int().min(0).max(30).nullable(), per: z.enum(['MONTH', 'LEVEL']), daysBack: z.number().int().min(1).max(120), familyBooks: z.boolean(), offPlaces: z.array(z.string().min(1).max(40)).max(100) }).partial()

const day = z.string().refine(isRealDay, { message: 'Not a real date · التاريخ ده مش موجود' })
export const makeupSchema = z.object({ studentId: z.string().min(1).max(40), fromGroupId: z.string().min(1).max(40), missedDate: day, toGroupId: z.string().min(1).max(40), date: day, note: z.string().trim().max(300).nullish() })
export type MakeupInput = z.infer<typeof makeupSchema>

export interface Allowance { count: number | null; per: 'MONTH' | 'LEVEL'; used: number; left: number | null }
export const allowance = (rule: { count: number | null; per: 'MONTH' | 'LEVEL' }, used: number): Allowance => ({ ...rule, used, left: rule.count === null ? null : Math.max(0, rule.count - used) })

export type MakeupNo = 'OFF' | 'NOT_MISSED' | 'OLD' | 'BOOKED' | 'NONE_LEFT'
export const NO_TEXT: Record<MakeupNo, { en: string; ar: string }> = {
  OFF: { en: 'No makeup sessions here', ar: 'مفيش تعويض هنا' },
  NOT_MISSED: { en: 'He was not absent from this session', ar: 'مش غايب في الحصة دي' },
  OLD: { en: 'This session is too old to make up', ar: 'الحصة دي عدّى وقت تعويضها' },
  BOOKED: { en: 'This session already has a makeup', ar: 'الحصة دي متعوّضة أو محجوز لها' },
  NONE_LEFT: { en: 'No makeup sessions left', ar: 'خلّص حصص التعويض بتاعته' },
}
export function whyNot(v: { settings: MakeupSettings; status: string | null; daysAgo: number; booked: string | null; left: number | null }): MakeupNo | null {
  if (!v.settings.on) return 'OFF'
  if (v.status !== 'ABSENT' && v.status !== 'EXCUSED') return 'NOT_MISSED'
  if (v.booked && v.booked !== 'CANCELLED') return 'BOOKED'
  if (v.daysAgo > v.settings.daysBack) return 'OLD'
  if (v.left !== null && v.left <= 0) return 'NONE_LEFT'
  return null
}

export interface Option { groupId: string; group: string; place: string; date: string; time: string; mode: string; sessionNumber: number | null; free: number | null; same: boolean }
/** The same lesson first, then the soonest. */
export const sortOptions = (list: Option[]) => [...list].sort((a, b) => Number(b.same) - Number(a.same) || a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
