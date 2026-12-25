/** S2669 (owner 25/12): the same transfer receipt / number a second time → a red line for the one who approves; never a refusal. Pure. */

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
const isMobile = (d: string) => /^(?:0020|20)?0?1[0125]\d{8}$/.test(d)

/** Transfer numbers inside a text: 8 digits or more (letters like «FT25…» stay with them), without mobile numbers and dates. */
export function transferNumbers(text: string | null | undefined): string[] {
  const out: string[] = latin(String(text ?? '')).toUpperCase().match(/[A-Z]{0,6}\d[\dA-Z]{7,39}/g) ?? []
  return [...new Set(out.filter((x) => x.replace(/\D/g, '').length >= 8 && !isMobile(x) && !/^20\d{6}$/.test(x)))].slice(0, 5)
}

export interface Repeat { why: 'PHOTO' | 'NUMBER'; where: string; child: string; at: string; studentId?: string }
