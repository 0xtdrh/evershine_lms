'use client'

/**
 * G1 (S1572): the instructor's ⭐ beside a child's name in attendance — star of the session / helped a friend / great project.
 * Hidden while «نوفا» is off or the person has no gamification:create. One shared request per group + day.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'

type Given = { on: boolean; given: { studentId: string; source: string }[] }
const KINDS = [['STAR', '⭐', 'Star of the session', 'نجم الحصة'], ['HELPER', '🤝', 'Helped a friend', 'ساعد زميله'], ['PROJECT', '🛠️', 'Great project', 'مشروع مميز']] as const

/** Who got what today, and whether «نوفا» is on for this person (one shared request per group + day). */
export function useNova(groupId: string, day: string) {
  const { can, ready } = useMyPermissions()
  return useQuery({ queryKey: ['nova-given', groupId, day], queryFn: () => fetchApi<Given>(`/api/nova/points?groupId=${groupId}&day=${day}`), enabled: ready && can('gamification', 'create') && !!groupId, staleTime: 30_000, retry: false })
}

export function StarButtons({ groupId, day, studentId }: { groupId: string; day: string; studentId: string }) {
  const qc = useQueryClient()
  const key = ['nova-given', groupId, day]
  const { data } = useNova(groupId, day)
  const give = useMutation({
    mutationFn: (kind: string) => fetchApi('/api/nova/points', { method: 'POST', body: JSON.stringify({ groupId, studentId, kind, day }) }),
    onSuccess: () => { notify.success(L('Given 🎉', 'اتدّت 🎉')); void qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.on) return null
  return (
    <span className="inline-flex gap-1" data-testid="nova-stars">
      {KINDS.map(([k, icon, en, ar]) => {
        const has = data.given.some((g) => g.studentId === studentId && g.source === k)
        return (
          <button key={k} type="button" disabled={has || give.isPending} onClick={() => give.mutate(k)} title={L(en, ar)} aria-label={L(en, ar)} aria-pressed={has}
            data-testid={`nova-${k}`} className={`h-8 w-8 rounded-full border text-sm transition active:scale-95 ${has ? 'border-amber-400 bg-amber-100' : 'border-slate-200 bg-white opacity-60 hover:opacity-100'}`}>{icon}</button>
        )
      })}
    </span>
  )
}
