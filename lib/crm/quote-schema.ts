/** 6-5: what a price offer form sends. */
import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

export const quoteSchema = z.object({
  title: z.string().trim().min(2).max(200),
  lines: z.array(z.object({ desc: z.string().trim().min(1).max(200), qty: z.number().min(0).max(100000), price: z.number().min(0).max(1e8) })).min(1).max(30),
  discount: z.number().min(0).max(1e9).optional(),
  validUntil: realDay().nullish(),
  note: z.string().max(3000).nullish(),
  opportunityId: z.string().max(40).nullish(),
})
