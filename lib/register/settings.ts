/**
 * 6-1-ب (owner 1/12): the registration page sentences and the seat-hold hours are edited from the system
 * (Quick registration → Settings). {hours} in a sentence = the hold hours, so changing the number changes the sentences.
 * Pure parts (defaults, fill) are safe for the browser; get/save run on the server.
 */
import { z } from 'zod'

/** nova1–nova4 (د7 S424): what Nova says beside each step (who? · what and when? · confirm · done). */
export const TEXT_KEYS = ['title', 'subtitle', 'payTitle', 'payText', 'donePay', 'doneContact', 'welcomeBring', 'nova1', 'nova2', 'nova3', 'nova4'] as const
export type TextKey = (typeof TEXT_KEYS)[number]
export type Bi = { en: string; ar: string }

export const TEXT_LABEL: Record<TextKey, Bi> = {
  title: { en: 'Page title', ar: 'عنوان الصفحة' },
  subtitle: { en: 'Line under the title', ar: 'السطر اللي تحت العنوان' },
  payTitle: { en: 'Payment choice — title', ar: 'اختيار الدفع — العنوان' },
  payText: { en: 'Payment choice — explanation', ar: 'اختيار الدفع — الشرح' },
  donePay: { en: 'After registering — payment', ar: 'بعد التسجيل — الدفع' },
  doneContact: { en: 'After registering — we will contact you (website)', ar: 'بعد التسجيل — هنتواصل معاك (الموقع)' },
  welcomeBring: { en: 'Welcome card — what to bring', ar: 'كارت الترحيب — تجيب معاك إيه' },
  nova1: { en: 'Nova — step 1 «who?»', ar: 'نوفا — خطوة 1 «مين؟»' },
  nova2: { en: 'Nova — step 2 «what and when?»', ar: 'نوفا — خطوة 2 «إيه وإمتى؟»' },
  nova3: { en: 'Nova — step 3 «confirm»', ar: 'نوفا — خطوة 3 «التأكيد»' },
  nova4: { en: 'Nova — after registering', ar: 'نوفا — بعد التسجيل' },
}

export const DEFAULT_TEXTS: Record<TextKey, Bi> = {
  title: { en: 'Register in 3 steps', ar: 'سجّل في 3 خطوات' },
  subtitle: { en: 'Tell us who, we suggest the best groups for the age, you confirm.', ar: 'قولنا مين، واحنا نقترح أنسب الجروبات للسن، وانت تأكد.' },
  payTitle: { en: 'Pay within {hours} working hours', ar: 'ادفع خلال {hours} ساعة عمل' },
  payText: { en: 'The seat is held for you meanwhile — at the branch or by transfer.', ar: 'المكان محجوز لك لحد ما تدفع — في الفرع أو تحويل.' },
  donePay: { en: 'Pay within {hours} working hours to keep the seat.', ar: 'ادفع خلال {hours} ساعة عمل علشان المكان يفضل محجوز.' },
  doneContact: { en: 'The TechNova team will contact you on WhatsApp to confirm the booking and tell you how to pay.', ar: 'فريق TechNova هيتواصل معاك على الواتساب علشان نأكد الحجز ونقولك طرق الدفع.' },
  welcomeBring: { en: 'A charged laptop if you have one (we have devices too), a water bottle, and come 10 minutes early for the first session.', ar: 'لابتوب مشحون لو موجود (وعندنا أجهزة كمان)، وزجاجة مياه، وتعالوا قبل الحصة الأولى بـ 10 دقايق.' },
  nova1: { en: 'Hi, I am Nova! Tell me who is going to learn with us.', ar: 'أهلاً، أنا نوفا! قولّي مين اللي هيتعلّم معانا.' },
  nova2: { en: 'I picked the groups that fit the age — choose what suits you.', ar: 'اخترتلك الجروبات اللي تناسب السن — اختار اللي يناسبكم.' },
  nova3: { en: 'Almost there! Check everything, then press «Register».', ar: 'قربنا! راجع كل حاجة واضغط «سجّل».' },
  nova4: { en: 'Welcome to the TechNova family! See you at the first session.', ar: 'أهلاً بيكم في عيلة TechNova! نشوفكم في أول حصة.' },
}

/** offerHours (د6 S421): how long a freed seat waits for the first family in the queue before it goes to the next one. */
/** priceHoldDays (S2501): how long the price the family saw when it booked is kept (0 = not kept). */
export type RegisterSettings = { holdWorkingHours: number; offerHours: number; priceHoldDays: number; texts: Record<TextKey, Bi> }
export const DEFAULT_REGISTER_SETTINGS: RegisterSettings = { holdWorkingHours: 48, offerHours: 24, priceHoldDays: 14, texts: DEFAULT_TEXTS }

const bi = z.object({ en: z.string().trim().max(400), ar: z.string().trim().max(400) })
export const registerSettingsSchema = z.object({
  holdWorkingHours: z.number().int().min(1).max(240).optional(),
  offerHours: z.number().int().min(1).max(72).optional(),
  priceHoldDays: z.number().int().min(0).max(90).optional(),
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
  const o = Number(raw?.offerHours)
  const p = Number(raw?.priceHoldDays ?? 14)
  return { holdWorkingHours: Number.isInteger(h) && h >= 1 && h <= 240 ? h : 48, offerHours: Number.isInteger(o) && o >= 1 && o <= 72 ? o : 24, priceHoldDays: Number.isInteger(p) && p >= 0 && p <= 90 ? p : 14, texts }
}

/** {hours} → the number. */
export const fillText = (s: string, hours: number) => s.replace(/\{hours\}/g, String(hours))
