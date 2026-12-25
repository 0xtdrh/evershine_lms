'use client'

/** S2402 + S2666: on the student's page — do we photograph this child and publish? The branch switches it off when the family asks. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { StatusPill } from '@/components/ui/status-pill'
import { ConsentSwitches, type ConsentValue } from './ConsentSwitches'
import { ask } from '@/components/ui/confirm-dialog'
import { Camera } from 'lucide-react'

export function StudentConsentCard({ studentId }: { studentId: string }) {
  const qc = useQueryClient(), key = ['photo-consent', studentId], url = `/api/albums/consent/${studentId}`
  const { can, role } = useMyPermissions()
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<ConsentValue & { answered: boolean; familyNo: ConsentValue }>(url), retry: false })
  const save = useMutation({
    mutationFn: (v: ConsentValue & { familyAgreed?: boolean }) => fetchApi(url, { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['student-marketing', studentId] }) },
    onError: async (e: Error & { code?: string }, v) => {
      if (e.code !== 'FAMILY_SAID_NO') return void notify.error(e.message)
      if (await ask(L('A parent said no before. Did the family tell you they agree now?', 'ولي أمر قال لأ قبل كده. الأسرة قالتلك إنها موافقة دلوقتي؟'), { danger: true })) save.mutate({ ...v, familyAgreed: true })
    },
  })
  if (!data) return null
  const edit = can('students', 'update') && role !== 'TEACHER'
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="student-photo-consent">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Camera className="h-4 w-4 text-sky-700" />{L('Photos of this child', 'تصوير الطفل')}</h3>
        <StatusPill tone={data.album ? 'good' : data.answered ? 'bad' : 'wait'}>{data.album ? (data.marketing ? L('Album + our page', 'الألبوم وصفحتنا') : L('Album only', 'الألبوم بس')) : data.answered ? L('Not agreed', 'مش موافقين') : L('Not agreed yet', 'لسه ماوافقوش')}</StatusPill>
      </div>
      {edit && <><ConsentSwitches value={data} busy={save.isPending} onChange={(v) => save.mutate(v)} /><p className="text-xs text-slate-500">{data.answered ? L('Comes from the policy the family accepted. Switch it off when a parent asks: the photos are hidden at once and the manager is told to review our pages.', 'جاية من السياسة اللي الأسرة وافقت عليها. لو ولي الأمر طلب يوقف، اقفلها هنا: الصور بتختفي على طول، والمدير بيوصله يراجع صفحاتنا.') : L('Closed until the family accepts the policy, or you record here that they agreed.', 'مقفول لحد ما الأسرة توافق على السياسة، أو تسجّلوا هنا إنها وافقت.')}</p></>}
    </section>
  )
}
