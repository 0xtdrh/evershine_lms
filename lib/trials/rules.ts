/**
 * S1287 smart trial lesson — pure rules (tests/trials.test.ts). The instructor answers 3 questions; from them the level to
 * suggest, the group to offer and the sentences of the family report are worked out here.
 */
import { z } from 'zod'
import { normalize } from '../support/rules'

export const TRIAL_STATUSES = ['BOOKED', 'DONE', 'NO_SHOW', 'CANCELLED'] as const
export type TrialStatus = (typeof TRIAL_STATUSES)[number]
export const FITS = ['STRONG', 'RIGHT', 'EASIER'] as const
export type Fit = (typeof FITS)[number]

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date YYYY-MM-DD · التاريخ مش صح')
const phone = z.string().trim().transform((s) => s.replace(/[^\d+]/g, '')).refine((s) => /^(\+?20|0)?1[0125]\d{8}$/.test(s), 'Write a mobile number · اكتب رقم موبايل')

export const trialCreateSchema = z.object({
  childName: z.string().trim().min(2, 'Write the child’s name · اكتب اسم الطفل').max(80),
  childDob: day.nullish(),
  parentName: z.string().trim().max(80).nullish(),
  phone,
  campusId: z.string().min(1, 'Choose the place · اختار المكان'),
  levelId: z.string().min(1, 'Choose the level · اختار المستوى'),
  classSectionId: z.string().nullish(),
  teacherUserId: z.string().nullish(),
  date: day,
  time: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
  /** S1343: «yes, book it again» after the duplicate warning */
  again: z.boolean().optional(),
})
export type TrialCreate = z.infer<typeof trialCreateSchema>

export const trialFillSchema = z.object({
  fit: z.enum(FITS),
  enjoy: z.number().int().min(1).max(3),
  strength: z.string().trim().min(5, 'Write one sentence for the parent · اكتب جملة للأهل').max(400),
  staffNote: z.string().trim().max(1000).nullish(),
})
export type TrialFill = z.infer<typeof trialFillSchema>

/** EASIER → the level before (if any), STRONG → the level after (if any), RIGHT → the same level. */
export function suggestLevel(levels: { id: string; order: number }[], triedId: string, fit: Fit): string {
  const list = [...levels].sort((a, b) => a.order - b.order)
  const i = list.findIndex((l) => l.id === triedId)
  if (i < 0) return triedId
  if (fit === 'EASIER' && i > 0) return list[i - 1].id
  if (fit === 'STRONG' && i < list.length - 1) return list[i + 1].id
  return triedId
}

/** S1343: any way of writing an Egyptian mobile → 010… (the form already checked it is one). */
export const trialPhone = (raw: string) => `0${raw.replace(/\D/g, '').slice(-10)}`

/** S1343: the same child? (the first name, whatever the alef / ya / marks; the mobile is compared by the caller) */
export function sameChild(a: string, b: string): boolean {
  const first = (s: string) => normalize(s).split(' ')[0] ?? ''
  return !!first(a) && first(a) === first(b)
}

/** S1341: the desk is asked to choose an instructor from the day before the trial. */
export function needsTeacher(t: { teacherUserId: string | null; status: string; date: string }, tomorrow: string): boolean {
  return t.status === 'BOOKED' && !t.teacherUserId && t.date <= tomorrow
}

export type GroupOption = { id: string; campusId: string; free: number | null; started: boolean; nextDate: string | null }

/** The group to offer: one with a seat in the same place first, then the one that starts / meets soonest, then the most seats. */
export function rankGroups(groups: GroupOption[], campusId: string): GroupOption[] {
  return groups.filter((g) => g.free == null || g.free > 0).sort((a, b) =>
    Number(b.campusId === campusId) - Number(a.campusId === campusId)
    || (a.nextDate ?? '9999').localeCompare(b.nextDate ?? '9999')
    || (b.free ?? 999) - (a.free ?? 999),
  )
}
export const pickGroup = (groups: GroupOption[], campusId: string): GroupOption | null => rankGroups(groups, campusId)[0] ?? null

/** The family's sentences (never the word «weak»; the instructor's private note is never shown). */
export function fitLine(fit: Fit, ar: boolean): string {
  if (fit === 'STRONG') return ar ? 'سبق المستوى اللي جرّبه — هيستفيد أكتر من المستوى اللي بعده' : 'Ahead of the level tried — the next level suits better'
  if (fit === 'EASIER') return ar ? 'هيبدأ أريح من مستوى أبسط شوية ويطلع منه بسرعة' : 'Will start more comfortably one level lower and move up fast'
  return ar ? 'المستوى ده مناسب له بالظبط' : 'This level fits just right'
}

export function enjoyLine(enjoy: number, ar: boolean): string {
  if (enjoy >= 3) return ar ? 'كان مبسوط جدًا ومتحمس طول الحصة' : 'Really enjoyed it and stayed excited all lesson'
  if (enjoy === 2) return ar ? 'اندمج واتفاعل مع الحصة' : 'Took part and engaged with the lesson'
  return ar ? 'محتاج وقت يتعوّد — ده طبيعي في أول مرة' : 'Needs a little time to settle in — normal the first time'
}

/** The WhatsApp message with the report link (the desk sends it by hand). */
export function reportMessage(v: { childName: string; parentName?: string | null; url: string }): string {
  const first = v.childName.trim().split(/\s+/)[0]
  return `${v.parentName ? `أهلاً ${v.parentName}، ` : 'أهلاً، '}ده تقرير الحصة التجريبية بتاعة ${first} من TechNova 🌟\nفيه رأي المدرب والمستوى المناسب وجروب تقدر تحجز فيه بضغطة:\n${v.url}`
}

/** May this person fill the 3 answers? the assigned instructor, or a team member with trial_lessons:update. */
export function canFill(t: { teacherUserId: string | null; status: string }, me: { id: string; staff: boolean }): boolean {
  if (t.status === 'CANCELLED') return false
  return me.staff || (!!t.teacherUserId && t.teacherUserId === me.id)
}
