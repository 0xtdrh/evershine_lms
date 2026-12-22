/**
 * S852 (owner 15/12): a group that ran past the month's sessions used to read «session 5 of 4». One wording everywhere:
 * inside the month → «session 3 of 4»; past it → «extra session (5 — the month had 4)».
 */
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

export function isExtraSession(n: number | null | undefined, total: number | null | undefined): boolean {
  return !!n && !!total && n > total
}

/** Server-safe (no L(): it lives in a client module and throws on the server — FB18, the parents' calendar answered 500). */
export function sessionOfLabelIn(lang: 'en' | 'ar', n: number | null | undefined, total: number | null | undefined): string {
  if (!n) return ''
  const ar = lang === 'ar'
  if (!total) return ar ? `حصة ${n}` : `session ${n}`
  if (n > total) return ar ? `حصة زيادة (${n} — الشهر ${arCount(total, AR_NOUN.session)})` : `extra session (${n} — the month had ${total})`
  return ar ? `حصة ${n} من ${total}` : `session ${n} of ${total}`
}

/** For screens: the language the screen shows. */
export function sessionOfLabel(n: number | null | undefined, total: number | null | undefined): string {
  return L(sessionOfLabelIn('en', n, total), sessionOfLabelIn('ar', n, total))
}
