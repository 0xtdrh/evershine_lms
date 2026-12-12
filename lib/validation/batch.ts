/**
 * Batch & Campus Zod Schemas
 */

import { z } from 'zod'
import { webUrl } from '@/lib/validation/web-url'
import { sessionShiftSchema } from './shift'
import { validPlace } from '@/lib/places/egypt'

export const createCampusSchema = z.object({
  name: z.string().trim().min(3, 'Write the branch name (3+ letters) · اكتب اسم الفرع (3 حروف على الأقل)'),
  code: z.string().trim().min(2, 'The code is 2–5 letters · الكود من 2 لـ 5 حروف').max(5, 'The code is 2–5 letters · الكود من 2 لـ 5 حروف').toUpperCase(),
  address: z.string().trim().min(5, 'Write the address · اكتب العنوان'),
  phone: z.string().regex(/^\+?[\d\s\-]{10,15}$/, 'Write a full phone number (10+ digits) · اكتب رقم تليفون كامل (10 أرقام أو أكتر)'),
  email: z.string().email('Write a valid e-mail · اكتب إيميل صحيح').toLowerCase(),
  principalName: z.string().trim().min(3, 'Write the manager name · اكتب اسم المدير'),
  /** M0: MAIN = TechNova branch, PARTNER = a partner's place */
  kind: z.enum(['MAIN', 'PARTNER']).optional(),
})

export const updateCampusSchema = createCampusSchema.partial().extend({
  // Branch profile (phase A) — optional, empty = cleared
  mapUrl: z.preprocess((v) => (v === '' ? null : v), webUrl.nullable().optional()),
  whatsapp: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\+?[\d\s\-]{8,20}$/, 'Invalid WhatsApp number').nullable().optional()),
  workingHours: z.preprocess((v) => (v === '' ? null : v), z.string().max(1000).nullable().optional()),
  roomsCount: z.number().int().min(0).max(500).nullable().optional(),
  maxStudents: z.number().int().min(0).max(100000).nullable().optional(),
  managerUserId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).nullable().optional()),
  profileNotes: z.preprocess((v) => (v === '' ? null : v), z.string().max(5000).nullable().optional()),
  /** Registration د1 (owner 6/12): a partner place any family may book (shown by city in /register) */
  openToPublic: z.boolean().optional(),
  /** Registration د1 (owner 6/12): the branch's governorate + city keys (lib/places/egypt.ts) */
  governorate: z.preprocess((v) => (v === '' ? null : v), z.string().max(40).nullable().optional()),
  city: z.preprocess((v) => (v === '' ? null : v), z.string().max(60).nullable().optional()),
}).refine((v) => (v.city == null && v.governorate == null) || validPlace(v.governorate, v.city), { message: 'Choose the governorate and a city inside it · اختار المحافظة ومدينة فيها', path: ['city'] })

export const createBatchSchema = z.object({
  name: z.string().min(2).trim(),
  code: z.string().min(2).max(5).toUpperCase().trim(),
  campusId: z.string().cuid(),
  academicLevel: z.enum(['PreSchool', 'Elementary', 'Secondary', 'HigherSecondary']),
  forceGenderSeparation: z.boolean().default(false),
  description: z.string().optional(),
})

export const updateBatchSchema = createBatchSchema.partial()

export const createClassSchema = z.object({
  name: z.string().min(2).trim(),
  grade: z.number().int().min(1).max(14),
  section: z.string().max(3).optional(),
  // WHY: Morning and Evening classes for the same grade/section are distinct entities
  shift: sessionShiftSchema.default('MORNING'),
  campusId: z.string().cuid(),
  batchId: z.preprocess((v) => (v === '' ? undefined : v), z.string().cuid().optional()), // batches are off
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  capacity: z.number().int().min(1).max(100).default(40),
  roomNumber: z.string().optional(),
})

export const updateClassSchema = createClassSchema.partial()

export const createHouseSchema = z.object({
  name: z.string().min(2).trim(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a valid hex color'),
  batchId: z.string().cuid(),
  motto: z.string().optional(),
  captainId: z.string().cuid().optional(),
  viceCaptainId: z.string().cuid().optional(),
})

export const updateHouseSchema = createHouseSchema.partial()

export type CreateCampusInput = z.infer<typeof createCampusSchema>
export type CreateBatchInput = z.infer<typeof createBatchSchema>
export type CreateClassInput = z.infer<typeof createClassSchema>
export type CreateHouseInput = z.infer<typeof createHouseSchema>
