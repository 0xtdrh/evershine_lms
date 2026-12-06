/**
 * User / Auth Zod Schemas
 * Shared between client-side form validation and server-side API validation.
 */

import { z } from 'zod'
import { toLatinDigits } from '@/lib/digits'

// `email` carries the login identifier: an email address, or a parent's phone
// number (resolved to the account in lib/portal-login.ts).
export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email or phone number is required' })
    .trim()
    .min(3, 'Enter your email or phone number')
    // email, phone (parents) or a student's registration number (TN/2026/0001)
    .refine((v) => v.includes('@') ? z.string().email().safeParse(v).success : /^[+\d][\d\s\-()]{6,}$/.test(toLatinDigits(v)) || /^tn[\s/\-._]?\d{4}[\s/\-._]?\d{1,6}$/i.test(v) || /^[a-z]+\d{4,6}$/i.test(v) || /^[a-z]{2,12}\.tn\d{2,6}$/i.test(v.trim()), 'Enter a valid email, phone number, username or registration number'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters'),
})

export const createUserSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain uppercase, lowercase, and a digit'
    ),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT', 'PARENT', 'ACCOUNTANT', 'GUARDIAN']),
  campusId: z.string().cuid().optional(),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8)
      .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export type LoginInput = z.infer<typeof loginSchema>
export type CreateUserInput = z.infer<typeof createUserSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
