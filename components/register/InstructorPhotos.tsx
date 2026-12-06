'use client'

/**
 * Registration د4 S426 (owner 6/12): which instructors show their PHOTO on the group card of the registration
 * (families signed in + the branch desk only — never visitors). Everyone off at first; the first name always shows.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'

type Row = { id: string; name: string; hasPhoto: boolean; photoUrl: string | null; photoOn: boolean }

export function InstructorPhotos() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['register-instructors'], queryFn: () => fetchApi<Row[]>('/api/register/instructors') })
  const [on, setOn] = useState<string[] | null>(null)
  useEffect(() => { if (data) setOn(data.filter((r) => r.photoOn).map((r) => r.id)) }, [data])
  const save = useMutation({
    mutationFn: (ids: string[]) => fetchApi('/api/register/instructors', { method: 'PUT', body: JSON.stringify({ photoTeacherIds: ids }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['register-instructors'] }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data || !on) return null
  const toggle = (id: string) => { const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id]; setOn(next); save.mutate(next) }
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-sm font-bold text-slate-800">{L('Meet your instructor', 'قابل مدربك')}</h2>
        <p className="text-xs text-slate-500">{L('Families signed in and the desk see the instructor\'s first name on the group card. Switch on the photo for each instructor you want. Visitors never see any of it.', 'العيلة الداخلة بحسابها والفرع بيشوفوا اسم المدرب الأول على كارت الجروب. افتح الصورة للمدرب اللي تحبه. الزائر من غير حساب مابيشوفش أي حاجة من دي.')}</p>
      </div>
      {!data.length ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">{L('No instructors yet.', 'مفيش مدربين لسه.')}</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-2">
              {t.photoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={t.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-500">{t.name.slice(0, 1)}</span>}
              <span className="min-w-0 flex-1 text-sm"><b className="text-slate-800">{t.name}</b>{!t.hasPhoto && <span className="block text-xs text-amber-700">{L('No photo on the instructor\'s file yet', 'مفيش صورة في ملف المدرب لسه')}</span>}</span>
              <label className="flex min-h-11 items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" className="h-5 w-5" disabled={!t.hasPhoto || save.isPending} checked={on.includes(t.id)} onChange={() => toggle(t.id)} />
                {L('Show photo', 'اعرض الصورة')}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
