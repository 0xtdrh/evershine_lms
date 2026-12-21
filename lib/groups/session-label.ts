/**
 * S852 (owner 15/12): a group that ran past the month's sessions used to read «session 5 of 4». One wording everywhere:
 * inside the month → «session 3 of 4»; past it → «extra session (5 — the month had 4)».
 */
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

export function isExtraSession(n: number | null | undefined, total: number | null | undefined): boolean {
  return !!n && !!total && n > total
}

export function sessionOfLabel(n: number | null | undefined, total: number | null | undefined): string {
  if (!n) return ''
  if (!total) return L(`session ${n}`, `حصة ${n}`)
  if (n > total) return L(`extra session (${n} — the month had ${total})`, `حصة زيادة (${n} — الشهر ${arCount(total, AR_NOUN.session)})`)
  return L(`session ${n} of ${total}`, `حصة ${n} من ${total}`)
}
