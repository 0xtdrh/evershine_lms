'use client'

/** S1403: the gift ticket's link — who it is for, the event, the giver's word; the family signs in (or makes an account) and takes it. */
import { use, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Gift, Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { dayText } from '@/components/events/labels'

interface View { state: 'READY' | 'CLAIMED' | 'WAITING' | 'USED' | 'ENDED'; forName: string | null; message: string | null; from: string | null; event: { title: { en: string; ar: string }; slug: string; day: string | null; start: string | null } | null }

function Page({ token }: { token: string }) {
  const { dir } = useI18n()
  const { data, error, isLoading } = useQuery({ queryKey: ['event-gift', token], queryFn: () => fetchApi<View>(`/api/public/event-gift/${token}`), retry: false })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const here = `/e/gift/${token}`
  const take = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch(`/api/public/event-gift/${token}`, { method: 'POST' })
      if (r.status === 401 || r.status === 403) { window.location.href = `/login?callbackUrl=${encodeURIComponent(here)}`; return }
      const j = await r.json().catch(() => null)
      if (!r.ok) { setMsg(j?.message ?? j?.error?.message ?? L('Something went wrong', 'حصلت مشكلة')); return }
      window.location.href = '/dashboard/events'
    } finally { setBusy(false) }
  }
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-amber-50 to-white px-4 py-8" dir={dir}>
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex justify-end"><LanguageSwitch /></div>
        {isLoading && <p className="flex items-center justify-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
        {error && <p className="rounded-2xl bg-white p-6 text-center text-slate-700 shadow">{L('This gift link is not right.', 'لينك الهدية ده مش صح.')}</p>}
        {data && (
          <div className="space-y-3 rounded-3xl bg-white p-6 text-center shadow">
            <Gift className="mx-auto h-12 w-12 text-amber-500" />
            <h1 className="text-xl font-bold text-slate-900">{L(`A gift for ${data.forName ?? ''}`, `هدية لـ ${data.forName ?? ''}`)}</h1>
            {data.from && <p className="text-sm text-slate-600">{L(`From ${data.from}'s family`, `من عيلة ${data.from}`)}</p>}
            {data.event && <p className="text-lg font-semibold text-indigo-800">{L(data.event.title.en, data.event.title.ar)}</p>}
            {data.event?.day && <p className="text-sm text-slate-600">{dayText(data.event.day)}{data.event.start ? ` · ${data.event.start}` : ''}</p>}
            {data.message && <blockquote className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">«{data.message}»</blockquote>}
            {data.state === 'READY' || data.state === 'CLAIMED' ? (
              <>
                <p className="text-sm text-slate-700">{L('The seat is paid. Sign in (or make a free family account), then book it from the events page.', 'المكان مدفوع. ادخل (أو اعمل حساب عيلة ببلاش)، وبعدها احجزه من صفحة الفعاليات.')}</p>
                <Button className="w-full" disabled={busy} onClick={take}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Take the gift', 'خد الهدية')}</Button>
                <a href={`/signup?callbackUrl=${encodeURIComponent(here)}`} className="block text-sm text-indigo-700 underline">{L('No account? Make one', 'مالكش حساب؟ اعمل واحد')}</a>
              </>
            ) : (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{data.state === 'WAITING' ? L('The gift is not paid yet: try again later.', 'الهدية لسه ماتدفعتش: جرّب تاني بعدين.') : data.state === 'USED' ? L('This gift was used already.', 'الهدية دي اتاخدت.') : L('This gift has ended.', 'الهدية دي انتهت.')}</p>
            )}
            {msg && <p className="text-sm text-rose-700">{msg}</p>}
            {data.event && <a href={`/e/${data.event.slug}`} className="block text-xs text-slate-500 underline">{L('About the event', 'عن الفعالية')}</a>}
          </div>
        )}
      </div>
    </div>
  )
}

export default function GiftPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><Page token={token} /></I18nProvider>
}
