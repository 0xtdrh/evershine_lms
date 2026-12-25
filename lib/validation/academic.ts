import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'
import { sessionShiftSchema } from '@/lib/validation/shift'

export const deliveryModeSchema = z.enum(['PHYSICAL', 'ONLINE', 'HYBRID'])
export const curriculumModeSchema = z.enum(['FIXED', 'ELECTIVE'])
export const penaltyTypeSchema = z.enum(['FIXED', 'PERCENTAGE'])

function normalizeTime(value: string): string {
  const [hours, minutes] = value.trim().split(':')
  return `${String(Number(hours)).padStart(2, '0')}:${minutes}`
}

function minutesFromTime(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function validateTimeOrder(
  data: { startTime?: string; endTime?: string },
  ctx: z.RefinementCtx
) {
  if (!data.startTime || !data.endTime) return
  if (minutesFromTime(data.startTime) >= minutesFromTime(data.endTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endTime'],
      message: 'End time must be later than start time.',
    })
  }
}

/** «YYYY-MM-DD» or a full moment, the day must exist (31 February became 3 March). */
export const dayOrMoment = z.string().max(40).refine((v) => isRealDay(v.slice(0, 10)) && !Number.isNaN(Date.parse(v)), 'Not a real date · التاريخ ده مش موجود')

export const createAcademicYearSchema = z.object({
  name: z.string().min(4).max(20),
  startDate: dayOrMoment,
  endDate: dayOrMoment,
  isActive: z.boolean().optional(),
})

export const createShiftSchema = z.object({
  code: sessionShiftSchema,
  name: z.string().min(2).max(50),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  lateGraceMinutes: z.number().int().min(0).max(120).default(15),
})

export const createClassSectionSchema = z.object({
  campusId: z.string().cuid(),
  batchId: z.preprocess((v) => (v === '' ? undefined : v), z.string().cuid().optional().nullable()), // batches are off (default batch)
  shiftId: z.preprocess((v) => (v === '' ? undefined : v), z.string().cuid().optional().nullable()), // session shift is off (picked automatically)
  className: z.string().min(1).max(50),
  sectionName: z.string().min(1).max(10),
  grade: z.number().int().min(1).max(12).optional(),
  deliveryMode: deliveryModeSchema.default('PHYSICAL'),
  curriculumMode: curriculumModeSchema.default('FIXED'),
  capacity: z.number().int().min(1).max(200).default(40),
})

export const createStudentEnrollmentSchema = z.object({
  studentId: z.string().cuid(),
  academicYearId: z.string().cuid(),
  classSectionId: z.string().cuid(),
  rollNumber: z.string().min(1).max(20),
  deliveryMode: deliveryModeSchema.optional(),
  promotedFromId: z.string().cuid().optional(),
})

export const createSubjectOfferingSchema = z.object({
  academicYearId: z.string().cuid(),
  classSectionId: z.string().cuid(),
  subjectId: z.string().cuid(),
  teacherId: z.string().cuid().optional().nullable(),
  isMandatory: z.boolean().default(true),
  electiveGroupId: z.string().cuid().optional().nullable(),
})

export const updateSubjectOfferingSchema = createSubjectOfferingSchema.partial()

export const subjectEnrollmentRequestSchema = z.object({
  studentEnrollmentId: z.string().cuid(),
  subjectOfferingIds: z.array(z.string().cuid()).min(1),
})

export const approveSubjectEnrollmentSchema = z.object({
  enrollmentIds: z.array(z.string().cuid()).min(1),
  approve: z.boolean(),
})

const timetableTimeSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}:\d{2}$/, 'Use 24-hour HH:mm time, for example 09:00 or 15:30.')
  .transform((value) => normalizeTime(value))

const timetableSlotBaseSchema = z.object({
  // Accept flexible ID formats (cuid or uuid) from frontend; DB layer still enforces integrity.
  academicYearId: z.string().min(1, 'Academic year is required.'),
  classSectionId: z.string().min(1, 'Class section is required.'),
  subjectOfferingId: z.string().min(1, 'Subject offering is required.'),
  // Teacher-less slots are valid for break, prayer, lunch, assembly, and
  // other non-teaching blocks. Subject slots are still enforced server-side.
  teacherId: z.string().min(1, 'Teacher is required.').optional().nullable(),
  roomId: z.string().min(1).optional().nullable(),
  slotType: z.enum(['SUBJECT', 'BREAK', 'PRAYER', 'LUNCH', 'ASSEMBLY', 'ACTIVITY']).default('SUBJECT'),
  dayOfWeek: z.coerce
    .number()
    .int('Day must be a whole number from 1 to 7.')
    .min(1, 'Day must be between 1 (Monday) and 7 (Sunday).')
    .max(7, 'Day must be between 1 (Monday) and 7 (Sunday).'),
  startTime: timetableTimeSchema,
  endTime: timetableTimeSchema,
})

export const createTimetableSlotSchema = timetableSlotBaseSchema.superRefine(validateTimeOrder)

export const updateTimetableSlotSchema = timetableSlotBaseSchema.partial().superRefine(validateTimeOrder)

export const publishTimetableSchema = z.object({
  academicYearId: z.string().min(1),
  classSectionId: z.string().min(1).optional(),
})

