'use client'

/** X01: «one child, two accounts?» inside a family account. The desk compares the two and links them; nothing is lost. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import type { Twin } from '@/lib/family/twins'

const ROLE = { FATHER: () => L('Father', 'الأب'), MOTHER: () => L('Mother', 'الأم'), OTHER: () => L('Guardian', 'ولي أمر') }

export function TwinCard({ accountId, relationship, canUpdate }: { accountId: string; relationship: 'FATHER' | 'MOTHER' | 'OTHER'; canUpdate: boolean }) {
  const qc = useQueryClient()
  const [role, setRole] = useState<'FATHER' | 'MOTHER' | ''>('')
  const [busy, setBusy] = useState(false)
  const { data } = useQuery({ queryKey: ['family-twins', accountId], queryFn: () => fetchApi<Twin[]>(`/api/family-accounts/${accountId}/twins`) })
  const link = async (t: Twin) => {
    if (!(await ask(L(`Link ${t.child} with ${t.name}? Both parents will follow the same child.`, `نربط ${t.child} بـ ${t.name}؟ ولي الأمر ده والتاني هيتابعوا نفس الطفل.`)))) return
    setBusy(true)
    try {
      await fetchApi(`/api/family-accounts/${accountId}/twins`, { method: 'POST', body: JSON.stringify({ memberId: t.memberId, studentId: t.studentId, otherMemberId: t.otherMemberId, role: role || null }) })
      notify.success(L('Linked: one child, two parents', 'اتربطوا: طفل واحد وولي أمرين'))
      for (const k of ['family-twins', 'family-account', 'family-accounts']) void qc.invalidateQueries({ queryKey: [k] })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const answerNo = async (t: Twin, undo = false) => {
    setBusy(true)
    try {
      await fetchApi(`/api/family-accounts/${accountId}/twins`, { method: 'POST', body: JSON.stringify({ memberId: t.memberId, studentId: t.studentId, otherMemberId: t.otherMemberId, same: false, undo }) })
      if (!undo) notify.success(L('Two different children: you will not be asked again', 'طفلين مختلفين: مش هنسألك عنهم تاني'), { action: { label: L('Undo', 'رجّع'), onClick: () => void answerNo(t, true) } })
      await qc.invalidateQueries({ queryKey: ['family-twins', accountId] })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  if (!data?.length) return null
  return (
    <section className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm lg:col-span-2" data-testid="twin-card">
      <h3 className="flex items-center gap-2 font-semibold text-amber-900"><Link2 className="h-4 w-4 shrink-0" /> {L('The same child in another account?', 'نفس الطفل في حساب تاني؟')}</h3>
      {data.map((t) => {
        const needRole = relationship === 'OTHER' && !(t.parents.length === 1 && t.parents[0].role !== 'OTHER')
        return (
          <div key={t.memberId + (t.studentId ?? t.otherMemberId)} className="space-y-2 rounded-lg bg-white p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <p><span className="block text-xs text-slate-500">{L('In this account', 'في الحساب ده')}</span><b className="text-slate-900">{t.child}</b></p>
              <p><span className="block text-xs text-slate-500">{t.studentId ? L('A registered student', 'طالب متسجّل') : L('In another account', 'في حساب تاني')}</span><b className="text-slate-900">{t.name}</b>{t.registrationNumber && <span dir="ltr" className="ms-1 text-emerald-700">{t.registrationNumber}</span>}
                {t.parents.map((p) => <span key={p.phoneEnd + p.name} className="block text-slate-600">{ROLE[p.role]()}: {p.name} <span dir="ltr">…{p.phoneEnd}</span></span>)}</p>
            </div>
            {t.blocked ? <p className="text-amber-800">{L(t.blocked.split(' · ')[0], t.blocked.split(' · ')[1])}</p> : canUpdate && (
              <div className="flex flex-wrap items-center gap-2">
                {needRole && <select aria-label={L('This account belongs to', 'الحساب ده بتاع')} value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3"><option value="">{L('This account belongs to…', 'الحساب ده بتاع…')}</option><option value="FATHER">{L('The father', 'الأب')}</option><option value="MOTHER">{L('The mother', 'الأم')}</option></select>}
                <button type="button" disabled={busy || (needRole && !role)} onClick={() => void link(t)} className="min-h-11 rounded-lg bg-blue-600 px-4 font-semibold text-white disabled:opacity-50">{L('The same child: link them', 'نفس الطفل: اربطهم')}</button>
                <button type="button" disabled={busy} onClick={() => void answerNo(t)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-semibold text-slate-700 disabled:opacity-50">{L('Not the same child', 'مش نفس الطفل')}</button>
              </div>
            )}
          </div>
        )
      })}
      <p className="text-xs text-amber-900">{L('Check the names and the mobile with the family first.', 'اتأكد من العيلة بالاسم والموبايل الأول.')}</p>
    </section>
  )
}
