/**
 * S323 (screens batch 2, owner 4/12): «search everything» — what a typed text looks like. Pure.
 * Arabic digits become Latin, a phone keeps its digits only (a lost leading 0 is put back), document numbers are upper-cased.
 */
export type QueryKind = 'TEXT' | 'PHONE' | 'DOC'

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export function latinDigits(s: string) {
  return s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
}

export interface ParsedQuery { text: string; kind: QueryKind; phone?: string; doc?: string }

export function parseQuery(raw: string): ParsedQuery | null {
  const text = latinDigits(String(raw ?? '')).trim().replace(/\s+/g, ' ').slice(0, 60)
  if (text.length < 2) return null
  if (/^tn[-/]/i.test(text)) return { text, kind: 'DOC', doc: text.toUpperCase() }
  const digits = text.replace(/[\s\-+()]/g, '')
  if (/^\d{6,}$/.test(digits)) {
    // an Egyptian mobile written as 1xxxxxxxxx (Excel dropped the 0) or with +20 / 0020
    let phone = digits.replace(/^0020/, '0').replace(/^20(?=1\d{9}$)/, '0')
    if (/^1\d{9}$/.test(phone)) phone = '0' + phone
    return { text, kind: 'PHONE', phone }
  }
  return { text, kind: 'TEXT' }
}

/** At most this many results of each kind. */
export const PER_KIND = 5
