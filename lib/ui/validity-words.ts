/** S2553: what is wrong with a form box, in the two languages of the system (null = leave the browser's own words). */
export function validityWords(
  v: Pick<ValidityState, 'valueMissing' | 'rangeOverflow' | 'rangeUnderflow' | 'typeMismatch' | 'tooShort' | 'stepMismatch' | 'badInput'>,
  el: { min?: string; max?: string; minLength?: number; type?: string },
): { en: string; ar: string } | null {
  if (v.valueMissing) return el.type === 'checkbox' ? { en: 'Tick this box first', ar: 'علّم على المربع ده الأول' } : { en: 'Please fill this in', ar: 'املا الخانة دي' }
  if (v.rangeOverflow && el.max) return { en: `The most is ${el.max}`, ar: `أقصى حاجة ${el.max}` }
  if (v.rangeUnderflow && el.min) return { en: `The least is ${el.min}`, ar: `أقل حاجة ${el.min}` }
  if (v.typeMismatch) return el.type === 'email' ? { en: 'This e-mail is not correct', ar: 'الإيميل ده مش مظبوط' } : { en: 'This link is not correct', ar: 'اللينك ده مش مظبوط' }
  if (v.tooShort && el.minLength && el.minLength > 0) return { en: `${el.minLength} characters or more`, ar: `${el.minLength} حروف أو أكتر` }
  if (v.badInput) return { en: 'Write a number', ar: 'اكتب رقم' }
  if (v.stepMismatch) return { en: 'Write a whole number or two decimals at most', ar: 'اكتب رقم صحيح، أو بالكتير رقمين بعد العلامة' }
  return null
}
