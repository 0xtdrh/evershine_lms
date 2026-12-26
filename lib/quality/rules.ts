/** S2686: a quality visit — somebody of the management sits in a session and marks six things. Pure. */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export const POINTS = [
  { key: 'TIME', en: 'Starts and ends on time', ar: 'بدأ وخلّص في الميعاد' },
  { key: 'CLEAR', en: 'Explains clearly', ar: 'الشرح واضح' },
  { key: 'HANDS', en: 'Every child works with his own hands', ar: 'كل طفل بيشتغل بإيده' },
  { key: 'GROUP', en: 'Keeps the group in order', ar: 'مسيطر على الجروب' },
  { key: 'SAFETY', en: 'Safety and tools', ar: 'الأمان والأدوات' },
  { key: 'WARMTH', en: 'Kind and patient with the children', ar: 'التعامل مع الأطفال' },
] as const
export type PointKey = (typeof POINTS)[number]['key']
const mark = z.coerce.number().int().min(1).max(5)
export const marksSchema = z.object({ TIME: mark, CLEAR: mark, HANDS: mark, GROUP: mark, SAFETY: mark, WARMTH: mark })
export type Marks = z.infer<typeof marksSchema>
const day = z.string().refine(isRealDay, 'Not a real date · التاريخ ده مش موجود')
export const planVisitSchema = z.object({ teacherId: z.string().min(1).max(40), classSectionId: z.string().max(40).nullish(), day, note: z.string().trim().max(300).nullish() })
export const writeVisitSchema = z.object({ marks: marksSchema, good: z.string().trim().max(1000).default(''), improve: z.string().trim().max(1000).default(''), share: z.boolean().default(true), taskBy: day.nullish() })
export const average = (m: Partial<Marks> | null | undefined): number | null => {
  const v = POINTS.map((p) => m?.[p.key]).filter((x): x is number => typeof x === 'number')
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null
}
/** Who has waited longest for a visit; `months` 0 = no reminder. */
export const visitDue = (last: string | null, today: string, months: number): boolean => {
  if (!months) return false
  if (!last) return true
  const [y, m, d] = last.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10) <= today
}
