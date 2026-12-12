/**
 * Registration د1 (owner 6/12): POST — the quick registration «we call you»: name + mobile + governorate + city (+ the
 * child's age). No account: a CRM file + a call from the secretary in working hours. Rate-limited; bots fill `website`.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { validPlace } from '@/lib/places/egypt'
import { quickCallback, type QuickInput } from '@/lib/register/engine'
import { fail } from '@/lib/register/http'

const schema = z.object({
  // final test 12/12 (B14): the visitor read «String must contain at least 8 character(s)» — say it in both languages
  name: z.string().trim().min(2, 'Write your name · اكتب اسمك').max(80),
  phone: z.string().trim().min(8, 'Enter a valid mobile number · اكتب رقم موبايل صحيح').max(30),
  governorate: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(60),
  childAge: z.number().int().min(2).max(80).nullish(),
  who: z.enum(['PARENT', 'SELF']).default('PARENT'),
  note: z.string().trim().max(300).nullish(),
  source: z.string().trim().max(40).nullish(),
  website: z.string().max(200).optional(),
}).refine((v) => validPlace(v.governorate, v.city), { path: ['city'], message: 'Choose a city inside the governorate · اختار مدينة في المحافظة' })

export async function POST(req: NextRequest) {
  const limited = await rateLimit(`register-callback:ip:${requestIp(req)}`, 10, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (parsed.data.website) return createdResponse({ ok: true, covered: true })
  try { return createdResponse(await quickCallback(parsed.data as QuickInput)) } catch (e) { return fail(e) }
}
