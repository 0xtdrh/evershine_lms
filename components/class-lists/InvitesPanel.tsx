'use client'

/**
 * Schools pack B piece 2: the family codes of a school place — per class how many families activated, who is left, the
 * links waiting for approval (a mobile different from the list), and the printed sheet (a card per child with the code + QR).
 */
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'

interface Inv { id: string; studentId: string; groupId: string | null; name: string; code: string; status: 'OPEN' | 'HELD' | 'USED'; listPhone: string | null; heldPhone: string | null }

export function InvitesPanel({ campusId, groups }: { campusId: string; groups: { id: string; name: string }[] }) {
  useI18n()
  const qc = useQueryClient()
  const { data = [] } = useQuery<Inv[]>({ queryKey: ['class-invites', campusId], queryFn: () => fetchApi(`/api/class-lists/invites?campusId=${campusId}`), enabled: !!campusId })
  const [busy, setBusy] = useState(false)
  const byGroup = useMemo(() => {
    const m = new Map<string, Inv[]>()
    for (const i of data) { const k = i.groupId ?? ''; m.set(k, [...(m.get(k) ?? []), i]) }
    return [...m.entries()]
  }, [data])
  if (!data.length) return null
  const held = data.filter((i) => i.status === 'HELD')
  const decide = async (id: string, approve: boolean) => {
    setBusy(true)
    try {
      await fetchApi('/api/class-lists/invites', { method: 'POST', body: JSON.stringify({ inviteId: id, approve }) })
      notify.success(approve ? L('Linked to the family', 'اتربط بالعيلة') : L('Refused — the code works again', 'اترفض — الكود رجع يشتغل'))
      qc.invalidateQueries({ queryKey: ['class-invites', campusId] })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const gName = (id: string) => groups.find((g) => g.id === id)?.name ?? L('No class', 'من غير فصل')

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold"><KeyRound className="me-1 inline h-4 w-4 text-indigo-600" />{L('Family codes (account activation)', 'أكواد العيلات (تفعيل الحسابات)')}</h2>
      {held.length > 0 && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3">
          <p className="text-sm font-semibold text-amber-900">{L(`Waiting for your approval (${held.length}) — the mobile differs from the school list`, `مستنية موافقتك (${held.length}) — الموبايل مختلف عن كشف المدرسة`)}</p>
          {held.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
              <b>{i.name}</b>
              <span className="text-xs text-slate-600" dir="ltr">{L('list', 'الكشف')}: {i.listPhone ?? '—'} · {L('asked', 'طلب')}: {i.heldPhone ?? '—'}</span>
              <Button size="sm" disabled={busy} onClick={() => decide(i.id, true)}>{L('Approve', 'وافق')}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(i.id, false)}>{L('Refuse', 'ارفض')}</Button>
            </div>
          ))}
        </div>
      )}
      {byGroup.map(([gid, list]) => {
        const used = list.filter((i) => i.status === 'USED').length
        return (
          <div key={gid} className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-2 text-sm">
            <b className="min-w-28">{gName(gid)}</b>
            <span>{L(`${used} of ${list.length} activated`, `${used} من ${list.length} فعّلوا`)}</span>
            <div className="h-2 w-32 overflow-hidden rounded bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((used / list.length) * 100)}%` }} /></div>
            {gid && <a href={`/reports/class-invites/${gid}`} target="_blank" rel="noreferrer"><Button size="sm" variant="outline"><Printer className="me-1 h-4 w-4" />{L('Print the papers for the bags', 'اطبع ورق الشنط')}</Button></a>}
          </div>
        )
      })}
    </section>
  )
}
