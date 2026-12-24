'use client'

/**
 * S532 (owner 24/12): the partner manager reads and accepts the usage + privacy policy once (like the parents' gate).
 * Nothing else of the portal opens until he accepts; a new version asks again.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { signOut } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { get, send } from './bits'

interface Pending { id: string; version: number; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; updated: boolean; blocking: boolean }

export function PolicyGate({ as, children }: { as: string | null; children: React.ReactNode }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const [read, setRead] = useState(false)
  const q = useQuery({ queryKey: ['pp-agreements', as], queryFn: () => get<Pending[]>('/api/partner-portal/agreements', as), retry: false, staleTime: 5 * 60_000 })
  const accept = useMutation({
    mutationFn: (a: Pending) => send('/api/partner-portal/agreements', as, 'POST', { agreementId: a.id, version: a.version }),
    onSuccess: () => { setRead(false); qc.invalidateQueries({ queryKey: ['pp-agreements', as] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const first = (q.data ?? []).find((a) => a.blocking)
  if (!first) return <>{children}</>
  const ar = locale === 'ar'
  return (
    <main className="mx-auto max-w-2xl space-y-3 p-4" data-testid="pp-policy-gate">
      <h1 className="text-lg font-bold text-slate-900">{ar ? first.titleAr : first.titleEn}</h1>
      <p className="text-sm text-slate-600">{first.updated ? L('This text changed. Please read the new version and accept it to go on.', 'النص ده اتعدّل. اقرا النسخة الجديدة ووافق عليها علشان تكمّل.') : L('Before you start: please read this once and accept it.', 'قبل ما تبدأ: اقرا ده مرة واحدة ووافق عليه.')}</p>
      <div className="max-h-[55vh] overflow-y-auto whitespace-pre-line rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-7 text-slate-800" dir={ar ? 'rtl' : 'ltr'}
        onScroll={(e) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight >= t.scrollHeight - 24) setRead(true) }}>
        {ar ? first.bodyAr : first.bodyEn}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="h-4 w-4" />{L('I read it and I accept it for my body', 'قريته وموافق عليه باسم الجهة')}</label>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 flex-1" disabled={!read || accept.isPending} onClick={() => accept.mutate(first)}>{accept.isPending ? L('Saving…', 'بيتحفظ…') : L('I accept', 'موافق')}</Button>
        <Button variant="outline" className="h-11" onClick={() => signOut({ callbackUrl: '/login' })}>{L('Sign out', 'اخرج')}</Button>
      </div>
      <p className="text-xs text-slate-500">{L('We keep the version, the time and the device of your acceptance.', 'بنحتفظ برقم النسخة ووقت الموافقة والجهاز.')}</p>
    </main>
  )
}
