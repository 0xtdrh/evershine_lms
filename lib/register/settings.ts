/**
 * 6-1-ب (owner 1/12): the registration page sentences and the seat-hold hours are edited from the system
 * (Quick registration → Settings). {hours} in a sentence = the hold hours, so changing the number changes the sentences.
 * Pure parts (defaults, fill) are safe for the browser; get/save run on the server.
 */
import { z } from 'zod'

export const TEXT_KEYS = ['title', 'subtitle', 'payTitle', 'payText', 'donePay', 'doneContact'] as const
export type TextKey = (typeof TEXT_KEYS)[number]
export type Bi = { en: string; ar: string }

export const TEXT_LABEL: Record<TextKey, Bi> = {
  title: { en: 'Page title', ar: 'عنوان الصفحة' },
  subtitle: { en: 'Line under the title', ar: 'السطر اللي تحت العنوان' },
  payTitle: { en: 'Payment choice — title', ar: 'اختيار الدفع — العنوان' },
  payText: { en: 'Payment choice — explanation', ar: 'اختيار الدفع — الشرح' },
  donePay: { en: 'After registering — payment', ar: 'بعد التسجيل — الدفع' },
  doneContact: { en: 'After registering — we will contact you (website)', ar: 'بعد التسجيل — هنتواصل معاك (الموقع)' },
}

export const DEFAULT_TEXTS: Record<TextKey, Bi> = {
  title: { en: 'Register in 3 steps', ar: 'سجّل في 3 خطوات' },
  subtitle: { en: 'Tell us who, we suggest the best groups for the age, you confirm.', ar: 'قولنا مين، واحنا نقترح أنسب الجروبات للسن، وانت تأكد.' },
  payTitle: { en: 'Pay within {hours} working hours', ar: 'ادفع خلال {hours} ساعة عمل' },
  payText: { en: 'The seat is held for you meanwhile — at the branch or by transfer.', ar: 'المكان محجوز لك لحد ما تدفع — في الفرع أو تحويل.' },
  donePay: { en: 'Pay within {hours} working hours to keep the seat.', ar: 'ادفع خلال {hours} ساعة عمل علشان المكان يفضل محجوز.' },
  doneContact: { en: 'The TechNova team will contact you on WhatsApp to confirm the booking and tell you how to pay.', ar: 'فريق TechNova هيتواصل معاك على الواتساب علشان نأكد الحجز ونقولك طرق الدفع.' },
}

export type RegisterSettings = { holdWorkingHours: number; texts: Record<TextKey, Bi> }
export const DEFAULT_REGISTER_SETTINGS: RegisterSettings = { holdWorkingHours: 48, texts: DEFAULT_TEXTS }

const bi = z.object({ en: z.string().trim().max(400), ar: z.string().trim().max(400) })
export const registerSettingsSchema = z.object({
  holdWorkingHours: z.number().int().min(1).max(240).optional(),
  texts: z.object(Object.fromEntries(TEXT_KEYS.map((k) => [k, bi.optional()])) as Record<TextKey, z.ZodOptional<typeof bi>>).optional(),
})

/** Merge saved values over the defaults (an empty sentence falls back to the default). */
export function mergeSettings(raw: Partial<RegisterSettings> | null | undefined): RegisterSettings {
  const texts = { ...DEFAULT_TEXTS }
  for (const k of TEXT_KEYS) {
    const t = raw?.texts?.[k]
    if (t) texts[k] = { en: t.en?.trim() || DEFAULT_TEXTS[k].en, ar: t.ar?.trim() || DEFAULT_TEXTS[k].ar }
  }
  const h = Number(raw?.holdWorkingHours)
  return { holdWorkingHours: Number.isInteger(h) && h >= 1 && h <= 240 ? h : 48, texts }
}

/** {hours} → the number. */
export const fillText = (s: string, hours: number) => s.replace(/\{hours\}/g, String(hours))