export const timetableTemplateBlockSchema = z.object({
  slotType: z.enum(['SUBJECT', 'BREAK', 'PRAYER', 'LUNCH', 'ASSEMBLY', 'ACTIVITY']),
  subjectCode: z.string().trim().max(40).optional().nullable(),
  roomId: z.string().min(1).optional().nullable(),
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  startTime: timetableTimeSchema,
  endTime: timetableTimeSchema,
}).superRefine((block, ctx) => {
  validateTimeOrder(block, ctx)
  if (block.slotType === 'SUBJECT' && !block.subjectCode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['subjectCode'], message: 'Subject code is required for subject blocks.' })
  }
  if (block.slotType !== 'SUBJECT' && block.subjectCode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['subjectCode'], message: 'Non-teaching blocks cannot reference a subject.' })
  }
})

export const createTimetableTemplateSchema = z.object({
  academicYearId: z.string().min(1),
  shiftId: z.string().min(1).optional().nullable(),
  name: z.string().trim().min(2).max(120),
  blocks: z.array(timetableTemplateBlockSchema).min(1).max(30),
})

export const generateTimetableTemplateSchema = z.object({
  classSectionIds: z.array(z.string().min(1)).min(1).max(100),
  replaceDrafts: z.boolean().default(false),
  publish: z.boolean().default(false),
})

export const createGradingSchemeSchema = z.object({
  academicYearId: z.string().cuid(),
  classSectionId: z.string().cuid(),
  subjectId: z.string().cuid(),
  name: z.string().min(2).max(100),
  components: z
    .array(
      z.object({
        name: z.string().min(1),
        maxMarks: z.number().positive(),
        weightPercentage: z.number().min(0).max(100),
        orderIndex: z.number().int().min(0),
      })
    )
    .min(1),
})

export const createAssessmentSchema = z.object({
  gradingComponentId: z.string().cuid(),
  title: z.string().min(1).max(200),
  dueDate: dayOrMoment,
})

export const submitAssessmentScoreSchema = z.object({
  assessmentId: z.string().cuid(),
  studentEnrollmentId: z.string().cuid(),
  obtainedMarks: z.number().min(0),
})

export const markEnrollmentAttendanceSchema = z.object({
  studentEnrollmentId: z.string().cuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
  remarks: z.string().optional(),
})

export const teacherCheckInSchema = z.object({
  teacherId: z.string().cuid(),
  shift: sessionShiftSchema,
  checkInTime: z.string().datetime().optional(),
})

export const createFeePolicySchema = z.object({
  campusId: z.string().cuid().optional().nullable(),
  batchId: z.string().cuid().optional().nullable(),
  graceDays: z.number().int().min(0).default(7),
  penaltyType: penaltyTypeSchema,
  penaltyValue: z.number().min(0),
  maxPenalty: z.number().min(0).optional().nullable(),
  allowedLeavesPerMonth: z.number().int().min(0).default(1),
  leavePenaltyAmount: z.number().min(0).max(1_000_000).default(0),
  allowedAbsencesPerMonth: z.number().int().min(0).default(3),
  absencePenaltyAmount: z.number().min(0).max(1_000_000).default(0),
})

export const createTeacherPenaltyPolicySchema = z.object({
  campusId: z.string().cuid().optional().nullable(),
  lateThreshold: z.number().int().min(1).default(3),
  penaltyType: penaltyTypeSchema,
  penaltyValue: z.number().min(0),
  repeatMultiplier: z.number().min(1).optional().nullable(),
  allowedLeavesPerMonth: z.number().int().min(0).default(1),
  leavePenaltyAmount: z.number().min(0).max(1_000_000).default(0),
  lateGraceMinutes: z.number().int().min(0).max(180).default(25),
  freeLatePasses: z.number().int().min(0).default(0),
})

export const promotionBatchSchema = z.object({
  fromAcademicYearId: z.string().cuid(),
  toAcademicYearId: z.string().cuid().optional(),
  fromClassSectionId: z.string().cuid(),
  toClassSectionId: z.string().cuid().optional(),
  studentIds: z.array(z.string().cuid()).min(1),
  status: z.enum(['PROMOTED', 'RETAINED', 'GRADUATED', 'TRANSFERRED']),
  remarks: z.string().optional(),
})

export const yearEndLockSchema = z.object({
  academicYearId: z.string().cuid(),
})

export const yearRolloverSchema = z.object({
  fromYearId: z.string().cuid(),
  newYearName: z.string().min(4),
  startDate: z.string(),
  endDate: z.string(),
  activateNewYear: z.boolean().default(true),
})

export const createRoomSchema = z.object({
  campusId: z.string().cuid(),
  name: z.string().min(1).max(80),
  capacity: z.number().int().min(1).max(500).default(40),
})

export const createElectiveGroupSchema = z.object({
  classSectionId: z.string().cuid(),
  name: z.string().min(1).max(100),
  minSelections: z.number().int().min(0).max(20).default(1),
  maxSelections: z.number().int().min(1).max(20).default(1),
})

export const admissionPreferencesSchema = z.object({
  preferredCampusId: z.string().cuid().optional(),
  preferredBatchId: z.string().cuid().optional(),
  preferredShift: sessionShiftSchema.optional(),
  preferredClassSectionId: z.string().cuid().optional(),
  deliveryMode: deliveryModeSchema.default('PHYSICAL'),
})
