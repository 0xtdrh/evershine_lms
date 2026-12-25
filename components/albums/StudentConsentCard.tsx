'use client'

/** S2402: on the student's page — what the family answered about photos; the branch enters a signed paper here. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { StatusPill } from '@/components/ui/status-pill'
import { ConsentSwitches, type ConsentValue } from './ConsentSwitches'
import { Camera } from 'lucide-react'

export function StudentConsentCard({ studentId }: { studentId: string }) {
  const qc = useQueryClient(), key = ['photo-consent', studentId], url = `/api/albums/consent/${studentId}`
  const { can, role } = useMyPermissions()
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<ConsentValue & { answered: boolean; source: 'FAMILY' | 'PAPER' | null }>(url), retry: false })
  const save = useMutation({ mutationFn: (v: ConsentValue) => fetchApi(url, { method: 'PUT', body: JSON.stringify(v) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const edit = can('students', 'update') && role !== 'TEACHER'
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="student-photo-consent">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Camera className="h-4 w-4 text-sky-700" />{L('Photos of this child', 'تصوير الطفل')}</h3>
        <StatusPill tone={data.album ? 'good' : data.answered ? 'bad' : 'wait'}>{data.album ? (data.marketing ? L('Album + our page', 'الألبوم وصفحتنا') : L('Album only', 'الألبوم بس')) : data.answered ? L('Not agreed', 'مش موافقين') : L('Not answered (= no)', 'ماردّوش (= لأ)')}</StatusPill>
      </div>
      {edit && <><ConsentSwitches value={data} busy={save.isPending} onChange={(v) => save.mutate(v)} /><p className="text-xs text-slate-500">{data.source === 'FAMILY' ? L('The family answered in the app: here you can only take the yes back.', 'الأهل ردّوا من التطبيق: من هنا تقدر بس تلغي الموافقة.') : L('Switch it on only with a signed paper from the family.', 'شغّلها بس لو معاك ورقة ممضية من الأهل.')}</p></>}
    </section>
  )
}
