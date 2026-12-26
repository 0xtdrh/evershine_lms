/** S2686: a candidate from the first word to the first day, in ONE file. Pure. */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export const STAGES = ['NEW', 'CALL', 'TRIAL', 'TRAINING', 'HIRED', 'REFUSED'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE_LABEL: Record<Stage, { en: string; ar: string; next: { en: string; ar: string } }> = {
  NEW: { en: 'New', ar: 'جديد', next: { en: 'Call', ar: 'كلّمه' } },
  CALL: { en: 'Called', ar: 'اتكلمنا', next: { en: 'Trial session', ar: 'حصة تجربة' } },
  TRIAL: { en: 'Trial session', ar: 'حصة تجربة', next: { en: 'Start the training', ar: 'ابدأ التدريب' } },
  TRAINING: { en: 'Training', ar: 'تدريب', next: { en: 'Hire', ar: 'عيّنه' } },
  HIRED: { en: 'Works here', ar: 'اشتغل', next: { en: '', ar: '' } },
  REFUSED: { en: 'Refused', ar: 'مرفوض', next: { en: '', ar: '' } },
}
export const HIRE_ROLES = ['TEACHER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'BRANCH_MANAGER'] as const
/** Old rows have no stage: read it from the old status. */
export function stageOf(r: { stage?: string | null; status: string }): Stage {
  if (r.status === 'APPROVED') return 'HIRED'
  if (r.status === 'DECLINED') return 'REFUSED'
  if (r.stage && (STAGES as readonly string[]).includes(r.stage)) return r.stage as Stage
  return r.status === 'INTERVIEW_SCHEDULED' ? 'CALL' : 'NEW'
}
/** One step forward (a step may be skipped), or back to an earlier one; hired and refused are ends of their own. */
export function canMove(from: Stage, to: Stage): boolean {
  if (from === to || from === 'HIRED' || to === 'HIRED') return false
  return from !== 'REFUSED' || to === 'NEW'
}
const day = z.string().refine(isRealDay, 'Not a real date · التاريخ ده مش موجود')
export const candidateSchema = z.object({
  fullName: z.string().trim().min(3).max(100), phone: z.string().trim().regex(/^01\d{9}$/, 'Enter a valid mobile number · اكتب رقم موبايل صحيح'),
  email: z.string().trim().toLowerCase().email().max(150).nullish().or(z.literal('')), wantedRole: z.enum(HIRE_ROLES),
  specialization: z.string().trim().max(150).default(''), experienceYears: z.coerce.number().int().min(0).max(60).default(0), source: z.string().trim().max(60).nullish(), note: z.string().trim().max(500).nullish(),
})
export const moveSchema = z.object({ action: z.literal('MOVE'), stage: z.enum(STAGES), note: z.string().trim().max(500).nullish(), score: z.coerce.number().int().min(1).max(5).nullish(), nextDate: day.nullish() })
export const hireSchema = z.object({ action: z.literal('HIRE'), role: z.enum(HIRE_ROLES), campusId: z.string().min(1).max(40), email: z.string().trim().toLowerCase().email().max(150), nationalId: z.string().regex(/^\d{14}$/, '14 digits · 14 رقم').nullish().or(z.literal('')) })
export interface Step { at: string; by: string; stage: Stage; note?: string | null; score?: number | null; nextDate?: string | null }
/** Refusing needs a reason: the next time he applies, the reason is what we read. */
export const needsNote = (to: Stage) => to === 'REFUSED' || to === 'TRIAL' || to === 'TRAINING'
