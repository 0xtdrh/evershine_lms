import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

/** S2670: the server kept the invoice for a manager (a big discount) → say so instead of «done». */
export function waitsForManager(made: unknown): boolean {
  const w = made as { waiting?: boolean; percent?: number; limit?: number } | null
  if (!w?.waiting) return false
  notify.warning(L(`Waiting for the manager: ${w.percent}% off is above ${w.limit}%`, `مستني موافقة المدير: الخصم ${w.percent}%، والمسموح ${w.limit}%`), { description: L('Nothing changed on the invoices yet. You get a notification when it is decided.', 'مفيش حاجة اتغيّرت في الفواتير لسه. هيوصلك إشعار أول ما يتقرر.') })
  return true
}
