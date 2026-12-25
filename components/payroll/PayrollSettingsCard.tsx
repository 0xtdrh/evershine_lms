'use client'

/** Payroll settings: the refund days of a new student, and how many paid months are counted again. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { PayrollSettings } from '@/lib/payroll/rules'
import { cardClass, Field, send } from './shared'

export function PayrollSettingsCard() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['payroll-settings'], queryFn: () => fetchApi<PayrollSettings>('/api/payroll/settings') })
  const [edited, setEdited] = useState<Record<keyof PayrollSettings, string> | null>(null)
  if (!data) return null
  const v = edited ?? { refundDays: String(data.refundDays), settleMonths: String(data.settleMonths) }
  return (
    <section className={`${cardClass} max-w-lg space-y-3`}>
      <Field label={L('A new student who gets his money back within (days) is taken off', 'طالب جديد استرد فلوسه خلال كام يوم يتشال من الحساب')} hint={L('Half of it or more. If the month was paid, the difference goes on the next one.', 'نصها أو أكتر. لو الشهر اتصرف، الفرق بينزل في اللي بعده.')}><Input className="h-11" inputMode="numeric" value={v.refundDays} onChange={(e) => setEdited({ ...v, refundDays: e.target.value })} /></Field>
      <Field label={L('Count again the last (months) already paid', 'نراجع كام شهر اتصرفوا قبل كده')} hint={L('Anything that changed becomes a «difference» line.', 'أي حاجة اتغيرت بتبقى سطر «فرق شهر».')}><Input className="h-11" inputMode="numeric" value={v.settleMonths} onChange={(e) => setEdited({ ...v, settleMonths: e.target.value })} /></Field>
      <Button className="h-11" onClick={async () => { if (await send('/api/payroll/settings', 'PUT', v)) { setEdited(null); void qc.invalidateQueries({ queryKey: ['payroll-settings'] }) } }}>{L('Save', 'احفظ')}</Button>
    </section>
  )
}
