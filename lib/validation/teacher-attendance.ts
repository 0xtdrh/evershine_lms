import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

export const markTeacherAttendanceSchema = z.object({
  date: z.string().datetime().or(realDay('Date must be YYYY-MM-DD')),
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
  remarks: z.string().optional().nullable(),
})

export type MarkTeacherAttendanceInput = z.infer<typeof markTeacherAttendanceSchema>
