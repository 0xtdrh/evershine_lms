'use client'

/**
 * S638 «session over» in the attendance screens: after today's attendance is saved, the instructor / desk taps it →
 * the families of the children present are told «come and collect him» and the children appear on the pickup desk.
 * Hidden for online / recorded groups (the API refuses them too) and when pickup is switched off.
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Baby, Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'

export function EndSessionButton({ groupId, online = false }: { groupId: string; online?: boolean }) {
  useI18n()
  const { can } = useMyPermissions()
  const { data: set } = useQuery({ queryKey: ['pickup-settings', groupId], queryFn: () => fetchApi<{ on: boolean; onHere?: boolean }>(`/api/pickup/settings?groupId=${groupId}`), staleTime: 300_000 })
  const end = useMutation({
    mutationFn: () => fetchApi<{ waiting: number; leftAlone: number; already: number }>('/api/pickup/end', { method: 'POST', body: JSON.stringify({ groupId }) }),
    onSuccess: (r) => notify.success(r.waiting || r.leftAlone
      ? L(`Families told: ${r.waiting} to collect, ${r.leftAlone} left alone`, `اتبعت للأهل: ${r.waiting} مستنيين حد يستلمهم، ${r.leftAlone} مشيوا لوحدهم`)
      : L('Already done for today', 'اتعمل النهارده قبل كده')),
    onError: (e: Error) => notify.error(e.message),
  })
  if (online || !set?.onHere || !can('attendance', 'create')) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/60 p-3">
      <p className="text-sm text-sky-900">{L('Session over? Tell the families to come and collect their children.', 'الحصة خلصت؟ بلّغ الأهل ييجوا يستلموا ولادهم.')}</p>
      <button type="button" disabled={end.isPending} data-testid="pickup-end"
        onClick={async () => { if (await ask(L('The families of the children present today will be told to come.', 'أهالي الأطفال اللي حضروا النهارده هيوصلهم إن الحصة خلصت.'), { title: L('Session over?', 'الحصة خلصت؟'), yes: L('Yes, tell them', 'أيوه، بلّغهم') })) end.mutate() }}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
        {end.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Baby className="h-4 w-4" aria-hidden />}{L('Session over', 'خلصت الحصة')}
      </button>
    </div>
  )
}
