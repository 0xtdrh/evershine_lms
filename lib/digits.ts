/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits → 0-9. Pure and client-safe (final test X05). */
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
}

export const hasArabicDigits = (s: string): boolean => /[٠-٩۰-۹]/.test(s)

/** What an Arabic keyboard wrote in a number field → what the system reads (٠١٠ → 010, ١٢٫٥ → 12.5). */
export const numberText = (s: string): string => toLatinDigits(s).replace(/٫/g, '.').replace(/٬/g, '')

/** A field made for numbers only (mobile, amount, count) — never a name, a message or a search. */
export function isNumberField(el: { type?: string; inputMode?: string }): boolean {
  return el.type === 'tel' || el.type === 'number' || ['tel', 'numeric', 'decimal'].includes(el.inputMode ?? '')
}
