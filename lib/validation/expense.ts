/**
 * Expense Module — Zod Validation Schemas (Phase 15)
 */

import { z } from 'zod'
import { noteText } from '@/lib/validation/note'
import { cairoToday } from '@/lib/dates/cairo'
import { webUrl } from '@/lib/validation/web-url'
import { ExpenseCategory } from '@prisma/client'

// ─── Create ───────────────────────────────────────────────────────────────────

export const createExpenseSchema = z.object({
  title:       z.string().min(3, 'Title must be at least 3 characters').max(200),
  description: z.string().max(191, 'The description is longer than 191 letters: put the rest in the notes · الوصف أطول من 191 حرف، حط الباقي في الملاحظات').optional(),
  /** Amount in EGP. Must be positive and have at most 2 decimal places. */
  amount:      z
    .number({ required_error: 'Amount is required' })
    .positive('Amount must be greater than zero')
    .max(10_000_000, 'Amount is too large')
    .multipleOf(0.01, 'Amount can have at most 2 decimal places'),
  category:   z.nativeEnum(ExpenseCategory).optional(),
  /** FIN-1: editable category (ExpenseCategoryDef id); the old enum is filled from it */
  categoryId: z.string().max(40).optional().nullable(),
  /** ISO date string "YYYY-MM-DD" */
  date:       z.string().date('Date must be a real date (YYYY-MM-DD) · التاريخ ده مش موجود في النتيجة').refine((v) => v >= '2020-01-01' && v <= cairoToday(), 'An expense is dated between 2020 and today · المصروف بيتسجّل بتاريخ من 2020 لحد النهارده'),
  receiptUrl: webUrl.optional(),
  notes:      noteText().optional(),
  /** Required if the accountant has 'All Campuses' access */
  campusId:   z.string().cuid('Campus ID is invalid').optional(),
  paymentSource: z.string().max(100).optional().nullable(),
  paymentReference: z.string().max(100).optional().nullable(),
  /** owner 8/12: why it goes over the limit (asked only when it would wait for approval) */
  overReason: z.string().trim().max(300).optional().nullable(),
})

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>

// ─── Update ───────────────────────────────────────────────────────────────────

export const updateExpenseSchema = createExpenseSchema.partial()

export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>

// ─── List / filter query ──────────────────────────────────────────────────────

export const expenseQuerySchema = z.object({
  /**
   * Convenience period selector. If provided alongside explicit startDate/endDate,
   * explicit dates take precedence.
   */
  period:    z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional(),
  startDate: z.string().date().optional(),
  endDate:   z.string().date().optional(),
  category:  z.nativeEnum(ExpenseCategory).optional(),
  /** FIN-1: filter by an editable category */
  categoryId: z.string().max(40).optional(),
  campusId:  z.string().cuid('Campus ID is invalid').optional(),
  /** owner 7/12: only the expenses waiting for approval */
  waiting:   z.enum(['1']).optional(),
  page:      z.coerce.number().min(1).default(1),
  limit:     z.coerce.number().min(1).max(100).default(50),
})

export type ExpenseQueryInput = z.infer<typeof expenseQuerySchema>

// ─── Export query ─────────────────────────────────────────────────────────────

export const expenseExportSchema = z.object({
  period:    z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional(),
  startDate: z.string().date().optional(),
  endDate:   z.string().date().optional(),
  category:  z.nativeEnum(ExpenseCategory).optional(),
  campusId:  z.string().cuid('Campus ID is invalid').optional(),
})

export type ExpenseExportInput = z.infer<typeof expenseExportSchema>
