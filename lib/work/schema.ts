/** S141: what a task looks like when it is sent (shared by the task routes). */
import { z } from 'zod'
import { PRIORITIES, REPEATS } from './rules'
import { realDay } from '@/lib/validation/day'

const ymd = realDay()
export const taskSchema = z.object({
  title: z.string().trim().min(2).max(200), notes: z.string().max(3000).nullable().optional(), assigneeId: z.string().max(40).nullable().optional(),
  dueDate: ymd.nullable().optional(), priority: z.enum(PRIORITIES).optional(), repeat: z.enum(REPEATS).optional(), projectId: z.string().max(40).nullable().optional(),
  // batch 2 (S153 / S154 / S170): «the manager checks it», what the task is about (from a student / group / invoice page)
  needsCheck: z.boolean().optional(), linkType: z.enum(['STUDENT', 'GROUP', 'INVOICE', 'FAMILY']).nullable().optional(), linkId: z.string().max(40).nullable().optional(),
})
