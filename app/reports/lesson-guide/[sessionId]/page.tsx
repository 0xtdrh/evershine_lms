'use client'
/** S2748: the printed teacher's guide of one session + the children's cards (curriculum team; a partner's files print from the group page). */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { GuideSheet } from '@/components/lesson-plan/GuideSheet'
import { readPlan } from '@/lib/lesson-plan/rules'

interface Data { session: { number: number; titleAr: string; titleEn: string; plan?: unknown }; level: { name: string } | null; can: { edit: boolean; approve: boolean } }
export default function Page({ params }: { params: Promise<{ sessionId: string }> }) { return <I18nProvider><Guide id={use(params).sessionId} /></I18nProvider> }
function Guide({ id }: { id: string }) {
  const { dir } = useI18n()
  const { data, error } = useQuery({ queryKey: ['lesson-guide', id], queryFn: () => fetchApi<Data>(`/api/curriculum/sessions/${id}`), retry: false })
  if (error) return <p className="p-8 text-center" dir={dir}>{(error as Error).message}</p>
  if (!data) return <p className="p-8 text-center text-slate-500">…</p>
  const plan = readPlan(data.session.plan)
  if (!data.can.edit && !data.can.approve) return <p className="p-8 text-center" dir={dir}>{L('Only the curriculum team prints this guide.', 'فريق المنهج بس اللي بيطبع الدليل ده.')}</p>
  if (!plan) return <p className="p-8 text-center" dir={dir}>{L('This session has no plan yet.', 'الحصة دي مالهاش خطة لسه.')}</p>
  return (
    <div className="keep-light min-h-screen bg-white" dir={dir} data-document-page>
      <div className="flex justify-center gap-2 p-3 print:hidden"><Button onClick={() => window.print()}><Printer className="me-1 h-4 w-4" />{L('Print', 'اطبع')}</Button><LanguageSwitch /></div>
      <GuideSheet {...data.session} plan={plan} sub={data.level?.name} />
    </div>
  )
}
