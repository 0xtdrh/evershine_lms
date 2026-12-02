/** S141: what a task looks like when it is sent (shared by the task routes). */
import { z } from 'zod'
import { PRIORITIES, REPEATS } from './rules'

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const taskSchema = z.object({
  title: z.string().trim().min(2).max(200), notes: z.string().max(3000).nullable().optional(), assigneeId: z.string().max(40).nullable().optional(),
  dueDate: ymd.nullable().optional(), priority: z.enum(PRIORITIES).optional(), repeat: z.enum(REPEATS).optional(), projectId: z.string().max(40).nullable().optional(),
})
